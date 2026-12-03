import { createHash } from "node:crypto";
import path from "node:path";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import request from "supertest";
import { describe, expect, it } from "vitest";
import { createApp } from "../src/server/app.js";
import type { AccountRecord } from "../src/server/accounts.js";
import { createDatabase } from "../src/server/db.js";
import type { MachineIdentity } from "../src/server/machine-access.js";
import type { TestMailReader } from "../src/server/test-mail.js";
import type { RegistryProvider, TestAccessRecord } from "../src/server/infisical-provider.js";

const orisoSecret = "fake-oriso-password-for-tests";
const orimoSecret = "fake-orimo-password-for-tests";
const orisoToken = "fake-oriso-machine-token";
const orimoToken = "fake-orimo-machine-token";

function account(email: string, password: string): AccountRecord {
  const domain = email.split("@")[1];
  return {
    displayName: email.split("@")[0],
    email,
    password,
    domain,
    imap: "mail.dreambau.com:993",
    smtp: "mail.dreambau.com:465",
    jmap: "https://box.dreambau.com/.well-known/jmap",
    caldav: `https://box.dreambau.com/dav/cal/${encodeURIComponent(email)}/`,
    carddav: `https://box.dreambau.com/dav/card/${encodeURIComponent(email)}/`,
    encryption: domain === "oriso.org"
      ? { state: "disabled" }
      : { state: "encrypted", format: "S/MIME", symmetricMode: "AES-256", encryptOnAppend: true, allowSpamTraining: false }
  };
}

