import { afterEach, expect, it } from "vitest";
import { workStateFixture } from "./helpers/work-state-fixture.js";
import { createContextService } from "../src/server/work-state/context.js";
import { readHandover } from "../src/server/work-state/read-handover.js";
import { extractIssueBrief, importIssues } from "../src/server/work-state/import-issues.js";
import { handover } from "../src/server/work-state/handover.js";
import { ticketSchema } from "../src/server/work-state/ticket.js";
const cleanup: Array<() => void> = [];
afterEach(() => cleanup.splice(0).forEach((f) => f()));
function setup() {
  const f = workStateFixture();
  cleanup.push(f.close);
  const repo = {
    id: "123",
    fullName: "OpenResilienceInitiative/sample",
    project: f.scope.project,
    integrationBranch: "dev",
  };
  f.store.configureRepository(repo);
  f.store.setRepositoryGrant({ ...f.scope, repositoryId: repo.id, allowed: true });
  const base = "https://api.github.com/repos/" + repo.fullName;
  const make = (number: number, children = 0) => ({
    repository_url: base,
    number,
    title: "Ticket " + number,
    state: "open",
    body: "- [ ] Dev login\n- [x] Pre-Dev routing\n![Image](https://proof.test/screen.png)",
    sub_issues_summary: { total: children },
  });
  const remote: Record<string, unknown> = {
    "": { id: 123, full_name: repo.fullName },
    "/issues/10": make(10, 2),
    "/issues/10/sub_issues?per_page=100&page=1": [make(11), make(12, 1)],
    "/issues/12/sub_issues?per_page=100&page=1": [make(13)],
  };
  const run = () =>
    importIssues(f.store, "fake", repo.id, 10, async (url, init) => {
      expect(init?.redirect).toBe("error");
      expect(String(url).startsWith(base)).toBe(true);
      return Response.json(remote[String(url).slice(base.length)]);
    });
  return { ...f, run, remote, make };
}
it("imports a real hierarchy once, keeps edits and rejects cycles and stale writes", async () => {
  const { run, store, scope } = setup();
  expect((await run()).created).toEqual([10, 11, 12, 13]);
  const rows = store.listWorkItems(scope);
  const by = (n: number) => rows.find((x) => x.goal === "Ticket " + n)!;
  expect(by(13).parentId).toBe(by(12).id);
  expect(by(10).epic).toBe(true);
  const update = { expectedVersion: 1, epic: false, brief: { notes: "Hand over" } };
  store.updateTicket(scope, by(11).id, update);
  expect(() => store.updateTicket(scope, by(11).id, update)).toThrow("version_conflict");
  expect(() => store.updateTicket(scope, by(10).id, { ...update, parentId: by(13).id })).toThrow(
    "invalid_parent",
  );
  expect((await run()).created).toEqual([]);
  expect(store.getWorkItem(scope, by(11).id).brief.notes).toBe("Hand over");
});
it("fails atomically on a child from another repository", async () => {
  const { run, store, scope, remote, make } = setup();
  remote["/issues/12/sub_issues?per_page=100&page=1"] = [
    { ...make(13), repository_url: "https://api.github.com/repos/unrelated/private" },
  ];
  await expect(run()).rejects.toThrow("invalid_issue_tree");
  expect(store.listWorkItems(scope)).toEqual([]);
});
it("never includes a hidden parent, even through the handover API", () => {
  const { store, scope } = setup();
  const parent = store.createWorkItem(scope, {
    goal: "Private name",
    links: [{ repositoryId: "123", kind: "repository" }],
  });
  const child = store.createWorkItem(scope, {
    goal: "Visible",
    links: [{ repositoryId: "A", kind: "repository" }],
  });
  const edit = { parentId: parent.id, expectedVersion: 1, epic: false, brief: {} };
  store.updateTicket(scope, child.id, edit);
  expect(handover(store, scope, child.id).markdown).toContain("Private name");
  store.setRepositoryGrant({ ...scope, repositoryId: "123", allowed: false });
  expect(store.getWorkItem(scope, child.id).parentId).toBeNull();
  expect(handover(store, scope, child.id).markdown).not.toContain("Private name");
  expect(() => store.updateTicket(scope, child.id, { ...edit, expectedVersion: 2 })).toThrow("scope_denied");
  expect(() => handover(store, scope, parent.id)).toThrow("scope_denied");
});
it("retains complete notes, tests and sessions across chunks and refuses mixed revisions", async () => {
  const { store, scope } = setup();
  const item = store.createWorkItem(scope, {
    goal: "Deploy",
    links: [{ repositoryId: "A", kind: "repository" }],
  });
  const brief = {
    ...extractIssueBrief("- [x] Pre-Dev login\n![Screenshot](https://e.test/proof.png)"),
    notes: "€".repeat(7800),
    skill: "Understand Kit/oriso-quality-gate",
    instruction: "Review tests",
    sessions: [{ name: "Claude", url: "https://example.test/chat/1" }],
    evidence: ["m1:/work/test.png", "/workspace/Check.png"],
  };
  store.updateTicket(scope, item.id, { brief, expectedVersion: 1, epic: false });
  const service = createContextService(store);
  const page = service.handoverPage(scope, item.id);
  expect(page.nextCursor).toBe(1);
  const md = await readHandover(async (q) =>
    service.handoverPage(scope, item.id, Object.fromEntries(new URLSearchParams(q))),
  );
  for (const s of [
    brief.notes,
    "Review tests",
    "oriso-quality-gate/SKILL.md",
    "[x] pre-dev",
    "Claude",
    "m1:/work/test.png",
  ])
    expect(md).toContain(s);
  store.updateWorkItem(scope, item.id, { state: "done", expectedVersion: 2 });
  expect(() => service.handoverPage(scope, item.id, { revision: page.revision, cursor: 1 })).toThrow(
    "version_conflict",
  );
});
it("excludes fenced examples and unsafe evidence and session links", () => {
  const brief = extractIssueBrief(
    "~~~md\n- [ ] example\n~~~\n- [x] Dev login\n![OK](https://proof.test/screen.png)\n![skip](https://proof.test/foo?token=abcd)",
  );
  expect(brief.tests).toEqual([{ phase: "dev", result: "passed", title: "Dev login" }]);
  expect(brief.evidence).toEqual(["https://proof.test/screen.png"]);
  for (const url of ["https://secret@a.test", "javascript:alert(1)", "https://example.test/a?token=x"])
    expect(ticketSchema.safeParse({ sessions: [{ name: "Agent", url }] }).success).toBe(false);
});

it("creates a dated Matt Pocock handoff with permitted children and filtered credentials", () => {
  const { store, scope } = setup();
  const root = store.createWorkItem(scope, {
    goal: "Root",
    links: [{ repositoryId: "A", kind: "repository" }],
  });
  const child = store.createWorkItem(scope, {
    goal: "Restricted child",
    links: [{ repositoryId: "123", kind: "repository" }],
  });
  store.updateTicket(scope, child.id, { expectedVersion: 1, parentId: root.id, brief: {}, epic: false });
  const current = store.updateTicket(scope, root.id, {
    expectedVersion: 1,
    epic: true,
    brief: {
      skill: "Matt Pocock/handoff",
      notes: "token=private-value\nexample@example.org\nhttps://example.test/a?x=3&sig=private-value",
    },
  });
  const md = handover(store, scope, root.id).markdown;
  expect(md).toContain(current.updatedAt);
  expect(md).toContain("mattpocock/skills/blob/");
  expect(md).toContain("Restricted child");
  expect(md).not.toContain("private-value");
  expect(md).not.toContain("example@example.org");
  store.setRepositoryGrant({ ...scope, repositoryId: "123", allowed: false });
  expect(handover(store, scope, root.id).markdown).not.toContain("Restricted child");
});
