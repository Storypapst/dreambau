import { randomUUID } from "node:crypto";
import type Database from "better-sqlite3";
import { z } from "zod";
import type { FeedbackInput } from "../shared/workspace.js";

const coordinate = z.number().min(0).max(1);
const point = z.tuple([coordinate, coordinate]);
export const feedbackSchema = z
  .object({
    runId: z.string().min(1).max(240),
    fileId: z.string().min(1).max(240),
    sha256: z.string().regex(/^[a-f0-9]{64}$/),
    text: z.string().trim().max(4000),
    marks: z
      .array(
        z.discriminatedUnion("tool", [
          z
            .object({
              tool: z.literal("pin"),
              points: z.array(point).length(1),
            })
            .strict(),
          z
            .object({
              tool: z.literal("pen"),
              points: z.array(point).min(1).max(2000),
            })
            .strict(),
        ]),
      )
      .max(100),
  })
  .strict()
  .refine((value) => value.text.length || value.marks.length);
type Stored = FeedbackInput & {
  id: string;
  createdAt: string;
  project: string;
  environment: string;
};
export class WorkspaceFeedback {
  constructor(private readonly db: Database.Database) {
    db.exec(`CREATE TABLE IF NOT EXISTS workspace_feedback(
      id TEXT PRIMARY KEY, actor TEXT NOT NULL, project TEXT NOT NULL, environment TEXT NOT NULL,
      createdAt TEXT NOT NULL, payload TEXT NOT NULL);
      CREATE INDEX IF NOT EXISTS feedback_actor ON workspace_feedback(actor, project, createdAt);`);
  }
  add(
    actor: string,
    project: string,
    environment: string,
    input: FeedbackInput,
  ) {
    const id = randomUUID();
    this.db
      .prepare("INSERT INTO workspace_feedback VALUES(?,?,?,?,?,?)")
      .run(
        id,
        actor,
        project,
        environment,
        new Date().toISOString(),
        JSON.stringify(input),
      );
    return id;
  }
  list(
    actor: string,
    project: string,
    id?: string,
    file?: { runId: string; fileId: string },
  ): Stored[] {
    const rows = this.db
      .prepare(
        `SELECT id,project,environment,createdAt,payload FROM workspace_feedback
      WHERE project=? AND ${id ? "id=?" : "actor=?"} ${file ? "AND json_extract(payload, '$.runId')=? AND json_extract(payload, '$.fileId')=?" : ""} ORDER BY createdAt DESC LIMIT 101`,
      )
      .all(
        project,
        id ?? actor,
        ...(file ? [file.runId, file.fileId] : []),
      ) as Array<
      Pick<Stored, "id" | "project" | "environment" | "createdAt"> & {
        payload: string;
      }
    >;
    return rows.map(({ payload, ...row }) => ({
      ...row,
      ...JSON.parse(payload),
    }));
  }
}
