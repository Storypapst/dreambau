// @vitest-environment jsdom
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { WorkStateDashboard } from "../src/client/components/work-state-dashboard.js";
let container: HTMLDivElement, root: Root;
const row = {
  pr: {
    id: "7",
    number: 7,
    url: "https://github.com/org/repo/pull/7",
    title: "Failing build",
    author: "author",
    base: "dev",
    head: "feature",
    headSha: "head",
    baseSha: "base",
    repositoryId: "A",
    lifecycle: "open",
    draft: false,
    mergedAt: null,
  },
  repository: { id: "A", fullName: "org/repo" },
  reasons: [
    {
      code: "checks_failed",
      category: "action",
      url: "https://github.com/org/repo/actions/runs/7",
      observedAt: new Date().toISOString(),
    },
  ],
  assignments: [],
  observedAt: new Date().toISOString(),
  deployment: "not_recorded",
  acceptance: "not_recorded",
};
const payload = {
  items: [row],
  nextCursor: null,
  total: 1,
  counts: { action: 1, waiting: 0, merged: 0, data: 0 },
  repositories: [
    {
      id: "A",
      fullName: "org/repo",
      coverage: "complete",
      lastSuccessAt: new Date().toISOString(),
      errorCode: null,
    },
  ],
  options: { people: [], priorities: [], reasons: ["checks_failed"] },
  mode: "normal",
  generatedAt: new Date().toISOString(),
};
beforeEach(() => {
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = true;
  window.history.replaceState(null, "", "/testmails/?view=work-state");
  container = document.createElement("div");
  document.body.append(container);
  root = createRoot(container);
});
afterEach(async () => {
  await act(async () => root.unmount());
  container.remove();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
async function mount(locale: "de" | "en" = "en") {
  await act(async () => {
    root.render(<WorkStateDashboard locale={locale} onBack={() => undefined} />);
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
}
it("shows loading before an empty stored result", async () => {
  let done!: (value: Response) => void;
  vi.stubGlobal(
    "fetch",
    () =>
      new Promise<Response>((resolve) => {
        done = resolve;
      }),
  );
  await mount();
  expect(container.textContent).toContain("Loading");
  await act(async () =>
    done(
      new Response(JSON.stringify({ ...payload, items: [], total: 0 }), {
        status: 200,
      }),
    ),
  );
  expect(container.textContent).toContain("No matching pull requests");
});
it("shows a source link, unknown assignments and real details", async () => {
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL) =>
      new Response(
        JSON.stringify(
          String(input).includes("/pulls/7")
            ? {
                ...row,
                pr: { ...row.pr, facets: {} },
                workItems: [
                  {
                    id: "work",
                    goal: "Ship change",
                    owner: null,
                    priority: null,
                    links: [],
                    checkpoint: {
                      nextAction: "Inspect failing job",
                      lastVerifiedAction: "Observed failure",
                      blockers: [],
                      evidenceLinks: ["https://example.test/evidence"],
                    },
                  },
                ],
                history: [],
              }
            : payload,
        ),
        { status: 200 },
      ),
  );
  await mount();
  expect(container.querySelector('a[href="https://github.com/org/repo/actions/runs/7"]')).not.toBeNull();
  expect(container.textContent).toContain("Unknown");
  const button = [...container.querySelectorAll("button")].find((button) =>
    button.textContent?.includes("Details"),
  )!;
  await act(async () => button.click());
  expect(document.body.textContent).toContain("Inspect failing job");
  expect(document.body.textContent).toContain("Not recorded");
});
it("renders error and retries instead of showing an empty success", async () => {
  let calls = 0;
  vi.stubGlobal("fetch", async () =>
    ++calls === 1
      ? new Response(JSON.stringify({ error: "scope_denied" }), { status: 403 })
      : new Response(JSON.stringify(payload), { status: 200 }),
  );
  await mount("de");
  expect(container.textContent).toContain("Zugriff");
  expect(container.textContent).not.toContain("Failing build");
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.includes("Erneut"))!
      .click(),
  );
  expect(container.textContent).toContain("Failing build");
});
it("shows partial source coverage and changes the actual requested view", async () => {
  const paths: string[] = [];
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    paths.push(String(input));
    return new Response(
      JSON.stringify({
        ...payload,
        repositories: [
          {
            ...payload.repositories[0],
            coverage: "partial",
            errorCode: "http_403",
          },
        ],
      }),
      { status: 200 },
    );
  });
  await mount();
  expect(container.textContent).toContain("Partial");
  const tab = container.querySelector('[role="tab"][data-state="inactive"]')!;
  await act(async () => tab.dispatchEvent(new MouseEvent("mousedown", { bubbles: true, button: 0 })));
  expect(paths.some((path) => path.includes("view=waiting"))).toBe(true);
});
it("labels old-revision details as unconfirmed and retains safe source links", async () => {
  const facet = {
    coverage: "complete",
    errorCode: null,
    observedAt: new Date().toISOString(),
    sourceRevision: "old:base:feature:dev",
    value: [
      {
        name: "prior build",
        url: "https://github.com/org/repo/actions/runs/old",
      },
      { name: "unsafe", url: "javascript:alert(1)" },
    ],
  };
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL) =>
      new Response(
        JSON.stringify(
          String(input).includes("/pulls/7")
            ? {
                ...row,
                pr: { ...row.pr, facets: { checks: facet } },
                workItems: [],
                history: [],
              }
            : payload,
        ),
        { status: 200 },
      ),
  );
  await mount();
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.includes("Details"))!
      .click(),
  );
  expect(document.body.textContent).toContain("Not current");
  expect(document.querySelector('a[href="https://github.com/org/repo/actions/runs/old"]')).not.toBeNull();
  expect(document.querySelector('a[href^="javascript:"]')).toBeNull();
});

