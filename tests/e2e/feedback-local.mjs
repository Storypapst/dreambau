import { createServer } from "vite";
import { chromium, expect } from "@playwright/test";
import assert from "node:assert/strict";
const vite = await createServer({ server: { host: "127.0.0.1", port: 0 } });
await vite.listen();
const browser = await chromium.launch(
  process.env.FEEDBACK_CHROME ? { channel: "chrome" } : {},
);
try {
  for (const colorScheme of ["light", "dark"]) {
    for (const [width, height] of [
      [1440, 900],
      [390, 844],
      [820, 1180],
    ]) {
      const ctx = await browser.newContext({
        viewport: { width, height },
        colorScheme,
        permissions: ["clipboard-read", "clipboard-write"],
      });
      // Synthetic browser adapter. This test never requests real microphone access.
      await ctx.addInitScript(() => {
        let calls = 0;
        window.SpeechRecognition = class {
          start() {
            if (++calls === 1) this.onerror({ error: "not-allowed" });
          }
          stop() {
            this.onresult({
              results: [
                { isFinal: true, 0: { transcript: calls === 3 ? "x".repeat(4000) : "Diktierter Zusatz." } },
              ],
            });
            this.onend();
          }
          abort() {}
        };
      });
      const page = await ctx.newPage();
      page.setDefaultTimeout(10000);
      page.on("pageerror", (err) => console.log(err.message.slice(0, 170)));
      const origin = "http://127.0.0.1:" + vite.httpServer.address().port;
      await page.setContent(
        '<div style="width:390px;height:844px;background:#dde6ec">Screenshot</div>',
      );
      const screenshot = process.env.FEEDBACK_SCREENSHOT
        ? { path: process.env.FEEDBACK_SCREENSHOT }
        : {
            body: await page.locator("div").screenshot(),
            contentType: "image/png",
          };
      let rejectSave = true;
      const file = {
        id: "shot",
        runId: "demo",
        kind: "screenshot",
        filename: "login-390.png",
        caption: "Anmeldung · 390 × 844",
        contentType: "image/png",
        byteSize: 124694,
        sha256: "a".repeat(64),
        previewUrl:
          "/testmails/api/workspace/evidence/demo/files/shot/content?viewer=demo",
        processingState: "ready",
      };
      const run = {
        id: "demo",
        source: "evidence-run",
        title: "Anmeldung",
        owner: "codex",
        project: "orimo",
        environment: "local",
        createdAt: "2026-12-16T11:00:00Z",
        lifecycle: "draft",
        result: "passed",
        commitSha: "abc1234",
        repository: "example/app",
        filesCount: 20,
        files: [
          file,
          ...Array.from({ length: 19 }, (_, i) => ({
            ...file,
            id: "other" + i,
            caption: "Ansicht " + (i + 2),
            filename: "view-" + (i + 2) + ".png",
            previewUrl: file.previewUrl.replace("/shot/", "/other" + i + "/"),
          })),
        ],
        events: [],
        references: [],
        accounts: [],
        evidenceStatus: "available",
      };
      const rows = [];
      await page.route("**/*", async (r) => {
        const url = new URL(r.request().url()),
          path = url.pathname;
        if (url.origin !== origin) return r.abort();
        if (r.request().isNavigationRequest())
          return r.fulfill({
            contentType: "text/html",
            body: await vite.transformIndexHtml(
              "/testmails/",
              '<html><meta name="viewport" content="width=device-width,initial-scale=1"><body><div id="root"></div><script type="module" src="/tests/helpers/feedback-preview.tsx"></script></body></html>',
            ),
          });
        if (!path.startsWith("/testmails/api/")) return r.continue();
        if (path.endsWith("/content")) return r.fulfill({ ...screenshot });
        if (path.endsWith("/feedback")) {
          if (r.request().method() === "POST") {
            if (rejectSave) {
              rejectSave = false;
              return r.fulfill({ status: 503, json: { error: "unavailable" } });
            }
            const id = crypto.randomUUID();
            rows.push({
              ...run,
              ...r.request().postDataJSON(),
              filename: file.filename,
              caption: file.caption,
              id,
              links: ["https://github.com/example/app/issues/42"],
            });
            return r.fulfill({ json: { id } });
          }
          return r.fulfill({ json: { items: rows, more: false } });
        }
        if (path.endsWith("/runs"))
          return r.fulfill({
            json: {
              items: [run],
              nextCursor: null,
              evidenceStatus: "available",
            },
          });
        if (path.endsWith("/demo")) return r.fulfill({ json: run });
        return r.fulfill({ status: 404, json: { error: "unavailable" } });
      });
      try {
        await page.goto(
          origin + "/testmails/runs/evidence-run/demo?project=ORIMO&file=shot",
        );
        const button = (name) =>
          page.getByRole("button", { name, exact: true });
        await button("Nummer").click();
        const target = page.locator("svg.drawing");
        await target.click({ position: { x: 50, y: 80 } });
        await target.click({ position: { x: 90, y: 120 } });
        await button("Stift").click();
        const b = await target.boundingBox();
        await page.mouse.move(b.x + 12, b.y + b.height * 0.84);
        await page.mouse.down();
        await page.mouse.move(b.x + b.width * 0.75, b.y + b.height * 0.84, {
          steps: 10,
        });
        await page.mouse.up();
        await page
          .getByLabel("Kommentar")
          .fill(
            "1. Abstand prüfen.\n2. Ist der Hinweis auf dem Handy vollständig sichtbar?",
          );
        if (process.env.FEEDBACK_OUTPUT)
          await page.screenshot({
            path:
              process.env.FEEDBACK_OUTPUT +
              "/" +
              colorScheme +
              "-" +
              width +
              "-editor.png",
            animations: "disabled",
          });
        await button("Diktieren").click();
        await expect(page.getByText(/Spracherkennungsdienst/)).toBeVisible();
        if (process.env.FEEDBACK_OUTPUT)
          await page.screenshot({
            path:
              process.env.FEEDBACK_OUTPUT +
              "/" +
              colorScheme +
              "-" +
              width +
              "-voice.png",
            animations: "disabled",
          });
        await button("Diktat starten").click();
        await expect(page.getByText(/Mikrofon gesperrt/)).toBeVisible();
        await expect(page.getByLabel("Kommentar")).toHaveValue(/^1\. Abstand/);
        await button("Diktieren").click();
        await button("Diktat starten").click();
        await expect(button("Bild und Kommentar kopieren")).toBeDisabled();
        await button("Stopp").click();
        await expect(page.getByLabel("Kommentar")).toHaveValue(
          /sichtbar\? Diktierter Zusatz\.$/,
        );
        await button("Diktieren").click();
        await button("Diktat starten").click();
        await button("Stopp").click();
        await expect(button("Einfügen")).toBeDisabled();
        await page.getByLabel("Kommentar").fill("");
        await expect(button("Einfügen")).toBeEnabled();
        await button("Einfügen").click();
        await expect(page.getByLabel("Kommentar")).toHaveValue("x".repeat(4000));
        await page
          .getByLabel("Kommentar")
          .fill("Erste Zeile\nKorrigierter Text zum Abstand");
        await page.locator(".shot-frame img").dispatchEvent("error");
        await expect(page.getByLabel("Kommentar")).toHaveValue(/Abstand/);
        await button("Fertig").click();
        await expect(
          page
            .getByRole("alert")
            .filter({ hasText: "Speichern fehlgeschlagen" }),
        ).toBeVisible();
        await expect(page.getByLabel("Kommentar")).toHaveValue(/Abstand/);
        await expect(page.locator(".shot-frame circle")).toHaveCount(2);
        await button("Fertig").click();
        await expect(page.locator(".shot-note")).toHaveCount(1);
        assert.equal(rows[0].marks.length, 3);
        await button("Bild und Kommentar kopieren").click();
        await expect(page.getByText("Kopiert", { exact: true })).toBeVisible();
        const getImages = async () =>
          (await page.evaluate(() => navigator.clipboard.readText()))
            .split("\n")
            .filter((x) => x.startsWith("{"))
            .map((row) => JSON.parse(row));
        const checkText = async () =>
          assert.ok(
            (
              await page.evaluate(() => navigator.clipboard.readText())
            ).includes("> Erste Zeile\n> Korrigierter Text zum Abstand"),
          );
        await checkText();
        assert.equal((await getImages()).length, 1);
        assert.equal((await getImages())[0].comments.length, 1);
        await button("Close").click();
        await button("Bilder kopieren").click();
        await button("20 Bilder für KI kopieren").click();
        await expect(page.getByText("Kopiert", { exact: true })).toBeVisible();
        await checkText();
        assert.equal((await getImages()).length, 20);
        if (process.env.FEEDBACK_OUTPUT)
          await page.screenshot({
            path:
              process.env.FEEDBACK_OUTPUT +
              "/" +
              colorScheme +
              "-" +
              width +
              "-images.png",
            animations: "disabled",
          });
        await button("Auswahl aufheben").click();
        await page.locator(".feedback-list input").nth(1).check();
        await button("1 Bild für KI kopieren").click();
        await expect(page.getByText("Kopiert", { exact: true })).toBeVisible();
        assert.equal((await getImages())[0].comments.length, 0);
        await button("Close").click();
        await button("Feedback").click();
        await button("1 für KI kopieren").click();
        await expect(page.getByText("Kopiert", { exact: true })).toBeVisible();
        await checkText();
        const clip = await page.evaluate(() => navigator.clipboard.readText());
        const note = JSON.parse(clip.split("\n").at(-1));
        assert.equal(note.pins.length, 2);
        assert.equal(note.strokes, 1);
        if (process.env.FEEDBACK_OUTPUT)
          await page.screenshot({
            path:
              process.env.FEEDBACK_OUTPUT +
              "/" +
              colorScheme +
              "-" +
              width +
              "-basket.png",
            animations: "disabled",
          });
        await page.goto(note.screenshot);
        await expect(page.locator(".shot-frame circle")).toHaveCount(2);
        await button("Nummer").click();
        await target.click({ position: { x: 10, y: 15 } });
        await button("Close").click();
        await expect(page.getByRole("dialog")).toHaveCount(0);
        assert.equal(rows.length, 2);
        console.log(width, colorScheme, "passed");
      } finally {
        await ctx.close();
      }
    }
  }
} finally {
  await browser.close();
  await vite.close();
}
