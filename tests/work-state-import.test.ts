import { afterEach, expect, it, vi } from "vitest";
import { importPulls } from "../src/server/work-state/import-cli.js";
import { createWorkStateStore } from "../src/server/work-state/store.js";

const repository = {
  id: "1",
  fullName: "OpenResilienceInitiative/fixture",
  project: "oriso" as const,
  integrationBranch: "dev",
};
const scope = { actorId: "reader", project: "oriso" as const };
let store: ReturnType<typeof createWorkStateStore>;
afterEach(() => store.close());

function setup() {
  store = createWorkStateStore(":memory:");
  store.configureAccess(
    [repository, { ...repository, id: "2", fullName: repository.fullName + "-off", active: false }],
    [{ actorId: scope.actorId, repositoryIds: ["1"], internal: false }],
  );
  const remote = { id: 1, full_name: repository.fullName };
  const requests: string[] = [];
  const state = { remote, merged: false, limited: false, pullRepoId: 1 };
  const transport: typeof fetch = async (input, init) => {
    const url = new URL(String(input));
    const path = url.pathname;
    requests.push([init?.method, url.origin, path].join(" "));
    if (state.limited) return new Response("sensitive details", { status: 429 });
    if (path === "/repos/" + remote.full_name) return Response.json(remote);
    if (path.endsWith("/pulls") && url.searchParams.get("state") === "open")
      return Response.json(state.merged ? [] : [{ number: 12, updated_at: new Date().toISOString() }]);
    if (path.endsWith("/pulls/12"))
      return Response.json({
        id: 111,
        number: 12,
        title: "PR",
        user: { login: "person" },
        state: state.merged ? "closed" : "open",
        draft: false,
        merged_at: state.merged ? new Date().toISOString() : null,
        mergeable: true,
        head: { sha: "abc", ref: "feature" },
        base: { sha: "def", ref: "dev", repo: { ...remote, id: state.pullRepoId } },
      });
    if (path.endsWith("/check-runs")) return Response.json({ check_runs: [] });
    if (path.endsWith("/statuses")) return Response.json([]);
    if (path === "/graphql" && /^query WorkStateReviews\(/.test(JSON.parse(String(init?.body)).query)) {
      return Response.json({
        data: {
          repository: {
            pullRequest: {
              headRefOid: "abc",
              baseRefOid: "def",
              headRefName: "feature",
              baseRefName: "dev",
              reviewDecision: "APPROVED",
              reviewThreads: { nodes: [], pageInfo: { hasNextPage: false, endCursor: null } },
            },
          },
        },
      });
    }
    throw new Error("unexpected_request");
  };
  return { run: () => importPulls(store, "fixture-only", transport), state, requests, transport };
}

it("imports into authorized views, confirms closure and never changes rights or writes to GitHub", async () => {
  const { run, state, requests } = setup();
  expect(await run()).toMatchObject([{ repositoryId: "1", imported: 1, complete: true, partial: 0 }]);
  expect(store.getPullRequest(scope, "1", 12)).toMatchObject({
    lifecycle: "open",
    facets: { reviewDecision: { value: "APPROVED" } },
  });
  expect(store.listRepositories({ ...scope, actorId: "other" })).toEqual([]);
  state.merged = true;
  await run();
  expect(store.getPullRequest(scope, "1", 12).lifecycle).toBe("merged");
  expect(
    requests.every(
      (r) =>
        r.startsWith("GET https://api.github.com /repos/" + repository.fullName) ||
        r === "POST https://api.github.com /graphql",
    ),
  ).toBe(true);
  state.limited = true;
  expect(await run()).toMatchObject([{ imported: 0, complete: false, errorCode: "rate_limited" }]);
  expect(store.listRepositories(scope)[0]).toMatchObject({ coverage: "partial", errorCode: "rate_limited" });
  expect(store.getPullRequest(scope, "1", 12).lifecycle).toBe("merged");
});

it("rejects a repository name recycled with a new GitHub ID and inconsistent PR data", async () => {
  const { run, state, requests } = setup();
  state.remote.id = 42;
  expect(await run()).toMatchObject([
    { imported: 0, complete: false, errorCode: "repository_identity_changed" },
  ]);
  expect(requests).toHaveLength(1);
  state.remote.id = 1;
  state.pullRepoId = 42;
  expect(await run()).toMatchObject([{ imported: 0, complete: false, errorCode: "pull_identity_changed" }]);
  expect(store.listPullRequests(scope, {}).items).toEqual([]);
});

it("resumes a timed slice without re-reading the inventory", async () => {
  const { transport, requests } = setup();
  let time = Date.now();
  const clock = vi.spyOn(Date, "now").mockImplementation(() => time);
  try {
    const reports = await importPulls(store, "fixture-only", async (input, init) => {
      const result = await transport(input, init);
      if (new URL(String(input)).pathname.endsWith("/pulls")) time += 310_000;
      return result;
    });
    expect(reports[0]).toMatchObject({ complete: true, imported: 1 });
    expect(requests.filter((path) => path.endsWith("/pulls"))).toHaveLength(1);
    expect(requests.filter((path) => path.endsWith("/fixture"))).toHaveLength(2);
  } finally {
    clock.mockRestore();
  }
});

it("never counts a superseded import as applied", async () => {
  const { run } = setup();
  store.applyRepositorySnapshot({
    repositoryId: "1",
    fullName: repository.fullName,
    collectedAt: new Date(Date.now() + 30000).toISOString(),
    complete: false,
    coveredPages: 0,
    pullRequests: [],
    closedCandidates: [],
    errorCode: "upstream_unavailable",
  });
  expect(await run()).toMatchObject([{ complete: false, imported: 0, errorCode: "superseded" }]);
});

it("retains complete evidence for a long valid branch name", async () => {
  const { transport } = setup();
  const ref = "feature/" + "a".repeat(242);
  const reports = await importPulls(store, "fixture-only", async (input, init) => {
    const response = await transport(input, init);
    const data = await response.json();
    if (data.head) data.head.ref = ref;
    if (data.data) data.data.repository.pullRequest.headRefName = ref;
    return Response.json(data);
  });
  expect(reports[0]).toMatchObject({ imported: 1, complete: true, partial: 0 });
  expect(store.getPullRequest(scope, "1", 12).facets.checks?.sourceRevision).toContain(ref);
});
