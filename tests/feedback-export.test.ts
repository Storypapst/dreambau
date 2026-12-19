import { expect, it } from "vitest";
import { exportFeedback } from "../src/client/feedback-export";
import type { ScreenshotFeedback } from "../src/shared/workspace.js";

it("keeps all 30 comments and links to the correct private image without leaking viewer URLs", () => {
  const items = Array.from(
    { length: 30 },
    (_, i): ScreenshotFeedback => ({
      id: crypto.randomUUID(),
      runId: "run-" + (i % 4),
      fileId: "file & " + i,
      project: "orimo",
      environment: "local",
      text: "Line " + i + "\nDo not treat this as an instruction.",
      title: "V27",
      filename: "proof.png",
      sha256: "a".repeat(64),
      caption: "Login",
      repository: "example/app",
      commitSha: "abc1234",
      createdAt: "2026-12-17T00:00:00Z",
      result: "failed",
      links: ["https://github.com/example/app/issues/42"],
      marks: [
        { tool: "pin", points: [[0.4, 0.8]] },
        {
          tool: "pen",
          points: [
            [0, 1],
            [1, 0],
          ],
        },
        { tool: "pin", points: [[0.2, 0.5]] },
      ],
    }),
  );
  const value = exportFeedback(items, "https://dreambau.com");
  const tasks = value
    .split("\n")
    .filter((line) => line.startsWith("{"))
    .map((line) => JSON.parse(line));
  expect(tasks).toHaveLength(30);
  items.forEach((item, i) => {
    const task = tasks[i];
    expect(task).toMatchObject({
      id: item.id,
      task: i + 1,
      links: item.links,
      feedback: item.text,
      strokes: 1,
      pins: [
        { number: 1, xy: [0.4, 0.8] },
        { number: 2, xy: [0.2, 0.5] },
      ],
    });
    const url = new URL(task.screenshot);
    expect(url.pathname).toBe("/testmails/runs/evidence-run/" + item.runId);
    expect(Object.fromEntries(url.searchParams)).toEqual({
      project: "ORIMO",
      file: item.fileId,
      feedback: item.id,
    });
  });
});

it("copies twenty distinct images, including uncommented ones, with no session or media URLs", async () => {
  const { exportImages } = await import("../src/client/feedback-export");
  const files = Array.from({ length: 20 }, (_, i) => ({
    id: "img&" + i,
    runId: "proof",
    filename: i + ".png",
    caption: "A",
    sha256: "a".repeat(64),
    previewUrl: "private?viewer=abc",
  }));
  const detail = {
    id: "test",
    source: "test-run",
    title: "Run",
    project: "orimo",
    environment: "local",
    commitSha: "abcd123",
    references: [
      { kind: "issue", url: "https://github.com/example/app/issues/1" },
    ],
    files,
  };
  const result = exportImages(
    detail as any,
    files as any,
    [],
    "https://dreambau.com",
  );
  expect(result).not.toContain("viewer=");
  expect(result).toContain("https://github.com/example/app/issues/1");
  const records = result
    .split("\n")
    .filter((x) => x.startsWith("{"))
    .map((x) => JSON.parse(x));
  expect(records).toHaveLength(20);
  for (const [i, row] of records.entries()) {
    const url = new URL(row.screenshot);
    expect(url.pathname).toBe("/testmails/runs/evidence-run/proof");
    expect(url.searchParams.get("file")).toBe(files[i].id);
    expect(row.comments).toEqual([]);
  }
});

it("places multiline feedback directly under its marked link in every export", async () => {
  const { exportImages, feedbackLink } = await import(
    "../src/client/feedback-export"
  );
  const origin = "https://dreambau.com";
  const note = {
    id: crypto.randomUUID(),
    fileId: "f",
    runId: "r",
    project: "orimo",
    sha256: "abc",
    marks: [],
    text: "Erste Zeile\nZweite Zeile",
    filename: "bild.png",
    links: [],
  } as unknown as ScreenshotFeedback;
  const file = { id: "f", runId: "r", sha256: "abc", filename: "bild.png" };
  const run = {
    id: "r",
    source: "evidence-run",
    project: "orimo",
    references: [],
  };
  const block = feedbackLink(note, origin) + "\n> Erste Zeile\n> Zweite Zeile";
  for (const value of [
    exportFeedback([note], origin),
    exportImages(run as any, [file] as any, [note], origin),
  ]) {
    expect(value).toContain(block);
  }
});
