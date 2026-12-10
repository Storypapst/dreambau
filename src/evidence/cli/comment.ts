import type { EvidenceFile, EvidenceRun } from "../model.js";
import { berlinTime, testedByLabel, ticketUrl, groupByTicket } from "../run-context.js";

export const commentMarkerPrefix = "dreambau-pr-evidence:v1";

export function commentMarker(runId: string): string {
  return `<!-- ${commentMarkerPrefix} run=${runId} -->`;
}

/** Matches this run's marker only, so two runs on one PR keep separate comments. */
export function hasMarker(body: string, runId: string): boolean {
  return body.includes(commentMarker(runId));
}

const environmentLabels: Record<EvidenceRun["environment"], string> = {
  local: "Local",
  "pre-dev": "Pre-Dev",
  dev: "Dev",
  "production-test": "Production test"
};

const sourceLabels: Record<EvidenceRun["source"], string> = {
  codex: "Codex",
  claude: "Claude",
  kio: "Kio",
  "github-actions": "GitHub Actions",
  obs: "OBS",
  cap: "Cap",
  manual: "Manual"
};

/**
 * Captions are author-supplied text that lands in a GitHub comment, so every
 * markdown control character is neutralised before it gets there.
 */
export function escapeMarkdown(value: string): string {
  return value.replace(/[\\`*_{}[\]()#+\-.!|<>]/g, (character) => `\\${character}`).replace(/\s+/g, " ").trim();
}

function actorLine(file: EvidenceFile): string | null {
  if (!file.primaryActor) return null;
  const actor = file.primaryActor;
  // Not code spans: a backtick in a value would close the span, and the
  // backslash escaping that neutralises markdown does not work inside one.
  return `Test user: ${escapeMarkdown(actor.username)} (${escapeMarkdown(actor.syntheticEmail)}) — ${escapeMarkdown(actor.role)}`;
}

function fileSection(file: EvidenceFile, run: EvidenceRun, reportBaseUrl: string, level = "###"): string[] {
  const heading = escapeMarkdown(file.caption || file.filename);
  const lines = [`${level} ${heading}`, ""];
  const actor = actorLine(file);
  if (actor) lines.push(actor, "");

  if (!file.publicUrl) {
    lines.push(`_${escapeMarkdown(file.filename)} is not publicly reachable._`, "");
    return lines;
  }
  if (file.kind === "screenshot") {
    lines.push(`![${heading}](${file.publicUrl})`, "");
    return lines;
  }
  if (file.kind === "video") {
    lines.push(`[▶ Watch video](${file.viewerUrl ?? file.publicUrl})`, "");
    return lines;
  }
  if (file.kind === "playwright-report") {
    lines.push(`[Playwright report](${reportBaseUrl}/reports/${run.publicId}/${file.id}/index.html)`, "");
    return lines;
  }
  lines.push(`[Download ${escapeMarkdown(file.filename)}](${file.publicUrl})`, "");
  return lines;
}

/** The text is escaped like every other value; the URL is built from a validated ticket. */
function ticketLink(ticket: string): string {
  const url = ticketUrl(ticket);
  return url ? `[${escapeMarkdown(ticket)}](${url})` : escapeMarkdown(ticket);
}

export interface RenderCommentOptions {
  run: EvidenceRun;
  files: EvidenceFile[];
  /** Base for the isolated report route; defaults to the run's own host. */
  publicBaseUrl: string;
}

export function renderComment({ run, files, publicBaseUrl }: RenderCommentOptions): string {
  const base = publicBaseUrl.replace(/\/$/, "");
  const lines = [
    commentMarker(run.id),
    "",
    "## Verification evidence",
    "",
    "| Result | Environment | Commit | Source |",
    "|---|---|---|---|",
    `| ${run.result} | ${environmentLabels[run.environment]} | \`${run.commitSha.slice(0, 7)}\` | ${sourceLabels[run.source]} |`,
    "",
    `Tested by: ${escapeMarkdown(testedByLabel(run))}  `,
    ...(run.testAccounts?.length ? [`Test accounts: ${run.testAccounts.map((account) => `${escapeMarkdown(account.displayName)} (${escapeMarkdown(account.role)})`).join(", ")}  `] : []),
    ...(run.tickets?.length ? [`Tickets: ${run.tickets.map(ticketLink).join(", ")}  `] : []),
    // Built from a stored ISO time only, so nothing author-supplied reaches it.
    `Recorded at: ${berlinTime(run.createdAt)}`,
    ""
  ];
  if (files.length === 0) lines.push("_No evidence files._", "");
  const grouped = groupByTicket(run.tickets, files);
  if (!grouped) {
    for (const file of files) lines.push(...fileSection(file, run, base));
  } else {
    for (const group of grouped.groups) {
      // Below "## Verification evidence": tickets are ###, screenshots ####.
      lines.push(`### ${ticketLink(group.ticket)}`, "");
      for (const file of group.files) lines.push(...fileSection(file, run, base, "####"));
    }
    if (grouped.other.length) {
      lines.push("### Other evidence", "");
      for (const file of grouped.other) lines.push(...fileSection(file, run, base, "####"));
    }
  }
  if (run.publicId) lines.push(`[All evidence for this run](${base}/r/${run.publicId})`, "");
  return `${lines.join("\n").trimEnd()}\n`;
}
