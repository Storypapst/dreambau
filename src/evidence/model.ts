import { z } from "zod";

export const evidenceProjects = ["oriso", "orimo", "dreambau"] as const;
export const evidenceEnvironments = ["local", "pre-dev", "dev", "production-test"] as const;
export const evidenceKinds = [
  "screenshot",
  "video",
  "playwright-report",
  "trace",
  "log",
  "document",
  "other"
] as const;
export const evidenceResults = ["PASS", "FAIL", "FLAKY", "BLOCKED", "INFORMATIONAL"] as const;
export const evidenceStates = ["draft", "processing", "quarantined", "published", "archived"] as const;
export const evidenceSources = ["codex", "claude", "kio", "github-actions", "obs", "cap", "manual"] as const;
export const fileProcessingStates = ["pending", "ready", "rejected"] as const;

export type EvidenceProject = typeof evidenceProjects[number];
export type EvidenceEnvironment = typeof evidenceEnvironments[number];
export type EvidenceKind = typeof evidenceKinds[number];
export type EvidenceResult = typeof evidenceResults[number];
export type EvidenceState = typeof evidenceStates[number];
export type EvidenceSource = typeof evidenceSources[number];
export type FileProcessingState = typeof fileProcessingStates[number];

export const evidenceSchemaVersion = 1;

/** `owner/repo` as GitHub spells it; the CLI never sends a URL in this field. */
export const repositorySchema = z.string().regex(/^[A-Za-z0-9._-]+\/[A-Za-z0-9._-]+$/, "repository must be owner/repo");
export const commitShaSchema = z.string().regex(/^[a-f0-9]{7,64}$/i, "commitSha must be a hex commit id");

const controlCharacters = new RegExp("[\\u0000-\\u001f\\u007f]");
const captionText = (max: number) => z.string().trim().max(max).refine(
  (value) => !controlCharacters.test(value),
  "control characters are not allowed"
);

export const primaryActorSchema = z.object({
  accountId: z.string().trim().min(1).max(240),
  username: z.string().trim().min(1).max(120),
  syntheticEmail: z.email().max(240),
  role: z.string().trim().min(1).max(60)
}).strict();
export type PrimaryActor = z.infer<typeof primaryActorSchema>;

/**
 * A synthetic test account as people know it: the display name and the role,
 * never an e-mail address, a password or anything else that could log in.
 */
/**
 * Run context ends up on public pages and in GitHub comments: no "@" (an
 * e-mail address, or a GitHub mention that would notify someone) and no ":"
 * (user:password). Spaces are fine; line breaks are already refused.
 */
const contextText = (max: number, field: string) => captionText(max).pipe(z.string().min(1)).refine(
  (value) => !/[@:]/.test(value),
  `${field} must not contain "@" or ":"`
);

export const testAccountSchema = z.object({
  displayName: contextText(120, "displayName"),
  role: contextText(60, "role")
}).strict();
export type TestAccount = z.infer<typeof testAccountSchema>;
export const maxTestAccounts = 20;

/** Short forms the ORISO team writes in tickets and comments. */
export const ticketShortForms: ReadonlyMap<string, string> = new Map([
  ["fe", "OpenResilienceInitiative/ORISO-Frontend"],
  ["us", "OpenResilienceInitiative/ORISO-UserService"],
  ["admin", "OpenResilienceInitiative/ORISO-Admin"],
  ["ts", "OpenResilienceInitiative/ORISO-TenantService"],
  ["as", "OpenResilienceInitiative/ORISO-AgencyService"],
  ["e2e", "OpenResilienceInitiative/ORISO-E2E"],
  ["helm", "OpenResilienceInitiative/ORISO-Helm"],
  ["docs", "OpenResilienceInitiative/ORISO-Docs"],
  ["keycloak", "OpenResilienceInitiative/ORISO-Keycloak"]
]);

const segment = "[A-Za-z0-9][A-Za-z0-9._-]*";
const ticketPattern = new RegExp(`^(?:([A-Za-z][A-Za-z0-9]*)|(${segment}/${segment}))#([1-9][0-9]{0,6})$`);

/** "owner/repo#123" for any ticket the schema accepts; null otherwise. */
export function canonicalTicket(ticket: string): { repository: string; number: string } | null {
  const match = ticketPattern.exec(ticket);
  if (!match) return null;
  const repository = match[2] ?? ticketShortForms.get(match[1].toLowerCase());
  return repository ? { repository, number: match[3] } : null;
}

/** "FE#2883" (a known short form) or "owner/repo#123"; nothing else. */
export const ticketSchema = z.string().trim().refine(
  (value) => canonicalTicket(value) !== null,
  `ticket must look like "FE#2883" (FE, US, Admin, TS, AS, E2E, Helm, Docs, Keycloak) or "owner/repo#123"`
);
export const maxRunTickets = 10;

/**
 * The run ticket a file name refers to, e.g. "01-fe2883-call.png" → "FE#2883".
 * A ticket matches by its short form or its repository name, followed by the
 * number with an optional "-", "_" or space, and no further digit.
 */
