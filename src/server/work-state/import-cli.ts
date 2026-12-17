import { lstatSync, readFileSync, realpathSync } from "node:fs";
import { isAbsolute } from "node:path";
import { fileURLToPath } from "node:url";
import { GitHubError, GitHubReader } from "./github.js";
import { createWorkStateStore, type WorkStateStore } from "./store.js";

/** Only run beside the service, using its initialized SQLite database. Never changes grants. */
export async function importPulls(store: WorkStateStore, token: string, transport: typeof fetch = fetch) {
  const results = [];
  for (const { repository, openNumbers } of store.importTargets()) {
    if (!/^OpenResilienceInitiative\/(?!\.{1,2}$)[A-Za-z0-9_.-]+$/.test(repository.fullName)) {
      throw new Error("invalid_import_registry");
    }
    const start = Date.now();
    let deadline = start + 5 * 60_000;
    const reader = new GitHubReader({
      transport,
      repositories: [repository],
      token: async () => token,
      deadline: () => deadline,
      openOnly: true,
      // Re-read formerly open PRs explicitly. Absence from the list does not prove a merge.
      links: () => openNumbers,
    });
    let snapshot;
    try {
      await reader.verifyRepository(repository.id);
      // Resume at the last verified page within this process. No raw PR data is written to checkpoint files.
      for (let slice = 1; ; slice++) {
        try {
          snapshot = await reader.collectRepository(repository, reader.checkpoint);
          break;
        } catch (error) {
          if (
            !(error instanceof GitHubError) ||
            error.code !== "slice_deadline" ||
            !reader.checkpoint ||
            slice >= 6
          )
            throw error;
          deadline = Date.now() + 5 * 60_000;
          await reader.verifyRepository(repository.id);
        }
      }
    } catch (error) {
      snapshot = {
        repositoryId: repository.id,
        fullName: repository.fullName,
        collectedAt: new Date(start).toISOString(),
        complete: false,
        coveredPages: 0,
        closedCandidates: [],
        pullRequests: [],
        errorCode: error instanceof GitHubError ? error.code : "invalid_response",
      };
    }
    const applied = store.applyRepositorySnapshot(snapshot);
    const partial = snapshot.pullRequests.filter((pr) =>
      Object.values(pr.facets).some((f) => f.coverage !== "complete"),
    ).length;
    results.push({
      repositoryId: repository.id,
      complete: applied && snapshot.complete,
      partial,
      errorCode: applied ? (snapshot.errorCode ?? null) : "superseded",
      imported: applied && snapshot.complete ? snapshot.pullRequests.length : 0,
      requests: reader.requests,
    });
    if (snapshot.errorCode === "rate_limited") break;
  }
  return results;
}

export function openImportStore(): { store: WorkStateStore; token: string } {
  const db = process.env.WORK_STATE_DATABASE_PATH,
    path = process.env.WORK_STATE_GITHUB_TOKEN_FILE;
  if (!db || !isAbsolute(db) || !lstatSync(db).isFile() || !path || !isAbsolute(path)) throw new Error();
  const file = lstatSync(path);
  if (
    !file.isFile() ||
    file.mode & 0o077 ||
    file.size > 4096 ||
    (process.getuid && file.uid !== process.getuid())
  )
    throw new Error();
  const token = readFileSync(path, "utf8").trim();
  if (!/^[\x21-\x7e]+$/.test(token)) throw new Error();
  const store = createWorkStateStore(db, { existingOnly: true });
  return { store, token };
}

async function main() {
  const { store, token } = openImportStore();
  try {
    const reports = await importPulls(store, token);
    console.log(JSON.stringify(reports));
    if (!reports.length || reports.some((r) => !r.complete || r.partial)) process.exitCode = 1;
  } finally {
    store.close();
  }
}

if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  main().catch(() => {
    console.error("Work-state import failed. Check initialized database and private GitHub token file.");
    process.exitCode = 1;
  });
}
