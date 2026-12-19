import type Database from "better-sqlite3";
import { Router } from "express";
import { z } from "zod";
import type { HumanUser } from "./passkey-store.js";

const label = z
  .string()
  .trim()
  .min(1)
  .max(100)
  .regex(/^[\p{L}\p{N}_. ·:@()+-]+$/u);
const count = z.number().int().min(0).max(10000000);
const skill = z
  .object({
    name: label,
    group: label,
    tokens: count,
    start: count.nullable(),
    uses: count.nullable(),
    mode: z.enum(["always", "auto", "manual", "archive"]),
  })
  .strict();
const inventory = z
  .object({
    date: z.iso.date(),
    catalog: count.nullable(),
    rules: count.nullable(),
    skills: z
      .array(skill)
      .max(600)
      .refine(
        (rows) =>
          new Set(rows.map((r) => r.group + "/" + r.name)).size === rows.length,
      ),
    repos: z
      .array(
        z
          .object({
            name: label,
            agents: count.nullable(),
            claude: count.nullable(),
            branch: z.enum(["dev", "pre-dev", "unknown"]),
            config: z.boolean(),
            cloud: z.boolean(),
          })
          .strict(),
      )
      .max(100),
  })
  .strict();
const version = z.number().int().nonnegative();
const edit = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("inventory"), version, inventory }).strict(),
  z
    .object({
      kind: z.literal("prompt"),
      version,
      title: z
        .string()
        .trim()
        .min(1)
        .max(100)
        .regex(/^[^\r\n]+$/),
      text: z
        .string()
        .max(8000)
        .refine((s) => s.trim().length > 0),
    })
    .strict(),
]);
const assign = z
  .object({
    version,
    member: z.string().max(128),
    skills: z
      .array(label)
      .max(100)
      .refine((a) => a.length === new Set(a).size),
  })
  .strict();
const measurement = z
  .object({
    measuredAt: z.number().int().positive(),
    before: count.nullable(),
    after: count,
    sizes: z.array(count.nullable()).max(600),
    changes: z
      .array(
        z
          .object({
            index: z.number().int().min(0).max(599),
            archived: z.boolean(),
            confirmed: z.boolean(),
          })
          .strict(),
      )
      .max(600),
  })
  .strict();

const desktopProof = z
  .object({
    appliedAt: z.number().int().nonnegative(),
    sample: measurement.nullable(),
  })
  .strict()
  .refine((x) => !x.sample || x.sample.measuredAt > x.appliedAt);
type Workspace = {
  inventory: z.infer<typeof inventory> | null;
  history: { title: string; text: string; at: string }[];
};
type Assignment = { skills: string[]; confirmed: string | null };
export class ContextStore {
  constructor(private sql: Database.Database) {
    sql.exec(`CREATE TABLE IF NOT EXISTS context_studio(
 owner TEXT NOT NULL, project TEXT NOT NULL, scope TEXT NOT NULL, version INTEGER NOT NULL,
 payload TEXT NOT NULL, PRIMARY KEY(owner,project,scope))`);
  }
  read<T>(owner: string, project: string, scope: string, empty: T) {
    const row = this.sql
      .prepare(
        "SELECT version,payload FROM context_studio WHERE owner=? AND project=? AND scope=?",
      )
      .get(owner, project, scope) as
      | { version: number; payload: string }
      | undefined;
    return {
      version: row?.version ?? 0,
      ...(row ? (JSON.parse(row.payload) as T) : empty),
    };
  }
  save(
    owner: string,
    project: string,
    scope: string,
    expected: number,
    value:
      | Workspace
      | Assignment
      | z.infer<typeof measurement>
      | z.infer<typeof desktopProof>,
  ) {
    const body = JSON.stringify(value);
    return (
      (expected === 0
        ? this.sql
            .prepare("INSERT OR IGNORE INTO context_studio VALUES(?,?,?,1,?)")
            .run(owner, project, scope, body)
        : this.sql
            .prepare(
              "UPDATE context_studio SET version=version+1,payload=? WHERE owner=? AND project=? AND scope=? AND version=?",
            )
            .run(body, owner, project, scope, expected)
      ).changes === 1
    );
  }
}

