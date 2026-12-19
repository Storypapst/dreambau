import path from "node:path";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import request from "supertest";
import { describe, expect, it, vi } from "vitest";
import { createApp } from "../src/server/app.js";
import { createDatabase } from "../src/server/db.js";
import { createPasskeyStore } from "../src/server/passkey-store.js";
import type { WebAuthnAdapter } from "../src/server/passkey-auth.js";

function setup() {
  const passkeyStore = createPasskeyStore(
    path.join(
      mkdtempSync(path.join(tmpdir(), "coordination-auth-")),
      "auth.sqlite",
    ),
  );
  const database = createDatabase(":memory:");
  const user = passkeyStore.createUser({
    email: "oriso-member@dreambau.com",
    name: "ORISO Member",
    projects: ["oriso", "dreambau"],
    role: "member",
  });
  passkeyStore.addCredential({
    id: "coordination-credential",
    userId: user.id,
    publicKey: new Uint8Array([1]),
    counter: 0,
    transports: ["internal"],
    deviceType: "multiDevice",
    backedUp: true,
  });
  const webauthn: WebAuthnAdapter = {
    generateRegistrationOptions: vi.fn(),
    verifyRegistrationResponse: vi.fn(),
    generateAuthenticationOptions: vi.fn(async () => ({
      challenge: "coordination-challenge",
    })),
    verifyAuthenticationResponse: vi.fn(async () => ({
      verified: true,
      authenticationInfo: { newCounter: 1 },
    })),
  };
  return {
    app: createApp({
      passwordHash: "unused",
      sessionSecret: "coordination-session-secret-32-bytes",
      secureCookies: false,
      loadAccounts: () => [],
      database,
      passkeyStore,
      webauthn,
    }),
    database,
    passkeyStore,
    user,
  };
}

async function authenticatedAgent(
  app: ReturnType<typeof createApp>,
  email: string,
  credential = "coordination-credential",
) {
  const agent = request.agent(app);
  const options = await agent
    .post("/testmails/api/auth/passkeys/authentication/options")
    .send({ email });
  await agent
    .post("/testmails/api/auth/passkeys/authentication/verify")
    .send({ flowId: options.body.flowId, response: { id: credential } });
  return agent;
}

