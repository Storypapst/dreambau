import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import { basename, dirname, isAbsolute, join, resolve } from "node:path";
import { z } from "zod";
import { repositorySchema } from "./model.js";
import { createWorkStateStore } from "./store.js";

const grants = z
  .object({
    actorId: z.union([z.uuid(), z.string().regex(/^machine:[a-zA-Z0-9._-]{1,160}$/)]),
    repositoryIds: z.array(z.string().regex(/^[1-9]\d*$/)).max(500),
    internal: z.boolean().default(false),
  })
  .strict();

const configSchema = z
  .object({
    databasePath: z.string().refine(isAbsolute),
    repositories: z
      .array(
        repositorySchema.extend({
          id: z.string().regex(/^[1-9]\d*$/),
          fullName: z.string().regex(/^OpenResilienceInitiative\/(?!\.{1,2}$)[A-Za-z0-9_.-]+$/),
        }),
      )
      .max(500),
    grants: z.array(grants),
  })
  .strict();

/** Local task storage only. No app installation, webhook or network jobs start here. */
export function loadWorkStateStore(configPath: string | undefined, accountsPath: string) {
  if (!configPath) return undefined;
  const config = configSchema.parse(JSON.parse(readFileSync(configPath, "utf8")));
  const path = config.databasePath;
  const target = join(realpathSync(dirname(path)), basename(path));
  const accounts = resolve(accountsPath);
  if (
    target === accounts ||
    (existsSync(dirname(accounts)) && target === join(realpathSync(dirname(accounts)), basename(accounts)))
  ) {
    throw new Error("separate_work_state_database_required");
  }
  const file = lstatSync(path, { throwIfNoEntry: false });
  if (file) {
    if (!file.isFile() || file.nlink !== 1 || (existsSync(accounts) && realpathSync(accounts) === target)) {
      throw new Error("separate_work_state_database_required");
    }
  }
  const ids = new Set(config.repositories.map((repo) => repo.id));
  const names = new Set(config.repositories.map((repo) => repo.fullName.toLowerCase()));
  if (
    ids.size !== config.repositories.length ||
    names.size !== ids.size ||
    new Set(config.grants.map((g) => g.actorId)).size !== config.grants.length ||
    config.grants.some((g) => g.repositoryIds.some((id) => !ids.has(id)))
  ) {
    throw new Error("invalid_work_state_registry");
  }
  const store = createWorkStateStore(path);
  try {
    store.configureAccess(config.repositories, config.grants);
    return store;
  } catch (error) {
    store.close();
    throw error;
  }
}
