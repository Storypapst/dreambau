import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { z } from "zod";
import { openImportStore } from "./import-cli.js";
import { reference, type IssueNode, type TicketBrief } from "./ticket.js";
import type { WorkStateStore } from "./store.js";

export function extractIssueBrief(body: string) {
  const tests: TicketBrief["tests"] = [];
  const evidence = new Set<string>();
  let fence = "";
  for (const line of body.split(/\r?\n/)) {
    const marker = line.trimStart().match(/^(?:```+|~~~+)/)?.[0];
    if (marker && !fence) {
      fence = marker;
      continue;
    }
    if (fence) {
      if (line.trim().startsWith(fence)) fence = "";
      continue;
    }
    const task = line.match(/^\s*[-*+]\s+\[([ xX])\]\s+(.+)/);
    if (task) {
      const title = task[2].trim().replace(/\t/g, " ");
      const phase = /\bpre[- ]?dev\b/i.test(title)
        ? "pre-dev"
        : /\bstaging\b/i.test(title)
          ? "staging"
          : /\bdev\b/i.test(title)
            ? "dev"
            : "acceptance";
      tests.push({ title, phase, result: task[1] === " " ? "pending" : "passed" });
    }
    for (const attachment of line.matchAll(
      /https:\/\/github\.com\/user-attachments\/assets\/[a-fA-F0-9-]{36}(?![a-zA-Z0-9?])/g,
    )) {
      evidence.add(attachment[0]);
    }
    for (const match of line.matchAll(/(!?)\[([^\]]*)\]\((https:\/\/[^\s)]+)\)/g)) {
      const [, image, label, url] = match;
      if (
        (image ||
          /evidence|beleg|screenshot|nachweis/i.test(label) ||
          /\.(png|jpe?g|webp|gif)$/i.test(url)) &&
        reference.safeParse(url).success
      )
        evidence.add(url);
    }
  }
  return { tests, evidence: [...evidence] };
}
const issue = z.object({
  number: z.number().int().positive(),
  repository_url: z.string(),
  title: z.string(),
  body: z.string().nullable(),
  state: z.enum(["open", "closed"]),
  pull_request: z.never().optional(),
  type: z.object({ name: z.string() }).nullish(),
  sub_issues_summary: z.object({ total: z.number().int().min(0) }),
});
export async function importIssues(
  store: WorkStateStore,
  token: string,
  repoId: string,
  root: number,
  transport: typeof fetch = fetch,
) {
  const repo = store.importTargets().find((t) => t.repository.id === repoId)?.repository;
  if (
    !repo ||
    !/^OpenResilienceInitiative\/[A-Za-z0-9_-][A-Za-z0-9_.-]*$/.test(repo.fullName) ||
    !Number.isSafeInteger(root) ||
    root <= 0
  )
    throw Error("invalid_target");
  const fullName = repo.fullName;
  const base = "https://api.github.com/repos/" + fullName;
  async function get(path: string) {
    const res = await transport(base + path, {
      redirect: "error",
      signal: AbortSignal.timeout(15000),
      headers: {
        Authorization: "Bearer " + token,
        Accept: "application/vnd.github+json",
        "X-GitHub-Api-Version": "2026-03-10",
      },
    });
    if (!res.ok) throw Error("github_read_failed");
    return res.json();
  }
  async function verify() {
    const identity = await get("");
    if (String(identity.id) !== repoId || identity.full_name !== fullName)
      throw Error("repository_identity_changed");
  }
  await verify();
  const nodes: IssueNode[] = [];
  const visited = new Set<number>();
  async function visit(row: z.infer<typeof issue>, parent: number | null, depth: number) {
    if (row.repository_url !== base || visited.has(row.number) || depth > 8 || visited.size >= 500)
      throw Error("invalid_issue_tree");
    visited.add(row.number);
    const total = row.sub_issues_summary.total;
    if (total > 500 - visited.size) throw Error("issue_limit");
    nodes.push({
      number: row.number,
      title: row.title,
      closed: row.state === "closed",
      epic: total > 0 || row.type?.name.toLowerCase() === "epic",
      parent,
      brief: extractIssueBrief(row.body ?? ""),
    });
    let received = 0;
    for (let page = 1; received < total; page++) {
      const rows = z
        .array(issue)
        .min(1)
        .max(100)
        .parse(await get(`/issues/${row.number}/sub_issues?per_page=100&page=${page}`));
      received += rows.length;
      if (received > total) throw Error("issue_tree_changed");
      for (const child of rows) await visit(child, row.number, depth + 1);
    }
  }
  const first = issue.parse(await get("/issues/" + root));
  if (first.number !== root) throw Error("wrong_root");
  await visit(first, null, 0);
  await verify();
  return store.importIssueTree(repoId, repo.fullName, nodes);
}
if (process.argv[1] && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])) {
  const main = async () => {
    const { store, token } = openImportStore();
    try {
      console.log(JSON.stringify(await importIssues(store, token, process.argv[2], Number(process.argv[3]))));
    } finally {
      store.close();
    }
  };
  main().catch(() => {
    console.error(
      "Issue import failed. Check the registry, Issues read permission, single-repository tree and size limits.",
    );
    process.exitCode = 1;
  });
}
