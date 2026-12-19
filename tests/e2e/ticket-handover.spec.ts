import { test, expect } from "@playwright/test";
import { once } from "node:events";
import express from "express";
import { workStateFixture } from "../helpers/work-state-fixture";

test("epic, evidence, session, acceptance and saved Markdown handover", async ({ page }) => {
  const app = express();
  app.use("/testmails", express.static("dist/client"));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  const base = "http://127.0.0.1:" + address.port + "/testmails/";
  const f = workStateFixture({ expectedOrigin: new URL(base).origin });
  try {
    f.store.importIssueTree("A", "OpenResilienceInitiative/repoA", [
      { number: 60, parent: null, title: "Login rollout", closed: false, epic: true, brief: {} },
      {
        number: 61,
        parent: 60,
        title: "Browser sign-in",
        closed: false,
        epic: false,
        brief: { tests: [{ title: "Check sign-in", phase: "dev", result: "pending" }] },
      },
      {
        number: 62,
        parent: 60,
        title: "Mobile checks",
        closed: false,
        epic: false,
        brief: { notes: "Sibling context" },
      },
    ]);
    app.use(f.app);
    const login = base + "api/auth/passkeys/authentication/";
    const options = await page.request.post(login + "options", { data: { email: f.user.email } });
    const session = await page.request.post(login + "verify", {
      data: { flowId: (await options.json()).flowId, response: { id: f.user.id + "-credential" } },
    });
    expect(session.status()).toBe(200);
    await page.addInitScript(() => {
      let value = "";
      Object.defineProperty(navigator, "clipboard", {
        value: {
          writeText: async (text: string) => {
            value = text;
          },
          readText: async () => value,
        },
      });
    });
    await page.goto(base + "#coordination");
    const tickets = page.getByRole("heading", { name: "Interne Tickets" }).locator("../..");
    const child = tickets.getByRole("button", { name: "Browser sign-in", exact: true });
    const collapse = tickets.getByRole("button", { name: /Untertickets · Login rollout/ });
    await collapse.click();
    await expect(child).toBeHidden();
    await collapse.click();
    await child.click();
    await tickets.getByLabel("Notizen & Auftrag").fill("Test access from another browser");
    await tickets.getByLabel("Skill · Browser sign-in").focus();
    await tickets.getByLabel("Skill · Browser sign-in").selectOption("Understand Kit/oriso-quality-gate");
    await tickets.getByLabel("Skill-Anweisung").fill("Repeat after logout");
    await tickets.getByLabel("Bestanden · Check sign-in").check();
    await tickets.getByLabel("Phase 1").selectOption("pre-dev");
    await tickets.getByText("Belege & Sessions", { exact: true }).click();
    await tickets.getByText("Beleg hinzufügen", { exact: true }).click();
    await tickets.getByLabel("Beleg 1", { exact: true }).fill("m1:/work/preview.png");
    await tickets.getByText("Session hinzufügen", { exact: true }).click();
    await tickets.getByLabel("Agent 1").fill("Claude · M1");
    await tickets.getByLabel("Session 1").fill("https://example.test/chat/1");
    await tickets.getByRole("button", { name: "Speichern", exact: true }).click();
    await expect(tickets.getByText(/Gespeichert ·/)).toBeVisible();
    const href = await tickets.getByRole("link", { name: "Ticket-Link" }).getAttribute("href");
    await page.goto(new URL(href!, base).toString());
    await expect(tickets.getByLabel("Notizen & Auftrag")).toHaveValue("Test access from another browser");
    await expect(tickets.getByLabel("Bestanden · Check sign-in")).toBeChecked();
    await expect(tickets.getByLabel("Phase 1")).toHaveValue("pre-dev");
    await expect(tickets.getByRole("link", { name: "Claude · M1" }).first()).toHaveAttribute(
      "href",
      "https://example.test/chat/1",
    );
    await tickets.getByRole("button", { name: /Mehr · Browser sign-in/ }).click();
    await page.getByRole("menuitem", { name: "Übergabe kopieren" }).click();
    await expect
      .poll(() => page.evaluate(() => navigator.clipboard.readText()))
      .toContain("Repeat after logout");
    const handoff = await page.evaluate(() => navigator.clipboard.readText());
    for (const text of [
      "Login rollout",
      "Browser sign-in",
      "oriso-quality-gate/SKILL.md",
      "[x] pre-dev",
      "Claude · M1",
      "m1:/work/preview.png",
      "https://example.test/chat/1",
    ])
      expect(handoff).toContain(text);
    expect(handoff).not.toContain("Sibling context");
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  } finally {
    server.close();
    f.close();
  }
});