function hash(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

function identity(id: string, token: string, project: "oriso" | "orimo"): MachineIdentity {
  return {
    id,
    tokenHash: hash(token),
    projects: [project],
    environments: ["production-test"],
    expiresAt: "2099-01-01T00:00:00.000Z",
    revokedAt: null
  };
}

function app(mailReader?: TestMailReader) {
  const database = createDatabase(path.join(mkdtempSync(path.join(tmpdir(), "test-access-")), "test.sqlite"));
  return createApp({
    passwordHash: "unused",
    secureCookies: false,
    database,
    loadAccounts: () => [
      account("spider.pig@oriso.org", orisoSecret),
      account("lisa.simpson@trail.ist", orimoSecret)
    ],
    machineIdentities: [
      identity("codex-m4-oriso", orisoToken, "oriso"),
      identity("codex-m4-orimo", orimoToken, "orimo")
    ],
    mailReader
  });
}

describe("test access API v1", () => {
  it.each(["encoded", "split"])("syncs a synthetic email and records secret-free usage through a %s account path", async (pathForm) => {
    const database = createDatabase(path.join(mkdtempSync(path.join(tmpdir(), "catalog-sync-")), "test.sqlite"));
    const abe = account("abe.simpson@dreambau.de", "mailbox-password-never-returned");
    const record: TestAccessRecord = {
      id: "oriso/pre-dev/e2e-platform-admin-predev",
      project: "oriso",
      environment: "pre-dev",
      kind: "admin",
      displayName: "Abe Simpson",
      username: abe.email,
      email: abe.email,
      roles: ["platform-admin", "tenant-admin"],
      permissionsDescription: "Dedicated PreDev E2E platform administrator",
      loginUrl: "https://pre-dev.oriso.example.test",
      secret: "application-password-never-returned",
      totpSecret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
      responsiblePerson: "qa",
      createdAt: "2026-07-19T00:00:00.000Z",
      updatedAt: "2026-07-19T00:00:00.000Z",
      expiresAt: null,
      shared: true,
      rotationStatus: "current",
      documentationUrl: "https://dreambau.com/testmails/"
    };
    const registryProvider: RegistryProvider = {
      async list() { return [record]; },
      async get(id) { return id === record.id ? record : null; }
    };
    const target = createApp({
      passwordHash: "unused",
      secureCookies: false,
      database,
      loadAccounts: () => [abe],
      registryProvider,
      now: () => new Date("2026-07-19T17:00:00.000Z"),
      machineIdentities: [{
        id: "codex-m4-oriso",
        tokenHash: hash(orisoToken),
        projects: ["oriso"],
        environments: ["pre-dev"],
        actions: ["accounts:read", "accounts:sync"],
        expiresAt: "2099-01-01T00:00:00.000Z",
        revokedAt: null
      }]
    });

    const accountPath = pathForm === "encoded" ? encodeURIComponent(record.id) : record.id;
    const response = await request(target)
      .post(`/testmails/api/v1/accounts/${accountPath}/catalog`)
      .set("Authorization", `Bearer ${orisoToken}`)
      .send({
        applicationVersion: "2.02",
        lifecycleStatus: "active",
        topics: [],
        notes: "Dedicated ORISO PreDev platform administrator."
      });

    expect(response.status).toBe(200);
    expect(response.body).toMatchObject({
      id: record.id,
      email: abe.email,
      metadata: { project: "ORISO", roles: ["platform-admin", "tenant-admin"], shippedVersion: "2.02", lifecycleStatus: "active" }
    });
    expect(JSON.stringify(response.body)).not.toContain(record.secret);
    expect(JSON.stringify(response.body)).not.toContain(record.totpSecret);
    expect(database.getMetadata(abe.email)).toMatchObject({ project: "ORISO", roles: ["platform-admin", "tenant-admin"], shippedVersion: "2.02" });
    expect(database.getAccountAccess(abe.email).latest).toMatchObject({
      accountId: record.id,
      actorId: "codex-m4-oriso",
      action: "catalog_sync",
      context: { applicationVersion: "2.02", environment: "pre-dev" }
    });
  });

  it("refuses catalog sync for read-only machines and non-Springfield emails", async () => {
    const record: TestAccessRecord = {
      id: "oriso/pre-dev/outside",
      project: "oriso",
      environment: "pre-dev",
      kind: "app-user",
      displayName: "Outside",
      username: "outside@example.test",
      email: "outside@example.test",
      roles: ["consultant"],
      permissionsDescription: "test",
      loginUrl: "https://pre-dev.example.test",
      secret: "not-returned",
      responsiblePerson: "qa",
      createdAt: "2026-07-19T00:00:00.000Z",
      updatedAt: "2026-07-19T00:00:00.000Z",
      expiresAt: null,
      shared: true,
      rotationStatus: "current",
      documentationUrl: "https://dreambau.com/testmails/"
    };
    const registryProvider: RegistryProvider = { async list() { return [record]; }, async get() { return record; } };
    const readOnly = createApp({
      passwordHash: "unused", secureCookies: false, loadAccounts: () => [], registryProvider,
      machineIdentities: [{ id: "reader", tokenHash: hash(orisoToken), projects: ["oriso"], environments: ["pre-dev"], actions: ["accounts:read"], expiresAt: "2099-01-01T00:00:00.000Z", revokedAt: null }]
    });
    expect((await request(readOnly).post(`/testmails/api/v1/accounts/${encodeURIComponent(record.id)}/catalog`).set("Authorization", `Bearer ${orisoToken}`).send({ applicationVersion: "2.02" })).status).toBe(403);

    const writer = createApp({
      passwordHash: "unused", secureCookies: false, loadAccounts: () => [], registryProvider,
      machineIdentities: [{ id: "writer", tokenHash: hash(orisoToken), projects: ["oriso"], environments: ["pre-dev"], actions: ["accounts:sync"], expiresAt: "2099-01-01T00:00:00.000Z", revokedAt: null }]
    });
    const missing = await request(writer).post(`/testmails/api/v1/accounts/${encodeURIComponent(record.id)}/catalog`).set("Authorization", `Bearer ${orisoToken}`).send({ applicationVersion: "2.02" });
    expect(missing.status).toBe(409);
    expect(missing.body).toEqual({ error: "synthetic_account_not_found" });
  });

  it("serves generalized pre-dev records through a provider without list-loading secrets into the response", async () => {
    const record: TestAccessRecord = {
      id: "oriso/pre-dev/test-consultant-001",
      project: "oriso",
      environment: "pre-dev",
      kind: "app-user",
      displayName: "Test Consultant 001",
      username: "test-consultant-001",
      email: "test-consultant-001@example.test",
      roles: ["consultant"],
      permissionsDescription: "PreDev consultant",
      loginUrl: "https://pre-dev.example.test",
      secret: "fake-predev-password",
      accountSetup: { inviteId: 119, provisionedUserId: "private-original-id", submittedAt: null },
      responsiblePerson: "qa",
      createdAt: "2026-07-12T00:00:00.000Z",
      updatedAt: "2026-07-12T00:00:00.000Z",
      expiresAt: null,
      shared: true,
      rotationStatus: "current",
      documentationUrl: "https://docs.example.test/test-account"
    };
    const registryProvider: RegistryProvider = {
      async list() { return [record]; },
      async get(id) { return id === record.id ? record : null; }
    };
    const target = createApp({
      passwordHash: "unused",
      secureCookies: false,
      loadAccounts: () => [],
      registryProvider,
      machineIdentities: [{
        id: "codex-m4-oriso-predev",
        tokenHash: hash(orisoToken),
        projects: ["oriso"],
        environments: ["pre-dev"],
        expiresAt: "2099-01-01T00:00:00.000Z",
        revokedAt: null
      }, identity("oriso-other-environment", orimoToken, "oriso")]
    });
    const list = await request(target)
      .get("/testmails/api/v1/accounts?project=oriso&environment=pre-dev")
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(list.status).toBe(200);
    expect(list.body).toEqual([{ ...record, secret: undefined }].map(({ secret: _secret, totpSecret: _totp, accountSetup: _accountSetup, ...publicRecord }) => ({
      ...publicRecord,
      loginUrl: "https://predev.oriso.org"
    })));
    expect(JSON.stringify(list.body)).not.toContain(record.secret);
    expect(JSON.stringify(list.body)).not.toContain("private-original-id");
    expect(list.body[0]).not.toHaveProperty("accountSetup");

    const secret = await request(target)
      .get(`/testmails/api/v1/accounts/${encodeURIComponent(record.id)}/secret`)
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(secret.status).toBe(200);
    expect(secret.body).toEqual({ id: record.id, secret: record.secret });

    const proxyPath = `/testmails/api/v1/accounts/${record.id}/secret`;
    const proxySecret = await request(target).get(proxyPath).set("Authorization", `Bearer ${orisoToken}`);
    expect(proxySecret.status).toBe(200);
    expect(proxySecret.headers["cache-control"]).toBe("no-store");
    expect(proxySecret.body).toEqual(secret.body);
    expect((await request(target).get(proxyPath)).status).toBe(401);
    const outOfScope = await request(target).get(proxyPath).set("Authorization", `Bearer ${orimoToken}`);
    expect(outOfScope.status).toBe(404);
    expect(outOfScope.body).toEqual({ error: "account_not_found" });

    const missing = await request(target)
      .get("/testmails/api/v1/accounts/oriso/pre-dev/unknown/secret")
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(missing.status).toBe(404);
    expect(missing.body).toEqual({ error: "account_not_found" });
  });

  it("generates TOTP from the scoped record without calling the mailbox reader", async () => {
    const record: TestAccessRecord = {
      id: "oriso/pre-dev/test-admin-001",
      project: "oriso",
      environment: "pre-dev",
      kind: "admin",
      displayName: "Test Admin 001",
      username: "test-admin-001",
      email: "test-admin-001@example.test",
      roles: ["admin"],
      permissionsDescription: "PreDev test administrator",
      loginUrl: "https://pre-dev.example.test",
      secret: "fake-password",
      totpSecret: "GEZDGNBVGY3TQOJQGEZDGNBVGY3TQOJQ",
      responsiblePerson: "qa",
      createdAt: "2026-07-12T00:00:00.000Z",
      updatedAt: "2026-07-12T00:00:00.000Z",
      expiresAt: null,
      shared: true,
      rotationStatus: "current",
      documentationUrl: "https://docs.example.test/test-account"
    };
    let mailCalled = false;
    const registryProvider: RegistryProvider = { async list() { return [record]; }, async get() { return record; } };
    const target = createApp({
      passwordHash: "unused",
      secureCookies: false,
      loadAccounts: () => [],
      registryProvider,
      machineIdentities: [{ id: "m4", tokenHash: hash(orisoToken), projects: ["oriso"], environments: ["pre-dev"], expiresAt: "2099-01-01T00:00:00.000Z", revokedAt: null }],
      mailReader: {
        async latest() { mailCalled = true; return null; },
        async otp() { mailCalled = true; return null; }
      },
      now: () => new Date(59_000)
    });
    const response = await request(target)
      .get(`/testmails/api/v1/accounts/${encodeURIComponent(record.id)}/otp`)
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(response.status).toBe(200);
    expect(response.body).toEqual({ code: "287082", generatedAt: "1970-01-01T00:00:59.000Z", expiresAt: "1970-01-01T00:01:00.000Z" });
    const verified = await request(target)
      .get(`/testmails/api/v1/accounts/${encodeURIComponent(record.id)}/otp?source=totp`)
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(verified.status).toBe(200);
    expect(verified.headers["cache-control"]).toBe("no-store");
    expect(verified.body).toEqual({ ...response.body, accountId: record.id, source: "totp" });
    const proxyPath = `/testmails/api/v1/accounts/${record.id}/otp?source=totp`;
    const proxyOtp = await request(target).get(proxyPath).set("Authorization", `Bearer ${orisoToken}`);
    expect(proxyOtp.status).toBe(200);
    expect(proxyOtp.headers["cache-control"]).toBe("no-store");
    expect(proxyOtp.body).toEqual(verified.body);
    expect((await request(target).get(proxyPath)).status).toBe(401);
    expect(mailCalled).toBe(false);
    expect(JSON.stringify(verified.body)).not.toContain(record.totpSecret);
  });

  it("returns an environment only for an in-scope seed profile", async () => {
    const record: TestAccessRecord = {
      id: "oriso/pre-dev/e2e-default", project: "oriso", environment: "pre-dev", kind: "seed-profile",
      displayName: "ORISO E2E Default", username: "e2e-default", email: null, roles: ["e2e"],
      permissionsDescription: "Seed values for the ORISO PreDev E2E gate", loginUrl: "https://pre-dev.example.test",
      secret: '{"BASE_URL":"https://pre-dev.example.test","TEST_USER":"test-consultant-001"}', responsiblePerson: "qa",
      createdAt: "2026-07-12T00:00:00.000Z", updatedAt: "2026-07-12T00:00:00.000Z", expiresAt: null,
      shared: true, rotationStatus: "current", documentationUrl: "https://docs.example.test/e2e"
    };
    const registryProvider: RegistryProvider = { async list() { return [record]; }, async get() { return record; } };
    const target = createApp({
      passwordHash: "unused", secureCookies: false, loadAccounts: () => [], registryProvider,
      machineIdentities: [{ id: "m4", tokenHash: hash(orisoToken), projects: ["oriso"], environments: ["pre-dev"], expiresAt: "2099-01-01T00:00:00.000Z", revokedAt: null }]
    });
    const response = await request(target)
      .get(`/testmails/api/v1/accounts/${encodeURIComponent(record.id)}/env`)
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(response.status).toBe(200);
    expect(response.headers["cache-control"]).toBe("no-store");
    expect(response.body).toEqual({ id: record.id, variables: { BASE_URL: "https://pre-dev.example.test", TEST_USER: "test-consultant-001" } });
  });

  it("returns no metadata or secrets without a bearer token", async () => {
    const response = await request(app()).get("/testmails/api/v1/accounts");
    expect(response.status).toBe(401);
    expect(JSON.stringify(response.body)).not.toContain("spider.pig");
    expect(JSON.stringify(response.body)).not.toContain(orisoSecret);
  });

  it("does not grant account access to a run-only machine identity", async () => {
    const target = createApp({
      passwordHash: "unused",
      secureCookies: false,
      loadAccounts: () => [account("spider.pig@oriso.org", orisoSecret)],
      machineIdentities: [{
        ...identity("run-worker", orisoToken, "oriso"),
        actions: ["runs:read"]
      }]
    });
    const response = await request(target)
      .get("/testmails/api/v1/accounts")
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(response.status).toBe(403);
    expect(response.body).toEqual({ error: "action_denied" });
  });

  it("rejects a machine token immediately after its identity is revoked", async () => {
    let identities = [identity("codex-m4-oriso", orisoToken, "oriso")];
    const target = createApp({
      passwordHash: "unused",
      secureCookies: false,
      loadAccounts: () => [account("spider.pig@oriso.org", orisoSecret)],
      machineIdentityLoader: () => identities,
    });

    const before = await request(target)
      .get("/testmails/api/v1/accounts")
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(before.status).toBe(200);

    identities = [{ ...identities[0], revokedAt: "2026-07-13T04:00:00.000Z" }];
    const after = await request(target)
      .get("/testmails/api/v1/accounts")
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(after.status).toBe(401);
  });

  it("lists only in-scope metadata and never list-loads passwords", async () => {
    const response = await request(app())
      .get("/testmails/api/v1/accounts?project=oriso&environment=production-test")
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(response.status).toBe(200);
    expect(response.body).toHaveLength(1);
    expect(response.body[0]).toMatchObject({
      id: "mailbox:spider.pig@oriso.org",
      project: "oriso",
      environment: "production-test",
      kind: "mailbox"
    });
    expect(JSON.stringify(response.body)).not.toContain(orisoSecret);
    expect(JSON.stringify(response.body)).not.toContain("password");
  });

  it("hides cross-project accounts and allows one targeted secret", async () => {
    const crossProject = await request(app())
      .get(`/testmails/api/v1/accounts/${encodeURIComponent("mailbox:spider.pig@oriso.org")}/secret`)
      .set("Authorization", `Bearer ${orimoToken}`);
    expect(crossProject.status).toBe(404);

    const allowed = await request(app())
      .get(`/testmails/api/v1/accounts/${encodeURIComponent("mailbox:spider.pig@oriso.org")}/secret`)
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(allowed.status).toBe(200);
    expect(allowed.body).toEqual({ id: "mailbox:spider.pig@oriso.org", secret: orisoSecret });
  });

  it("rejects production as a query environment", async () => {
    const response = await request(app())
      .get("/testmails/api/v1/accounts?project=oriso&environment=production")
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(response.status).toBe(400);
    expect(response.body).toEqual({ error: "invalid_environment" });
  });

  it("returns latest mail and OTP only for an in-scope account", async () => {
    const calls: string[] = [];
    const mailReader: TestMailReader = {
      async latest(account, query) {
        calls.push(`mail:${account.email}:${query}`);
        return { id: "message-1", receivedAt: "2026-07-12T06:00:00Z", from: "sender@example.test", subject: "Verification", preview: "Code sent", text: "Your code is 123456" };
      },
      async otp(account, query) {
        calls.push(`otp:${account.email}:${query}`);
        return { code: "123456", messageId: "message-1", receivedAt: "2026-07-12T06:00:00Z" };
      }
    };
    const id = encodeURIComponent("mailbox:spider.pig@oriso.org");
    const mail = await request(app(mailReader))
      .get(`/testmails/api/v1/accounts/${id}/mail/latest?query=verification`)
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(mail.status).toBe(200);
    expect(mail.headers["cache-control"]).toBe("no-store");
    expect(mail.body.subject).toBe("Verification");

    const otp = await request(app(mailReader))
      .get(`/testmails/api/v1/accounts/${id}/otp?query=verification`)
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(otp.status).toBe(200);
    expect(otp.headers["cache-control"]).toBe("no-store");
    expect(otp.body).toEqual({ code: "123456", messageId: "message-1", receivedAt: "2026-07-12T06:00:00Z" });
    const totp = await request(app(mailReader))
      .get(`/testmails/api/v1/accounts/${id}/otp?source=totp`)
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(totp.status).toBe(404);
    expect(totp.body).toEqual({ error: "totp_not_found" });
    expect(calls).toEqual([
      "mail:spider.pig@oriso.org:verification",
      "otp:spider.pig@oriso.org:verification"
    ]);
  });

  it("does not call JMAP for a cross-project mail request", async () => {
    let called = false;
    const mailReader: TestMailReader = {
      async latest() { called = true; return null; },
      async otp() { called = true; return null; }
    };
    const id = encodeURIComponent("mailbox:spider.pig@oriso.org");
    const response = await request(app(mailReader))
      .get(`/testmails/api/v1/accounts/${id}/otp`)
      .set("Authorization", `Bearer ${orimoToken}`);
    expect(response.status).toBe(404);
    expect(called).toBe(false);
  });

  it("records only the authenticated identity id as last-use metadata", async () => {
    const database = createDatabase(path.join(mkdtempSync(path.join(tmpdir(), "test-access-usage-")), "test.sqlite"));
    const target = createApp({
      passwordHash: "unused",
      secureCookies: false,
      database,
      loadAccounts: () => [account("spider.pig@oriso.org", orisoSecret)],
      machineIdentities: [identity("codex-m4-oriso", orisoToken, "oriso")]
    });
    const response = await request(target)
      .get("/testmails/api/v1/accounts")
      .set("Authorization", `Bearer ${orisoToken}`);
    expect(response.status).toBe(200);
    expect(database.getMachineIdentityUsage()[0]).toMatchObject({ identityId: "codex-m4-oriso" });
    expect(JSON.stringify(database.getMachineIdentityUsage())).not.toContain(orisoToken);
    database.close();
  });
});
