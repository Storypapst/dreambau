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
