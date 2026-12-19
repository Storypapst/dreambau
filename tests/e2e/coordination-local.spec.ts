import { test, expect, type Route } from "@playwright/test";
import express from "express";
import { once } from "node:events";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { workStateFixture } from "../helpers/work-state-fixture";
import { loadRuntimeStatuses } from "../../src/server/runtime-status";

test("local scoped dashboard, copy, ticket persistence and PR list", async ({ page }) => {
  const dir = mkdtempSync(join(tmpdir(), "coordination-"));
  const file = join(dir, "report.json");
  const old = process.env.ORISO_SECURITY_REGISTER;
  writeFileSync(
    file,
    JSON.stringify({
      release: "invalid-release",
      rows: [
        {
          id: "S01",
          ticket: 752,
          image: "synapse",
          package: "libxml2",
          previous: "1",
          current: "2",
          open: true,
          advisory: "CVE-2026-6653",
          scanned: "2026-12-16T12:27:18Z",
          extra: "private",
        },
        {
          id: "I02",
          ticket: 754,
          image: "infisical",
          package: "libbrotli1",
          previous: "1",
          current: "2",
          open: false,
          advisory: "CVE-2026-42496",
          scanned: "2026-12-16T12:27:18Z",
        },
      ],
    }),
  );
  process.env.ORISO_SECURITY_REGISTER = process.env.LOCAL_COORDINATION_REPORT || file;
  const app = express();
  app.use("/testmails", express.static("dist/client"));
  const server = app.listen(0, "127.0.0.1");
  await once(server, "listening");
  const address = server.address();
  if (!address || typeof address === "string") throw Error();
  const base = "http://127.0.0.1:" + address.port + "/testmails/";
  const f = workStateFixture({ expectedOrigin: new URL(base).origin });
  f.store.setInternalTaskGrant({ ...f.scope, allowed: true });
  f.store.createWorkItem(f.scope, {
    goal: "Codex · Regressionstest für den Image-Wechsel ergänzen",
    priority: "P1",
    state: "in_progress",
    links: [],
  });
  app.use(f.app);
  try {
    const login = base + "api/auth/passkeys/authentication/";
    const options = await page.request.post(login + "options", { data: { email: f.user.email } });
    const session = await page.request.post(login + "verify", {
      data: { flowId: (await options.json()).flowId, response: { id: f.user.id + "-credential" } },
    });
    expect(session.status()).toBe(200);
    const report = await (await page.request.get(base + "api/coordination")).json();
    expect(report.security.state).toBe("ready");
    expect(report.security).not.toHaveProperty("release");
    expect(report.security.rows[0]).not.toHaveProperty("extra");
    const statuses = await loadRuntimeStatuses(["oriso"], {
      fetcher: async () => new Response(null, { status: 403 }),
    });
    await page.route(base + "api/coordination/runtime", (route) => route.fulfill({ json: statuses }));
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
    await expect(page.getByText("SigNoz Pre-Dev", { exact: true })).toBeVisible();
    await expect(page.getByText("Nicht verifiziert", { exact: true }).first()).toBeVisible();
    await expect(page.getByText("Kio Bugfix", { exact: true })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "ORIMO" })).toHaveCount(0);
    await expect(page.getByRole("heading", { name: "Betrieb & Sicherheit" })).toBeVisible();
    await expect(page.getByText(/kopieren/i)).toHaveCount(0);
    await expect(page.getByLabel("Ziel", { exact: true })).toHaveCount(0);
    await page.getByRole("button", { name: "Mehr · SigNoz Dev", exact: true }).click();
    await expect(page.getByRole("menuitem", { name: "Öffnen" })).toHaveAttribute(
      "href",
      "https://signoz.oriso.org",
    );
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    const security = page.getByRole("region", { name: "Sicherheit" });
    await expect(security.getByRole("article")).toHaveCount(
      report.security.rows.filter((r: { open: boolean }) => r.open).length,
    );
    await expect(page.getByText("Interne Tickets")).toBeVisible();
    const snap = process.env.LOCAL_COORDINATION_SCREENSHOTS;
    if (snap) {
      await page.getByRole("heading", { name: "Betrieb & Sicherheit" }).click();
      if (page.viewportSize()!.width > 800) await page.setViewportSize({ width: 1480, height: 1160 });
      await page.screenshot({ path: join(snap, "Koordination.png") });
    }
    await page.getByRole("button", { name: /^Details · ORISO Delivery/ }).click();
    await expect(page.getByRole("dialog").getByText("Welches Problem löst das?")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await security.getByRole("button", { name: /^Alle / }).click();
    await expect(security.getByRole("article")).toHaveCount(report.security.rows.length);
    await page.getByLabel("Befunde filtern").fill("S01");
    await expect(security.getByRole("article")).toHaveCount(1);
    const trigger = security.getByRole("button", { name: /Mehr · S01/ });
    await trigger.press("Enter");
    await page.getByRole("menuitem", { name: "Prompt kopieren" }).click();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toContain("S01");
    await security.getByRole("button", { name: "Mehr · Sicherheit" }).click();
    if (snap) await page.screenshot({ path: join(snap, "Menue.png") });
    await page.getByRole("menuitem", { name: "Retro kopieren" }).click();
    const retro = await page.evaluate(() => navigator.clipboard.readText());
    expect(retro).toContain("S01");
    expect(retro).not.toContain("I02");
    await page.getByRole("button", { name: "Neues Ticket" }).click();
    await page.getByLabel("Ziel", { exact: true }).fill("Kio · Pre-Dev nach dem Rollout prüfen");
    const listUrl = base + "api/work-state/items";
    let resolveCreate!: (route: Route) => void;
    const pendingCreate = new Promise<Route>((resolve) => {
      resolveCreate = resolve;
    });
    await page.route(listUrl, resolveCreate, { times: 1 });
    await page.getByText("Ticket anlegen").click();
    const create = await pendingCreate;
    await expect(page.getByRole("button", { name: "Abbrechen" })).toBeDisabled();
    await expect(page.getByLabel("Ziel", { exact: true })).toBeDisabled();
    await create.fulfill({ status: 409, json: { error: "conflict" } });
    await expect(page.getByLabel("Ziel", { exact: true })).toBeEnabled();
    await expect(page.getByLabel("Ziel", { exact: true })).toHaveValue(
      "Kio · Pre-Dev nach dem Rollout prüfen",
    );
    await page.getByText("Ticket anlegen").click();
    const status = page.getByLabel(/^Status · Kio/);
    await expect(status).toBeVisible();
    await status.selectOption("blocked");
    await expect(status).toHaveValue("blocked");
    await page.reload();
    await expect(status).toHaveValue("blocked");
    const tickets = page.getByRole("heading", { name: "Interne Tickets" }).locator("../..");
    if (snap) await tickets.screenshot({ path: join(snap, "Tickets.png") });
    await tickets.getByRole("button", { name: /Mehr · Codex/ }).click();
    await page.getByRole("menuitem", { name: "Übergabe kopieren" }).click();
    await expect(tickets.getByRole("status").first()).toBeVisible();
    await tickets.getByRole("button", { name: "Mehr · Tickets", exact: true }).click();
    await page.getByRole("menuitem", { name: "Pull Requests" }).click();
    await expect(page.getByRole("heading", { name: "ORISO Arbeitsstand" })).toBeVisible();
    await expect(page.getByText("Teilweise Daten")).toBeVisible();
    await page.getByRole("tab", { name: /Datenstand/ }).click();
    await expect(page).toHaveURL(/wsView=data/);
    await page.reload();
    await expect(page.getByRole("tab", { name: /Datenstand/ })).toHaveAttribute("aria-selected", "true");
    if (snap) await page.screenshot({ path: join(snap, "PullRequests.png") });
    await page.getByRole("button", { name: "Zurück", exact: true }).click();
    await expect(status).toHaveValue("blocked");
    await expect(page).not.toHaveURL(/wsView=|view=work-state/);
    await page.reload();
    await expect(status).toHaveValue("blocked");
    // A denied context must invalidate even an already in-flight ticket list.
    let resolveList!: (route: Route) => void;
    const pendingList = new Promise<Route>((resolve) => {
      resolveList = resolve;
    });
    await page.route(listUrl, resolveList, { times: 1 });
    await page.route(
      listUrl + "/*/handover?*",
      (route) => route.fulfill({ status: 403, json: { error: "scope_denied" } }),
      { times: 1 },
    );
    await status.selectOption("in_progress");
    const list = await pendingList;
    const authorized = await list.fetch();
    await tickets.getByRole("button", { name: /Mehr · Codex/ }).click();
    await page.getByRole("menuitem", { name: "Übergabe kopieren" }).click();
    await expect(status).toHaveCount(0);
    await list.fulfill({ response: authorized });
    await expect.poll(() => list.request().failure()?.errorText).toContain("ERR_ABORTED");
    await expect(status).toHaveCount(0);
    await tickets.getByRole("button", { name: "Erneut laden" }).click();
    await expect(status).toHaveValue("in_progress");
    await expect(status).toBeEnabled();
    await expect
      .poll(() => page.evaluate(() => document.documentElement.scrollWidth <= innerWidth))
      .toBe(true);
  } finally {
    server.close();
    f.close();
    if (old === undefined) delete process.env.ORISO_SECURITY_REGISTER;
    else process.env.ORISO_SECURITY_REGISTER = old;
    rmSync(dir, { recursive: true, force: true });
  }
});