export function studioRouter(store: ContextStore, users: () => HumanUser[]) {
  const router = Router();
  router.use("/:project", (req, res, next) => {
    const user: HumanUser = res.locals.humanUser;
    if (!user.projects.some((p) => p === req.params.project))
      return res.sendStatus(403);
    if (
      req.method !== "GET" &&
      (req.get("X-Testmails-Viewer") !== user.id || !req.is("application/json"))
    )
      return res.sendStatus(403);
    next();
  });
  const personal = (id: string, p: string, s: string) =>
    store.read<Workspace>(id, p, s, { inventory: null, history: [] });
  const work = (id: string, p: string) =>
    store.read<Assignment>(id, p, "team", { skills: [], confirmed: null });
  // Only the paired Mac writes receipts over SSH. Browser edits cannot supply them.
  router.get("/:project/private/measurement", (req, res) => {
    res.set("Cache-Control", "private, no-store");
    const id = res.locals.humanUser.id;
    const project = req.params.project;
    const { version } = personal(id, project, "private");
    const { version: measured, ...body } = store.read(id, project, "cli", {});
    const result = measurement.safeParse(body);
    const { version: seen, ...record } = store.read(id, project, "desktop", {});
    const desktop = desktopProof.safeParse(record);
    res.json({
      version,
      paired: measured > 0 || seen > 0,
      desktop: seen === version && desktop.success ? desktop.data : null,
      measurement: measured === version && result.success ? result.data : null,
    });
  });
  router.get("/:project/team", (req, res) => {
    const u: HumanUser = res.locals.humanUser,
      p = req.params.project;
    const visible =
      u.role === "admin" && res.locals.session.method === "passkey"
        ? users().filter(
            (x) => x.status === "active" && x.projects.some((v) => v === p),
          )
        : [u];
    res.json(
      visible.map((x) => ({ id: x.id, name: x.name, ...work(x.id, p) })),
    );
  });
  router.put("/:project/team", (req, res) => {
    const u: HumanUser = res.locals.humanUser,
      p = req.params.project;
    if (u.role !== "admin" || res.locals.session.method !== "passkey")
      return res.sendStatus(403);
    const a = assign.safeParse(req.body);
    if (!a.success) return res.sendStatus(400);
    const { member, skills, version } = a.data;
    if (
      !users().some(
        (x) =>
          x.id === member &&
          x.status === "active" &&
          x.projects.some((v) => v === p),
      )
    )
      return res.sendStatus(403);
    if (!store.save(member, p, "team", version, { skills, confirmed: null }))
      return res.sendStatus(409);
    res.json(work(member, p));
  });
  router.post("/:project/team/confirm", (req, res) => {
    const u: HumanUser = res.locals.humanUser,
      p = req.params.project;
    const current = work(u.id, p);
    if (
      !current.skills.length ||
      current.version !== req.body?.version ||
      !store.save(u.id, p, "team", current.version, {
        skills: current.skills,
        confirmed: new Date().toISOString(),
      })
    )
      return res.sendStatus(409);
    res.json(work(u.id, p));
  });
  router
    .route("/:project/:scope")
    .all((req, res, next) => {
      if (!["private", "test"].includes(req.params.scope))
        return res.sendStatus(404);
      next();
    })
    .get((req, res) =>
      res.json(
        personal(res.locals.humanUser.id, req.params.project, req.params.scope),
      ),
    )
    .put((req, res) => {
      const op = edit.safeParse(req.body);
      if (!op.success) return res.sendStatus(400);
      const { scope, project } = req.params,
        id = res.locals.humanUser.id;
      const { history, inventory } = personal(id, project, scope);
      const x = op.data;
      if (
        x.kind === "inventory" &&
        project !== "oriso" &&
        x.inventory.repos.length
      )
        return res.sendStatus(400);
      const value =
        x.kind === "inventory"
          ? { inventory: x.inventory, history }
          : {
              inventory,
              history: [
                { title: x.title, text: x.text, at: new Date().toISOString() },
                ...history,
              ].slice(0, 50),
            };
      if (!store.save(id, project, scope, x.version, value))
        return res.sendStatus(409);
      res.json(personal(id, project, scope));
    });
  return router;
}