it("renders the PR observation age instead of a newer repository scan", async () => {
  const old = new Date(Date.now() - 31 * 24 * 60 * 60000).toISOString();
  window.history.replaceState(null, "", "/testmails/?view=work-state&wsView=merged");
  vi.stubGlobal(
    "fetch",
    async () =>
      new Response(
        JSON.stringify({
          ...payload,
          items: [
            {
              ...row,
              observedAt: old,
              reasons: [],
              pr: { ...row.pr, lifecycle: "merged", mergedAt: old },
            },
          ],
        }),
        { status: 200 },
      ),
  );
  await mount();
  expect(
    [...container.querySelectorAll("p")].find((p) => p.textContent?.startsWith("Source observed:"))
      ?.textContent,
  ).toContain("744 hours");
});

async function openDetails() {
  await act(async () =>
    [...container.querySelectorAll("button")]
      .find((button) => button.textContent?.includes("Details"))!
      .click(),
  );
}
function pollCallback(spy: ReturnType<typeof vi.spyOn>) {
  return spy.mock.calls.find((args) => args[1] === 60000)![0] as () => void;
}
it("revalidates an open detail sheet after the list observes a newer head", async () => {
  const interval = vi.spyOn(window, "setInterval");
  let head = "head";
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL) =>
      new Response(
        JSON.stringify(
          String(input).includes("/pulls/7")
            ? {
                ...row,
                pr: { ...row.pr, headSha: head, facets: {} },
                workItems: [
                  {
                    id: "work",
                    goal: "Change",
                    links: [],
                    checkpoint: {
                      nextAction: `Inspect ${head}`,
                      blockers: [],
                      evidenceLinks: [],
                    },
                  },
                ],
              }
            : {
                ...payload,
                items: [{ ...row, pr: { ...row.pr, headSha: head } }],
              },
        ),
        { status: 200 },
      ),
  );
  await mount();
  await openDetails();
  expect(document.body.textContent).toContain("Inspect head");
  head = "new-head";
  await act(async () => pollCallback(interval)());
  expect(document.body.textContent).toContain("Inspect new-head");
  expect(document.body.textContent).not.toContain("Inspect head");
});

it.each(["scope_denied", "session_required", "grant_removed", "network_error"])(
  "clears open and pending details after %s is learned by a list reload",
  async (failure) => {
    const interval = vi.spyOn(window, "setInterval");
    let revoked = false,
      detailCalls = 0;
    let pending!: (value: Response) => void;
    const detail = {
      ...row,
      pr: { ...row.pr, facets: {} },
      workItems: [
        {
          id: "work",
          goal: "Change",
          links: [],
          checkpoint: {
            nextAction: "Protected note",
            blockers: [],
            evidenceLinks: [],
          },
        },
      ],
    };
    vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
      if (String(input).includes("/pulls/7")) {
        if (++detailCalls > 1)
          return new Promise<Response>((resolve) => {
            pending = resolve;
          });
        return new Response(JSON.stringify(detail), { status: 200 });
      }
      if (!revoked) return new Response(JSON.stringify(payload), { status: 200 });
      if (failure === "network_error") throw new Error("network_error");
      return failure === "grant_removed"
        ? new Response(JSON.stringify({ ...payload, items: [], repositories: [] }), { status: 200 })
        : new Response(JSON.stringify({ error: failure }), {
            status: failure === "scope_denied" ? 403 : 401,
          });
    });
    await mount();
    await openDetails();
    expect(document.body.textContent).toContain("Protected note");
    await act(async () => pollCallback(interval)());
    revoked = true;
    await act(async () => pollCallback(interval)());
    expect(document.querySelector('[role="dialog"]')).toBeNull();
    if (pending) await act(async () => pending(new Response(JSON.stringify(detail), { status: 200 })));
    expect(document.body.textContent).not.toContain("Protected note");
    expect(document.querySelector('[role="dialog"]')).toBeNull();
  },
);