export function ticketInFilename(filename: string, tickets: readonly string[]): string | null {
  const name = filename.toLowerCase();
  for (const ticket of tickets) {
    const canonical = canonicalTicket(ticket);
    if (!canonical) continue;
    const names = new Set([canonical.repository.split("/")[1].toLowerCase()]);
    for (const [short, repository] of ticketShortForms) if (repository === canonical.repository) names.add(short);
    for (const prefix of names) {
      const escaped = prefix.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
      // A letter or digit right after the number ("as-3rd") is not a ticket.
      if (new RegExp(`(^|[^a-z0-9])${escaped}[-_ #]?${canonical.number}(?![0-9a-z])`).test(name)) return ticket;
    }
  }
  return null;
}

/** Same ticket however it is spelled: "FE#1" and "OpenResilienceInitiative/ORISO-Frontend#1" collide. */
export function ticketKey(ticket: string): string {
  const canonical = canonicalTicket(ticket);
  return canonical ? `${canonical.repository}#${canonical.number}`.toLowerCase() : ticket.toLowerCase();
}

export const createRunInputSchema = z.object({
  project: z.enum(evidenceProjects),
  repository: repositorySchema,
  pullRequestNumber: z.number().int().positive().max(1_000_000).nullable().default(null),
  commitSha: commitShaSchema,
  environment: z.enum(evidenceEnvironments),
  title: captionText(200).pipe(z.string().min(1)),
  result: z.enum(evidenceResults),
  source: z.enum(evidenceSources),
  /** Who ran the test: a session name, a workflow run or a person. */
  testedBy: captionText(160).pipe(z.string().min(1)).refine(
    (value) => !value.includes("@"),
    'testedBy must not contain "@"'
  ).nullable().default(null),
  testAccounts: z.array(testAccountSchema).max(maxTestAccounts).default([]),
  /** The tickets one QA session covered, so about ten land in one run. */
  tickets: z.array(ticketSchema).max(maxRunTickets).refine(
    (values) => new Set(values.map(ticketKey)).size === values.length,
    "tickets must not repeat"
  ).default([])
}).strict();
export type CreateRunInput = z.infer<typeof createRunInputSchema>;

export interface EvidenceRun {
  schemaVersion: typeof evidenceSchemaVersion;
  id: string;
  publicId: string | null;
  project: EvidenceProject;
  repository: string;
  pullRequestNumber: number | null;
  pullRequestUrl: string | null;
  commitSha: string;
  environment: EvidenceEnvironment;
  title: string;
  result: EvidenceResult;
  source: EvidenceSource;
  /** Who ran the test; null when the uploader did not say. */
  testedBy?: string | null;
  /** Synthetic accounts used, by display name and role only. */
  testAccounts?: TestAccount[];
  /** Machine identity that uploaded the run; not a person. */
  uploadedBy?: string;
  /** Tickets this run covers, e.g. "FE#2883"; empty when none were named. */
  tickets?: string[];
  createdAt: string;
  publishedAt: string | null;
  githubCommentUrl: string | null;
  state: EvidenceState;
}

export interface EvidenceFile {
  id: string;
  runId: string;
  kind: EvidenceKind;
  filename: string;
  caption: string;
  contentType: string;
  byteSize: number;
  sha256: string;
  primaryActor?: PrimaryActor;
  ticket?: string;
  publicUrl: string | null;
  viewerUrl: string | null;
  processingState: FileProcessingState;
}

export const initFileInputSchema = z.object({
  kind: z.enum(evidenceKinds),
  filename: z.string().min(1).max(180),
  caption: captionText(400).default(""),
  contentType: z.string().trim().min(1).max(120),
  byteSize: z.number().int().nonnegative().max(2 * 1024 * 1024 * 1024),
  sha256: z.string().regex(/^[a-f0-9]{64}$/i),
  primaryActor: primaryActorSchema.optional(),
  /** One of the run's tickets; the run page groups screenshots by it. */
  ticket: ticketSchema.optional()
}).strict();
export type InitFileInput = z.infer<typeof initFileInputSchema>;

export const publishInputSchema = z.object({
  pullRequestNumber: z.number().int().positive().max(1_000_000),
  repository: repositorySchema,
  commitSha: commitShaSchema
}).strict();
export type PublishInput = z.infer<typeof publishInputSchema>;

export const githubReferenceSchema = z.object({
  githubCommentUrl: z.url().max(400).refine(
    (value) => new URL(value).hostname === "github.com",
    "githubCommentUrl must point at github.com"
  )
}).strict();

export function pullRequestUrl(repository: string, pullRequestNumber: number | null): string | null {
  return pullRequestNumber === null ? null : `https://github.com/${repository}/pull/${pullRequestNumber}`;
}

const runTransitions: Record<EvidenceState, EvidenceState[]> = {
  draft: ["processing", "quarantined", "archived"],
  processing: ["draft", "published", "quarantined"],
  published: ["archived"],
  quarantined: ["archived"],
  archived: []
};

export class InvalidRunTransitionError extends Error {
  constructor(readonly from: EvidenceState, readonly to: EvidenceState) {
    super(`invalid evidence run transition: ${from} -> ${to}`);
  }
}

export function assertRunTransition(from: EvidenceState, to: EvidenceState): void {
  if (!runTransitions[from].includes(to)) throw new InvalidRunTransitionError(from, to);
}

/** A run only ever becomes publicly reachable while it is published. */
export function isPubliclyReachable(state: EvidenceState): boolean {
  return state === "published";
}
