import { afterEach, expect, it } from "vitest";
import { mkdtempSync, rmSync, writeFileSync, symlinkSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { randomUUID } from "node:crypto";
import { loadWorkStateStore } from "../src/server/work-state/runtime.js";

const paths: string[] = [];
afterEach(() => {
  for (const dir of paths.splice(0)) rmSync(dir, { recursive: true, force: true });
});

function setup() {
  const dir = mkdtempSync(join(tmpdir(), "work-state-local-"));
  paths.push(dir);
  const path = join(dir, "config.json");
  const accounts = join(dir, "accounts.sqlite");
  const actorId = randomUUID();
  const scope = { project: "oriso" as const, actorId };
  const config = {
    databasePath: join(dir, "tickets.sqlite"),
    repositories: [
      { id: "1", fullName: "OpenResilienceInitiative/fixture", project: "oriso", integrationBranch: "dev" },
    ],
    grants: [{ actorId, repositoryIds: ["1"], internal: true }],
  };
  return {
    scope,
    accounts,
    config,
    open: () => {
      writeFileSync(path, JSON.stringify(config));
      return loadWorkStateStore(path, accounts)!;
    },
  };
}

it("persists local items and reconciles grants on restart", () => {
  const { scope, config, open } = setup();
  const first = open();
  first.createWorkItem(scope, { goal: "Internal", links: [] });
  first.createWorkItem(scope, { goal: "PR", links: [{ kind: "pull", number: 2, repositoryId: "1" }] });
  first.close();
  config.grants = [{ actorId: "machine:reader", repositoryIds: ["1"], internal: false }];
  const reopened = open();
  try {
    expect(reopened.listWorkItems(scope)).toEqual([]);
    expect(reopened.listWorkItems({ ...scope, actorId: "reader" })).toEqual([]);
    expect(reopened.listWorkItems({ ...scope, actorId: "machine:reader" }).map((i) => i.goal)).toEqual([
      "PR",
    ]);
  } finally {
    reopened.close();
  }
});

it("requires a separate database and explicit ORISO mappings", () => {
  const { config, accounts, open } = setup();
  expect(loadWorkStateStore(undefined, accounts)).toBeUndefined();
  config.databasePath = accounts;
  expect(open).toThrow(/separate_work_state_database/);
  writeFileSync(accounts, "");
  config.databasePath += ".alias";
  symlinkSync(accounts, config.databasePath);
  expect(open).toThrow(/separate_work_state_database/);
  config.repositories[0].fullName = "Other/project";
  expect(open).toThrow(/OpenResilienceInitiative/);
});