it.each([false, true])(
  "copies the authorized resume packet and exposes clipboard failure=%s",
  async (fail) => {
    let copied = "";
    vi.stubGlobal("navigator", {
      clipboard: {
        writeText: async (value: string) => {
          if (fail) throw Error("denied");
          copied = value;
        },
      },
    });
    vi.stubGlobal(
      "fetch",
      async (input: RequestInfo | URL) =>
        new Response(
          JSON.stringify(
            String(input).includes("/items/work/context")
              ? {
                  id: "work",
                  version: 2,
                  goal: "Continue",
                  nextAction: "Inspect current PR",
                  localVerificationRequired: true,
                }
              : String(input).includes("/pulls/7")
                ? {
                    ...row,
                    pr: { ...row.pr, facets: {} },
                    workItems: [
                      {
                        id: "work",
                        goal: "Continue",
                        links: [],
                        checkpoint: null,
                      },
                    ],
                  }
                : payload,
          ),
          { status: 200 },
        ),
    );
    await mount();
    await openDetails();
    const copy = [...document.querySelectorAll("button")].find((b) =>
      b.textContent?.includes("Copy continuation"),
    );
    expect(copy).toBeDefined();
    await act(async () => copy!.click());
    if (fail) {
      expect(document.body.textContent).toContain("Could not copy");
      expect(copied).toBe("");
    } else {
      expect(JSON.parse(copied).nextAction).toBe("Inspect current PR");
      expect(document.body.textContent).toContain("Continuation copied");
    }
  },
);

it.each(["close", "revoked"])("does not copy a delayed packet after details are %s", async (invalidation) => {
  let copied = "",
    done!: (response: Response) => void,
    revoked = false;
  const interval = vi.spyOn(window, "setInterval");
  vi.stubGlobal("navigator", {
    clipboard: {
      writeText: async (text: string) => {
        copied = text;
      },
    },
  });
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) =>
    String(input).includes("/items/work/context")
      ? new Promise<Response>((resolve) => {
          done = resolve;
        })
      : new Response(
          JSON.stringify(
            String(input).includes("/pulls/7")
              ? {
                  ...row,
                  pr: { ...row.pr, facets: {} },
                  workItems: [
                    {
                      id: "work",
                      goal: "Protected work",
                      links: [],
                      checkpoint: null,
                    },
                  ],
                }
              : revoked
                ? { ...payload, items: [], repositories: [] }
                : payload,
          ),
          { status: 200 },
        ),
  );
  await mount();
  await openDetails();
  await act(async () =>
    [...document.querySelectorAll("button")]
      .find((b) => b.textContent?.includes("Copy continuation"))!
      .click(),
  );
  if (invalidation === "close")
    await act(async () =>
      [...document.querySelectorAll("button")].find((b) => b.textContent === "Close")!.click(),
    );
  else {
    revoked = true;
    await act(async () => pollCallback(interval)());
  }
  await act(async () =>
    done(new Response(JSON.stringify({ id: "work", nextAction: "Protected late note" }), { status: 200 })),
  );
  expect(copied).toBe("");
  expect(document.body.textContent).not.toContain("Continuation copied");
});
it("clears protected details when copying learns a direct scope denial", async () => {
  vi.stubGlobal(
    "fetch",
    async (input: RequestInfo | URL) =>
      new Response(
        JSON.stringify(
          String(input).includes("/items/work/context")
            ? { error: "scope_denied" }
            : String(input).includes("/pulls/7")
              ? {
                  ...row,
                  pr: { ...row.pr, facets: {} },
                  workItems: [
                    {
                      id: "work",
                      goal: "Protected work",
                      links: [],
                      checkpoint: null,
                    },
                  ],
                }
              : payload,
        ),
        { status: String(input).includes("/items/work/context") ? 403 : 200 },
      ),
  );
  await mount();
  await openDetails();
  await act(async () =>
    [...document.querySelectorAll("button")]
      .find((b) => b.textContent?.includes("Copy continuation"))!
      .click(),
  );
  expect(document.querySelector('[role="dialog"]')).toBeNull();
  expect(document.body.textContent).not.toContain("Protected work");
});

