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

/** Short forms the ORISO team writes in tickets and comments. */
const ticketRepositories: Record<string, string> = {
  fe: "OpenResilienceInitiative/ORISO-Frontend",
  us: "OpenResilienceInitiative/ORISO-UserService",
  admin: "OpenResilienceInitiative/ORISO-Admin",
  ts: "OpenResilienceInitiative/ORISO-TenantService",
  as: "OpenResilienceInitiative/ORISO-AgencyService",
  e2e: "OpenResilienceInitiative/ORISO-E2E",
  helm: "OpenResilienceInitiative/ORISO-Helm",
  docs: "OpenResilienceInitiative/ORISO-Docs",
  keycloak: "OpenResilienceInitiative/ORISO-Keycloak"
};

/** GitHub address of a ticket, or null for a short form nobody mapped. */
export function ticketUrl(ticket: string): string | null {
  const [reference, number] = ticket.split("#");
  const repository = reference.includes("/") ? reference : ticketRepositories[reference.toLowerCase()];
  // GitHub redirects /issues/N to /pull/N, so one address fits both.
  return repository && number ? `https://github.com/${repository}/issues/${number}` : null;
}

export function testedByLabel(run: Pick<EvidenceRun, "testedBy">): string {
  return run.testedBy ?? "not recorded";
}
