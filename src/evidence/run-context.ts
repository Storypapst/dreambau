import type { EvidenceRun, TestAccount } from "./model.js";

const berlin = new Intl.DateTimeFormat("en-GB", {
  timeZone: "Europe/Berlin",
  day: "numeric",
  month: "short",
  year: "numeric",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23"
});

/** "22 Jul 2026, 11:00 (Berlin)": the stored UTC time as the team reads it. */
export function berlinTime(iso: string): string {
  const parts = Object.fromEntries(berlin.formatToParts(new Date(iso)).map((part) => [part.type, part.value]));
  return `${parts.day} ${parts.month} ${parts.year}, ${parts.hour}:${parts.minute} (Berlin)`;
}

export function accountLabel(account: TestAccount): string {
  return `${account.displayName} (${account.role})`;
}

export function testedByLabel(run: Pick<EvidenceRun, "testedBy">): string {
  return run.testedBy ?? "not recorded";
}
