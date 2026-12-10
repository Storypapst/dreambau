import { canonicalTicket, type EvidenceRun, type TestAccount } from "./model.js";

const berlin = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  day: "numeric",
  month: "numeric",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

// Fixed three-letter names: ICU writes "Sept" for September in en-GB.
const months = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

function berlinParts(at: Date): Record<string, string> {
  const parts = Object.fromEntries(berlin.formatToParts(at).map((part) => [part.type, part.value]));
  return { ...parts, month: months[Number(parts.month) - 1] };
}

/** "22 Jul 2026, 11:00 (Berlin)": the stored UTC time as the team reads it. */
export function berlinTime(iso: string): string {
  const parts = berlinParts(new Date(iso));
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} (Berlin)`;
}

/** "10 Dec 2026" in Berlin time, for titles that should never be typed by hand. */
export function berlinDate(at: Date): string {
  const parts = berlinParts(at);
  return `${parts.day} ${parts.month} ${parts.year}`;
}

export const environmentLabels: Record<EvidenceRun["environment"], string> = {
  local: "Local",
  "pre-dev": "Pre-Dev",
  dev: "Dev",
  "production-test": "Production test"
};

export function accountLabel(account: TestAccount): string {
  return `${account.displayName} (${account.role})`;
}

/** GitHub address of a ticket, or null for anything the schema would refuse. */
export function ticketUrl(ticket: string): string | null {
  const canonical = canonicalTicket(ticket);
  // GitHub redirects /issues/N to /pull/N, so one address fits both.
  return canonical ? `https://github.com/${canonical.repository}/issues/${canonical.number}` : null;
}

/**
 * Files grouped under the run's tickets, in the run's ticket order, then the
 * untagged ones. Null when no file is tagged, so a page stays a flat list.
 */
export function groupByTicket<T extends { ticket?: string }>(
  tickets: readonly string[] | undefined,
  files: readonly T[]
): { groups: Array<{ ticket: string; files: T[] }>; other: T[] } | null {
  if (!files.some((file) => file.ticket)) return null;
  const groups = (tickets ?? [])
    .map((ticket) => ({ ticket, files: files.filter((file) => file.ticket === ticket) }))
    .filter((group) => group.files.length > 0);
  const grouped = new Set(groups.flatMap((group) => group.files));
  return { groups, other: files.filter((file) => !grouped.has(file)) };
}

export function testedByLabel(run: Pick<EvidenceRun, "testedBy">): string {
  return run.testedBy ?? "not recorded";
}