it.each([
  ["ready", "Bereit laut Beleg", "de"],
  ["stale", "Evidence stale", "en"],
  ["revision_mismatch", "Andere Revision", "de"],
  ["not_recorded", "Not recorded", "en"],
] as const)("shows %s deployment evidence for a merged PR", async (deployment, label, locale) => {
  window.history.replaceState(null, "", "/testmails/?view=work-state&wsView=merged#coordination");
  vi.stubGlobal("fetch", async () =>
    Response.json({
      ...payload,
      counts: { ...payload.counts, merged: 1, action: 0 },
      items: [{ ...row, pr: { ...row.pr, lifecycle: "merged" }, deployment, reasons: [] }],
    }),
  );
  await mount(locale);
  expect(container.textContent).toContain("Deployment: " + label);
});

it("can clear a denied repository filter from a shared URL", async () => {
  window.history.replaceState(null, "", "/testmails/?view=work-state&wsRepo=denied#coordination");
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) =>
    String(input).includes("repositoryId=denied")
      ? Response.json({ error: "scope_denied" }, { status: 403 })
      : Response.json(payload),
  );
  await mount();
  expect(container.textContent).toContain("Access not granted");
  const button = Array.from(container.querySelectorAll("button")).find(
    (el) => el.textContent === "Reset filters",
  );
  await act(async () => button!.click());
  expect(window.location.search).not.toContain("wsRepo");
  expect(container.textContent).toContain("Failing build");
});

it("does not restore a pending list after the detail view loses its grant", async () => {
  let completeList!: (response: Response) => void;
  let denyDetail!: (response: Response) => void;
  let first = true;
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) => {
    if (String(input).includes("/pulls/7"))
      return new Promise<Response>((resolve) => {
        denyDetail = resolve;
      });
    if (first) {
      first = false;
      return Response.json(payload);
    }
    return new Promise<Response>((resolve) => {
      completeList = resolve;
    });
  });
  const interval = vi.spyOn(window, "setInterval");
  await mount();
  await openDetails();
  await act(async () => pollCallback(interval)());
  await act(async () => denyDetail(Response.json({ error: "scope_denied" }, { status: 403 })));
  await act(async () => completeList(Response.json(payload)));
  expect(container.textContent).toContain("Access not granted");
  expect(container.textContent).not.toContain("Failing build");
});

it("does not mark a future observation as current evidence", async () => {
  const facet = {
    coverage: "complete",
    sourceRevision: [row.pr.headSha, row.pr.baseSha, row.pr.head, row.pr.base].join(":"),
    observedAt: new Date(Date.now() + 120000).toISOString(),
    value: [],
  };
  const detail = { ...row, workItems: [], pr: { ...row.pr, facets: { checks: facet } } };
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) =>
    Response.json(String(input).includes("/pulls/7") ? detail : payload),
  );
  await mount();
  await openDetails();
  expect(document.body.textContent).toContain("Checks: Not current");
});

it("copies only the most recently requested ticket even if the earlier response arrives last", async () => {
  const { WorkStateResume } = await import("../src/client/components/work-state-resume.js");
  let finish!: (response: Response) => void;
  const writeText = vi.fn(async () => {});
  vi.stubGlobal("navigator", { clipboard: { writeText } });
  vi.stubGlobal("fetch", async (input: RequestInfo | URL) =>
    String(input).includes("/items/A/")
      ? new Promise<Response>((resolve) => {
          finish = resolve;
        })
      : Response.json({ id: "B" }),
  );
  await act(async () =>
    root.render(
      <>
        {["A", "B"].map((id) => (
          <WorkStateResume key={id} id={id} locale="en" onPermissionDenied={() => {}} />
        ))}
      </>,
    ),
  );
  const buttons = container.querySelectorAll("button");
  await act(async () => buttons[0].click());
  await act(async () => buttons[1].click());
  await act(async () => finish(Response.json({ id: "A" })));
  expect(writeText).toHaveBeenCalledTimes(1);
  expect(writeText).toHaveBeenCalledWith(JSON.stringify({ id: "B" }));
  expect(buttons[0].disabled).toBe(false);
});
