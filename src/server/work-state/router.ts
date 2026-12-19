import { availableSkills } from "./handover.js";
import type { ContextStore } from "../context-studio.js";
import { createContextService } from "./context.js";
import express from "express";
import { createAttentionService } from "./attention.js";
import type { FreshnessMode } from "./classify.js";
import { z } from "zod";
import type { HumanUser } from "../passkey-store.js";
import { WorkStateError, type RepoScope } from "./model.js";
import type { WorkStateStore } from "./store.js";

/** Must be mounted behind requireActiveHumanSession. No grants can be mutated here. */
export function createWorkStateRouter(
  store: WorkStateStore | undefined,
  options: { mode?: FreshnessMode; studio?: ContextStore } = {},
) {
  const router = express.Router();
  const attention = store ? createAttentionService(store, options) : undefined;
  router.use((_req, res, next) => {
    const user = res.locals.humanUser as HumanUser | undefined;
    if (!user || user.status !== "active") return res.status(403).json({ error: "strong_auth_required" });
    if (!user.projects.includes("oriso")) return res.status(403).json({ error: "scope_denied" });
    if (!store) return res.status(503).json({ error: "work_state_unavailable" });
    res.locals.workStateScope = { project: "oriso", actorId: user.id } satisfies RepoScope;
    next();
  });
  const scope = (res: express.Response) => res.locals.workStateScope as RepoScope;
  router.use(createContextRoutes(store, options));
  router.get("/attention", (req, res) => res.json(attention!.listAttention(scope(res), req.query)));
  router.get("/repositories/:id/pulls/:number", (req, res) =>
    res.json(
      attention!.detail(
        scope(res),
        String(req.params.id),
        z.coerce.number().int().positive().parse(req.params.number),
      ),
    ),
  );
  router.get("/repositories", (_req, res) => res.json({ items: store!.listRepositories(scope(res)) }));
  router.get("/pulls", (req, res) => res.json(store!.listPullRequests(scope(res), req.query)));
  router.get("/skills", (_req, res) => res.json({ items: availableSkills(options.studio, scope(res)) }));
  router.put("/items/:id/ticket", (req, res) =>
    res.json(store!.updateTicket(scope(res), String(req.params.id), req.body)),
  );
  router.get("/items", (_req, res) => res.json({ items: store!.listWorkItems(scope(res)) }));
  router.post("/items", (req, res) => res.status(201).json(store!.createWorkItem(scope(res), req.body)));
  router.get("/items/:id", (req, res) => res.json(store!.getWorkItem(scope(res), String(req.params.id))));
  router.patch("/items/:id", (req, res) =>
    res.json(store!.updateWorkItem(scope(res), String(req.params.id), req.body)),
  );
  router.put("/items/:id/checkpoint", (req, res) => {
    const key = req.header("Idempotency-Key");
    res.json(
      key === undefined
        ? store!.writeCheckpoint(scope(res), String(req.params.id), req.body)
        : store!.writeCheckpointOnce(scope(res), String(req.params.id), req.body, key),
    );
  });
  router.put("/items/:id/links", (req, res) =>
    res.json(store!.updateWorkItemLinks(scope(res), String(req.params.id), req.body)),
  );
  router.use((error: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
    if (error instanceof WorkStateError) return res.status(error.status).json({ error: error.message });
    if (error instanceof z.ZodError) return res.status(400).json({ error: "invalid_work_state_input" });
    res.status(500).json({ error: "work_state_failed" });
  });
  return router;
}

/** Shared bounded reads; caller establishes workStateScope and permission middleware. */
export function createContextRoutes(
  store: WorkStateStore | undefined,
  options: { basePath?: string; mode?: FreshnessMode } = {},
) {
  const router = express.Router(),
    service = store ? createContextService(store, options) : undefined;
  const scope = (res: express.Response) => res.locals.workStateScope as RepoScope;
  router.get("/context/attention", (req, res) => res.json(service!.summary(scope(res), req.query)));
  router.get("/items/:id/handover", (req, res) =>
    res.json(service!.handoverPage(scope(res), String(req.params.id), req.query)),
  );
  router.get("/items/:id/context", (req, res) =>
    res.json(service!.resume(scope(res), String(req.params.id))),
  );
  router.get("/items/:id/sections/:section", (req, res) =>
    res.json(service!.itemSection(scope(res), String(req.params.id), String(req.params.section), req.query)),
  );
  router.get("/repositories/:id/pulls/:number/sections/:section", (req, res) =>
    res.json(
      service!.pullSection(
        scope(res),
        String(req.params.id),
        z.coerce.number().int().positive().parse(req.params.number),
        String(req.params.section),
        req.query,
      ),
    ),
  );
  router.get("/items/:id/checkpoint-receipts/:key", (req, res) =>
    res.json(store!.getCheckpointReceipt(scope(res), String(req.params.id), String(req.params.key))),
  );
  return router;
}