describe("context studio", () => {
  it("keeps email OTP admins in the personal team view", async () => {
    const store = createPasskeyStore(":memory:");
    const admin = store.createUser({
      name: "Demo",
      email: "demo@example.com",
      role: "admin",
      projects: ["oriso"],
    });
    const target = store.createUser({
      name: "Member",
      email: "member@example.com",
      role: "member",
      projects: ["oriso"],
    });
    let issued = "";
    const app = createApp({
      secureCookies: false,
      loadAccounts: () => [],
      passkeyStore: store,
      emailOtpSender: {
        send: async ({ code }) => {
          issued = code;
        },
      },
      emailOtpHmacKey: "local-test-signing-key-with-sufficient-length",
    });
    const agent = request.agent(app);
    await agent
      .post("/testmails/api/auth/email-otp/request")
      .send({ email: admin.email });
    expect(issued.length).toBe(6);
    await agent
      .post("/testmails/api/auth/email-otp/verify")
      .send({ email: admin.email, code: issued })
      .expect(200);
    const route = "/testmails/api/context-studio/oriso/team";
    expect(
      (await agent.get(route)).body.map((m: { id: string }) => m.id),
    ).toEqual([admin.id]);
    await agent
      .put(route)
      .set("X-Testmails-Viewer", admin.id)
      .send({ member: target.id, version: 0, skills: ["tdd"] })
      .expect(403);
    store.close();
  });
  it("binds private history to viewer, project and scope and rejects stale versions", async () => {
    const { app, user, database, passkeyStore } = setup();
    const base = "/testmails/api/context-studio/oriso/";
    const agent = await authenticatedAgent(app, user.email);
    const post = {
      kind: "prompt",
      version: 0,
      title: "Fix login? / Test, v2",
      text: "private prompt",
    };
    await request(app)
      .get(base + "private")
      .expect(401);
    await agent
      .get(base + "private")
      .expect("Cache-Control", /no-store/)
      .expect(200);
    await agent
      .put(base + "private")
      .send(post)
      .expect(403);
    await agent
      .put(base + "private")
      .set("X-Testmails-Viewer", user.id)
      .send(post)
      .expect(200);
    await agent
      .put(base + "private")
      .set("X-Testmails-Viewer", user.id)
      .send(post)
      .expect(409);
    expect((await agent.get(base + "test")).body.history).toEqual([]);
    expect(
      (await agent.get(base.replace("oriso", "dreambau") + "private")).body
        .history,
    ).toEqual([]);
    await agent.get(base.replace("oriso", "orimo") + "private").expect(403);
    await agent
      .get(base + "private")
      .set("X-Testmails-Viewer", "other")
      .expect(401);
    const data = {
      date: "2026-12-15",
      catalog: 42,
      rules: null,
      repos: [],
      skills: [
        {
          name: "tdd",
          group: "Matt Pocock",
          mode: "manual",
          tokens: 774,
          start: 16,
          uses: null,
        },
      ],
    };
    const save = (inventory: unknown) =>
      agent
        .put(base + "private")
        .set("X-Testmails-Viewer", user.id)
        .send({ kind: "inventory", inventory, version: 1 });
    await save({ ...data, path: "not allowed" }).expect(400);
    await save({ ...data, skills: [...data.skills, ...data.skills] }).expect(
      400,
    );
    await save(data).expect(200);
    const loaded = await agent.get(base + "private");
    expect(loaded.body.history[0].text).toBe(post.text);
    expect(loaded.body.inventory).toEqual(data);
    passkeyStore.close();
    database.close();
  });
  it("limits admins to project assignments and acknowledges only the current member", async () => {
    const { app, user, database, passkeyStore } = setup();
    const member = await authenticatedAgent(app, user.email);
    const base = "/testmails/api/context-studio/oriso/";
    const admin = passkeyStore.createUser({
      name: "Lead",
      role: "admin",
      email: "lead@example.com",
      projects: ["oriso"],
    });
    const outside = passkeyStore.createUser({
      name: "Outside",
      role: "member",
      email: "outside@example.com",
      projects: ["orimo"],
    });
    passkeyStore.addCredential({
      id: "second",
      userId: admin.id,
      publicKey: new Uint8Array([2]),
      counter: 0,
      transports: ["internal"],
      deviceType: "multiDevice",
      backedUp: true,
    });
    const lead = await authenticatedAgent(app, admin.email, "second");
    const assignment = { member: user.id, version: 0, skills: ["tdd"] };
    await member
      .put(base + "private")
      .set("X-Testmails-Viewer", user.id)
      .send({ kind: "prompt", version: 0, title: "A", text: "hidden" })
      .expect(200);
    await member
      .put(base + "team")
      .set("X-Testmails-Viewer", user.id)
      .send(assignment)
      .expect(403);
    await lead
      .put(base + "team")
      .set("X-Testmails-Viewer", admin.id)
      .send({ ...assignment, member: outside.id })
      .expect(403);
    await lead
      .put(base + "team")
      .set("X-Testmails-Viewer", admin.id)
      .send(assignment)
      .expect(200);
    expect(
      (await lead.get(base + "private?owner=" + user.id)).body.history,
    ).toEqual([]);
    const list = await lead.get(base + "team");
    expect(list.body).toHaveLength(2);
    expect(list.text).not.toContain("hidden");
    expect((await member.get(base + "team")).body).toHaveLength(1);
    await member
      .post(base + "team/confirm")
      .set("X-Testmails-Viewer", user.id)
      .send({ version: 0 })
      .expect(409);
    await member
      .post(base + "team/confirm")
      .set("X-Testmails-Viewer", user.id)
      .send({ version: 1 })
      .expect(200);
    expect((await member.get(base + "team")).body[0].confirmed).toBeTruthy();
    passkeyStore.setUserStatus(user.id, "disabled");
    await member.get(base + "team").expect(403);
    passkeyStore.close();
    database.close();
  });
});

it("isolates startup receipts and never credits a later edit with an earlier measurement", async () => {
  const { app, database, user } = setup();
  const url = "/testmails/api/context-studio/oriso/private/measurement";
  await request(app).get(url).expect(401);
  const a = await authenticatedAgent(app, user.email);
  const store = database.contextStudio;
  const receipt = {
    measuredAt: 1000,
    before: 100,
    after: 80,
    changes: [{ index: 0, archived: true, confirmed: true }],
    sizes: [0],
  };
  store.save(user.id, "oriso", "private", 0, { history: [], inventory: null });
  store.save("another", "oriso", "cli", 0, receipt);
  const proof = { appliedAt: 900, sample: receipt };
  store.save("another", "oriso", "desktop", 0, proof);
  expect((await a.get(url).expect(200)).body).toEqual({
    version: 1,
    paired: false,
    measurement: null,
    desktop: null,
  });
  store.save(user.id, "oriso", "cli", 0, receipt);
  expect((await a.get(url)).body.measurement).toEqual(receipt);
  store.save(user.id, "oriso", "desktop", 0, proof);
  expect((await a.get(url)).body.desktop).toEqual(proof);
  store.save(user.id, "oriso", "private", 1, { history: [], inventory: null });
  expect((await a.get(url)).body).toEqual({
    version: 2,
    paired: true,
    measurement: null,
    desktop: null,
  });
  await a.get(url.replace("oriso", "orimo")).expect(403);
  await a.get(url.replace("private", "test")).expect(404);
});
