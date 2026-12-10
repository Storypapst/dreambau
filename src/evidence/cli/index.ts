import { spawnSync } from "node:child_process";
import { createHash, randomUUID } from "node:crypto";
import { closeSync, mkdirSync, openSync, readdirSync, readFileSync, readSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { z } from "zod";

import { createMachineHttp, createMachineTransport, machineAuthMode, type MachineAuthOptions } from "../../server/machine-http.js";
import { readMachineCredential, readMacOSKeychainCredential } from "../../server/machine-credential.js";
import {
  evidenceEnvironments,
  evidenceKinds,
  evidenceResults,
  evidenceSources,
  evidenceProjects,
  createRunInputSchema,
  maxTestAccounts,
  maxRunTickets,
  ticketInFilename,
  ticketKey,
  ticketSchema,
  testAccountSchema,
  type EvidenceFile,
  type EvidenceKind,
  type TestAccount
} from "../model.js";
import { multipartChunkSize } from "../security.js";
import { berlinDate, environmentLabels } from "../run-context.js";
import { renderComment } from "./comment.js";
import { createGatewayClient, GatewayError, type GatewayClient } from "./client.js";
import { detectGitHubRepository, detectGitHubLogin, GitContextError, resolveTarget, type CommandRunner } from "./git.js";
import {
  defaultWatchOptions,
  emptyWatchState,
  runWatch,
  type WatchDependencies,
  type WatchState
} from "./watch.js";
import { GitHubError, upsertRunComment, type GhRunner } from "./github.js";

export const keychainService = "dreambau-evidence";
const configDirectory = "dreambau-evidence";

export interface CliDependencies extends MachineAuthOptions {
  baseUrl: string;
  publicBaseUrl: string;
  identity: string;
  readKeychainToken: (identity: string) => string;
  fetch: typeof fetch;
  runCommand: CommandRunner;
  gh: GhRunner;
  /** Windowed read so a 2 GiB recording never has to fit in memory. */
  readChunk: (path: string, start: number, length: number) => Buffer;
  fileSize: (path: string) => number;
  write: (value: string) => void;
  writeError: (value: string) => void;
  clientFactory?: (options: { baseUrl: string; token: string; authMode?: string; fetch: typeof fetch }) => GatewayClient;
  /** Process environment, read only to name who tested; tests pass their own. */
  env?: Record<string, string | undefined>;
  /** Clock for the dated QA title; tests pass their own. */
  now?: () => Date;
}

const usage = `usage: dreambau-evidence <command> [options]

  upload <files...>   upload evidence and optionally publish it to the pull request
  qa <files...>       QA-internal upload: ORISO on Dev by default, dated title,
                      requires --ticket and --account, names the tester
  publish <run-id>    publish an uploaded run and write the pull request comment
  status <run-id>     show a run, its files and any quarantine findings
  archive <run-id>    remove public reachability for a run
  doctor              check gh, git, authentication and gateway reachability
  watch <directory>   upload OBS/Cap recordings as they finish

authentication environment:
  EVIDENCE_AUTH_MODE=machine-token (default) or network-proxy
  HTTPS_PROXY=<http(s)://host:port> is required for network-proxy

options:
  --project <oriso|orimo|dreambau>      required for upload
  --environment <local|pre-dev|dev|production-test>
  --result <PASS|FAIL|FLAKY|BLOCKED|INFORMATIONAL>
  --source <codex|claude|kio|github-actions|obs|cap|manual>
  --title <text>                        run title
  --tested-by <name>                    who ran the test (or EVIDENCE_TESTED_BY;
                                        falls back to the cloud session or the
                                        GitHub Actions run)
  --account <display name>=<role>       a synthetic test account used; repeat it.
                                        Display name and role only, never an
                                        e-mail address or password
  --ticket <FE#2883|owner/repo#123>     a ticket this run covers; repeat it, up to 10
  --caption <text>                      caption for the next file
  --kind <screenshot|video|...>          override the detected evidence kind
  --pr <number>                         required when a branch has several open PRs
  --publish                             publish and comment after a successful upload
  --draft                               allow an upload without an open pull request
  --allow-older-commit                  upload against a PR whose head has moved on
  --identity <name>                     machine identity (or EVIDENCE_IDENTITY)
  --stable-seconds <n>                  watch: how long a file must stop growing
  --once                                watch: make a single sweep and exit
`;

function option(args: string[], name: string): string | undefined {
  const index = args.indexOf(name);
  return index >= 0 ? args[index + 1] : undefined;
}

function options(args: string[], name: string): string[] {
  const values: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    if (args[index] !== name) continue;
    const value = args[index + 1];
    if (value === undefined || value.startsWith("--")) throw new Error(`${name} needs a value`);
    values.push(value);
  }
  return values;
}

/**
 * Who ran the test, most explicit first. A cloud session or a workflow run is
 * named rather than left blank, so a run never reads as anonymous by default.
 */
export function resolveTestedBy(args: string[], env: Record<string, string | undefined>): string | null {
  const explicit = option(args, "--tested-by")?.trim() || env.EVIDENCE_TESTED_BY?.trim();
  if (explicit) return testedByInput.parse(explicit);
  // Derived names are shortened rather than refused, so a long workflow name
  // cannot make every upload fail. Only the session id's tail is published.
  const session = env.CLAUDE_CODE_REMOTE_SESSION_ID?.trim();
  if (session) return `Claude cloud session …${session.slice(-8)}`;
  if (env.GITHUB_ACTIONS === "true" && env.GITHUB_WORKFLOW && env.GITHUB_RUN_ID) {
    // The run id is kept whole; only the workflow name is shortened.
    const suffix = ` run ${env.GITHUB_RUN_ID}`.replaceAll("@", "");
    const prefix = `GitHub Actions ${env.GITHUB_WORKFLOW}`.replaceAll("@", "");
    return prefix.slice(0, Math.max(0, 160 - suffix.length)) + suffix;
  }
  return null;
}

const testedByInput = createRunInputSchema.shape.testedBy.unwrap().unwrap();

/** Checked here as well as on the server, so a bad value stops before any upload or watch starts. */
export function parseAccounts(args: string[]): TestAccount[] {
  const accounts = options(args, "--account").map((value) => {
    const separator = value.lastIndexOf("=");
    const displayName = value.slice(0, separator).trim();
    const role = value.slice(separator + 1).trim();
    if (separator <= 0 || !displayName || !role) {
      // The rejected value is not echoed: it may be a password typed by mistake.
      throw new Error("--account expects <display name>=<role>");
    }
    const parsed = testAccountSchema.safeParse({ displayName, role });
    if (!parsed.success) {
      throw new Error("--account: use a display name and a role, never an e-mail address or a password (\"@\" and \":\" are refused)");
    }
    return parsed.data;
  });
  if (accounts.length > maxTestAccounts) throw new Error(`at most ${maxTestAccounts} --account values`);
  return accounts;
}

export function parseTickets(args: string[]): string[] {
  const tickets = options(args, "--ticket").map((value) => {
    const parsed = ticketSchema.safeParse(value);
    if (!parsed.success) throw new Error(`--ticket expects "FE#2883" or "owner/repo#123", got "${value}"`);
    return parsed.data;
  });
  if (tickets.length > maxRunTickets) throw new Error(`at most ${maxRunTickets} tickets per run; split the session into two runs`);
  if (new Set(tickets.map(ticketKey)).size !== tickets.length) throw new Error("a --ticket is repeated");
  return tickets;
}

/** Older gateways refuse unknown keys, so the context is only sent when there is some. */
function runContext(testedBy: string | null, testAccounts: TestAccount[], tickets: string[] = []) {
  return {
    ...(testedBy ? { testedBy } : {}),
    ...(testAccounts.length ? { testAccounts } : {}),
    ...(tickets.length ? { tickets } : {})
  };
}

function flag(args: string[], name: string): boolean {
  return args.includes(name);
}

const valueOptions = new Set([
  "--project", "--environment", "--result", "--source", "--title", "--caption",
  "--kind", "--pr", "--identity", "--stable-seconds", "--tested-by", "--account", "--ticket"
]);
const booleanOptions = new Set(["--publish", "--draft", "--allow-older-commit", "--once"]);

export function positionals(args: string[]): string[] {
  const values: string[] = [];
  for (let index = 0; index < args.length; index += 1) {
    if (valueOptions.has(args[index])) { index += 1; continue; }
    if (booleanOptions.has(args[index])) continue;
    if (args[index].startsWith("--")) throw new Error(`unknown option: ${args[index]}`);
    values.push(args[index]);
  }
  return values;
}

const extensionKinds: Array<[RegExp, EvidenceKind]> = [
  [/\.(png|jpg|jpeg|webp)$/i, "screenshot"],
  [/\.(mp4|mov|webm|m4v)$/i, "video"],
  [/(^|[-_.])trace.*\.zip$/i, "trace"],
  [/(^|[-_.])report.*\.zip$/i, "playwright-report"],
  [/\.(log|txt|jsonl)$/i, "log"],
  [/\.(json|md|pdf)$/i, "document"],
  [/\.zip$/i, "document"]
];

export function detectKind(filename: string): EvidenceKind {
  return extensionKinds.find(([pattern]) => pattern.test(filename))?.[1] ?? "other";
}

const contentTypes = new Map<string, string>([
  ["png", "image/png"], ["jpg", "image/jpeg"], ["jpeg", "image/jpeg"], ["webp", "image/webp"],
  ["mp4", "video/mp4"], ["m4v", "video/mp4"], ["mov", "video/quicktime"], ["webm", "video/webm"],
  ["pdf", "application/pdf"], ["zip", "application/zip"],
  ["txt", "text/plain; charset=utf-8"], ["log", "text/plain; charset=utf-8"],
  ["json", "application/json; charset=utf-8"], ["jsonl", "application/json; charset=utf-8"],
  ["md", "text/markdown; charset=utf-8"]
]);

export function contentTypeFor(filename: string): string {
  return contentTypes.get(filename.slice(filename.lastIndexOf(".") + 1).toLowerCase()) ?? "application/octet-stream";
}

const uploadOptionsSchema = z.object({
  project: z.enum(evidenceProjects),
  environment: z.enum(evidenceEnvironments),
  result: z.enum(evidenceResults),
  source: z.enum(evidenceSources),
  title: z.string().trim().min(1).max(200)
});

async function uploadOneFile(
  client: GatewayClient,
  dependencies: CliDependencies,
  runId: string,
  path: string,
  caption: string,
  kind: EvidenceKind,
  ticket: string | null = null
): Promise<EvidenceFile> {
  const filename = basename(path);
  const byteSize = dependencies.fileSize(path);
  const digest = createHash("sha256");
  for (let offset = 0; offset < byteSize; offset += multipartChunkSize) {
    digest.update(dependencies.readChunk(path, offset, multipartChunkSize));
  }
  const body = {
    kind,
    filename,
    caption,
    contentType: contentTypeFor(filename),
    byteSize,
    sha256: digest.digest("hex"),
    head: dependencies.readChunk(path, 0, 4096).toString("base64")
  };
  let initialised: Awaited<ReturnType<GatewayClient["initFile"]>>;
  try {
    initialised = await client.initFile(runId, { ...body, ...(ticket ? { ticket } : {}) });
  } catch (error) {
    // A gateway without per-file tickets refuses the key as invalid_file;
    // the file then goes up untagged instead of failing the whole upload.
    if (!ticket || !(error instanceof GatewayError) || error.status !== 400 || error.code !== "invalid_file") throw error;
    dependencies.writeError(`${filename}: the gateway does not store file tickets yet; uploading it without ${ticket}\n`);
    initialised = await client.initFile(runId, body);
  }
  if (initialised.deduplicated) {
    const other = initialised.file.ticket && ticket && initialised.file.ticket !== ticket
      ? ` (it stays under ${initialised.file.ticket}, not ${ticket})` : "";
    dependencies.writeError(`${filename}: identical file already in this run, reusing it${other}\n`);
    return initialised.file;
  }

  const partSize = initialised.partSize || multipartChunkSize;
  // Parts the gateway already holds are skipped, so an interrupted upload
  // resumes instead of starting over.
  const already = new Set(initialised.receivedParts);
  const parts = Math.max(1, Math.ceil(byteSize / partSize));
  for (let partNumber = 1; partNumber <= parts; partNumber += 1) {
    if (already.has(partNumber)) continue;
    const chunk = dependencies.readChunk(path, (partNumber - 1) * partSize, partSize);
    await client.uploadPart(runId, initialised.file.id, partNumber, chunk);
    if (parts > 1) dependencies.writeError(`${filename}: part ${partNumber}/${parts}\n`);
  }
  const completed = await client.completeFile(runId, initialised.file.id);
  if (completed.state !== "ready") {
    const rules = completed.findings.map((finding) => finding.rule).join(", ");
    throw new Error(`${filename} was quarantined (${rules}); it has no public URL`);
  }
  return completed.file;
}

/** "01-fe2883-call-start.png" → "01 fe2883 call start": a readable caption when none is given. */
export function captionFromFilename(path: string): string {
  // "@" and ":" never reach a public caption: no e-mail address, no GitHub mention.
  return basename(path).replace(/\.[^.]+$/, "").replace(/[-_@:]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 400);
}

/**
 * The QA-internal path. It fills what a QA session tends to forget or type by
 * hand (project, environment, source, the date in the title, a caption per
 * file) and refuses an upload that would not say who tested, with which
 * accounts and for which tickets.
 */
async function runQa(args: string[], dependencies: CliDependencies, client: GatewayClient): Promise<number> {
  const env = dependencies.env ?? {};
  if (parseTickets(args).length === 0) throw new Error("qa needs at least one --ticket (e.g. --ticket FE#2883), up to 10");
  if (parseAccounts(args).length === 0) {
    throw new Error("qa needs at least one --account <display name>=<role> for every test account used (never an e-mail or password)");
  }
  // QA runs name the session or person explicitly; the cloud-session fallback is not enough here.
  if (!option(args, "--tested-by")?.trim() && !env.EVIDENCE_TESTED_BY?.trim()) {
    throw new Error("qa needs --tested-by <session or person> (or EVIDENCE_TESTED_BY)");
  }
  const title = option(args, "--title")?.trim();
  if (!title) throw new Error("qa needs --title <what was tested>");
  const environmentValue = option(args, "--environment") ?? "dev";
  const environment = z.enum(evidenceEnvironments).safeParse(environmentValue);
  if (!environment.success) throw new Error(`--environment must be one of ${evidenceEnvironments.join(", ")}, got "${environmentValue}"`);
  const prefix = `QA ${environmentLabels[environment.data]} ${berlinDate((dependencies.now ?? (() => new Date()))())}: `;
  if (prefix.length + title.length > 200) {
    throw new Error(`--title is too long: "${prefix}" is added, which leaves ${200 - prefix.length} characters`);
  }
  // Rebuilt option by option, so a value that happens to read "qa" or
  // "--title" is never mistaken for the command or the option.
  const rest: string[] = ["upload"];
  let commandSeen = false;
  for (let index = 0; index < args.length; index += 1) {
    const value = args[index];
    if (valueOptions.has(value)) {
      rest.push(value, value === "--title" ? prefix + title : args[index + 1]);
      index += 1;
    } else if (!commandSeen && !value.startsWith("--")) {
      commandSeen = true;
    } else {
      rest.push(value);
    }
  }
  const withDefault = (name: string, value: string) => { if (option(args, name) === undefined) rest.push(name, value); };
  withDefault("--project", "oriso");
  withDefault("--environment", environment.data);
  withDefault("--source", env.CLAUDECODE || env.CLAUDE_CODE_REMOTE_SESSION_ID ? "claude" : "manual");
  if (!flag(rest, "--draft")) rest.push("--draft");
  const code = await runUpload(rest, dependencies, client, {
    captionFor: option(args, "--caption") === undefined ? captionFromFilename : undefined,
    explicitPullRequestOnly: true
  });
  if (code === 0 && option(args, "--pr") === undefined) {
    dependencies.writeError("the run is private; the team sees it in Testmails → Test runs & Evidence\n");
  }
  return code;
}

async function runUpload(
  args: string[],
  dependencies: CliDependencies,
  client: GatewayClient,
  extra: { captionFor?: (path: string) => string; explicitPullRequestOnly?: boolean } = {}
): Promise<number> {
  const paths = positionals(args).slice(1);
  if (paths.length === 0) throw new Error("upload requires at least one file");
  const draft = flag(args, "--draft");
  const explicit = option(args, "--pr");
  if (explicit !== undefined && !/^[0-9]+$/.test(explicit)) {
    throw new Error(`--pr expects a pull request number, got "${explicit}"`);
  }
  const target = resolveTarget(dependencies.runCommand, {
    explicitPullRequest: explicit === undefined ? undefined : Number(explicit),
    allowOlderCommit: flag(args, "--allow-older-commit"),
    draft,
    explicitOnly: extra.explicitPullRequestOnly
  });

  const parsed = uploadOptionsSchema.parse({
    project: option(args, "--project"),
    environment: option(args, "--environment"),
    result: option(args, "--result"),
    source: option(args, "--source") ?? "codex",
    title: option(args, "--title") ?? basename(paths[0])
  });
  const testAccounts = parseAccounts(args);
  const tickets = parseTickets(args);
  const run = await client.createRun({
    ...runContext(resolveTestedBy(args, dependencies.env ?? {}), testAccounts, tickets),
    ...parsed,
    repository: target.repository,
    commitSha: target.commitSha,
    pullRequestNumber: target.pullRequest?.number ?? null
  });

  const caption = option(args, "--caption") ?? "";
  const kindOverride = option(args, "--kind");
  const kind = kindOverride ? z.enum(evidenceKinds).parse(kindOverride) : null;
  const files: EvidenceFile[] = [];
  for (const path of paths) {
    // A file named after one of the run's tickets ("01-fe2883-…") is filed under it.
    files.push(await uploadOneFile(client, dependencies, run.id, path, extra.captionFor?.(path) ?? caption,
      kind ?? detectKind(basename(path)), ticketInFilename(basename(path), tickets)));
  }

  if (!flag(args, "--publish")) {
    dependencies.write(`${run.id}\n`);
    dependencies.writeError(`uploaded ${files.length} file(s) as a ${draft && !target.pullRequest ? "draft" : "pending"} run; publish with: dreambau-evidence publish ${run.id}\n`);
    return 0;
  }
  if (!target.pullRequest) throw new Error("publishing needs an open pull request; the run stays a private draft");
  return publishRun(run.id, dependencies, client);
}

async function publishRun(runId: string, dependencies: CliDependencies, client: GatewayClient): Promise<number> {
  const detail = await client.getRun(runId);
  if (detail.pullRequestNumber === null) {
    throw new Error(`run ${runId} has no pull request; re-upload with --pr once one is open`);
  }
  const target = {
    repository: detail.repository,
    pullRequestNumber: detail.pullRequestNumber,
    commitSha: detail.commitSha
  };

  // Reserve the addresses first. Nothing is publicly reachable yet, so a GitHub
  // failure below leaves an unpublished run rather than an orphaned link.
  const prepared = await client.publish(runId, { ...target, stage: "prepare" });
  const body = renderComment({
    run: prepared,
    files: prepared.files,
    publicBaseUrl: dependencies.publicBaseUrl
  });
  const { comment, created } = upsertRunComment({
    gh: dependencies.gh,
    repository: prepared.repository,
    pullRequestNumber: detail.pullRequestNumber,
    runId,
    body
  });
  const published = await client.publish(runId, { ...target, stage: "commit", githubCommentUrl: comment.url });

  dependencies.writeError(`${created ? "created" : "updated"} the evidence comment\n`);
  for (const file of published.files) {
    if (file.publicUrl) dependencies.write(`${file.publicUrl}\n`);
  }
  dependencies.write(`${comment.url}\n`);
  return 0;
}

/**
 * Each finished recording becomes its own run and is published straight away,
 * so a long session produces one comment per recording rather than one comment
 * that keeps changing underneath the reader.
 */
async function runWatchCommand(args: string[], dependencies: CliDependencies, client: GatewayClient): Promise<number> {
  const directory = positionals(args)[1];
  if (!directory) throw new Error("watch requires a directory");
  const explicit = option(args, "--pr");
  if (explicit !== undefined && !/^[0-9]+$/.test(explicit)) {
    throw new Error(`--pr expects a pull request number, got "${explicit}"`);
  }
  const draft = flag(args, "--draft");
  const target = resolveTarget(dependencies.runCommand, {
    explicitPullRequest: explicit === undefined ? undefined : Number(explicit),
    allowOlderCommit: flag(args, "--allow-older-commit"),
    draft
  });
  const shared = uploadOptionsSchema.parse({
    project: option(args, "--project"),
    environment: option(args, "--environment"),
    result: option(args, "--result") ?? "PASS",
    source: option(args, "--source") ?? "obs",
    title: option(args, "--title") ?? "Screen recording"
  });
  const testedBy = resolveTestedBy(args, dependencies.env ?? {});
  const testAccounts = parseAccounts(args);
  const tickets = parseTickets(args);

  dependencies.writeError(
    `repository ${target.repository}, commit ${target.commitSha.slice(0, 7)}, environment ${shared.environment}, `
    + `${target.pullRequest ? `pull request #${target.pullRequest.number}` : "no pull request (draft)"}\n`
  );

  return runWatch(
    {
      directory,
      stableMs: stableWindowMs(option(args, "--stable-seconds")),
      pollMs: defaultWatchOptions.pollMs,
      // `--once` makes a single sweep, which is what a CI step wants.
      maxTicks: flag(args, "--once") ? 1 : undefined,
      extensions: defaultWatchOptions.extensions
    },
    {
      ...watchFileSystem(dependencies),
      async upload(path) {
        try {
          const run = await client.createRun({
            ...shared,
            ...runContext(testedBy, testAccounts, tickets),
            title: `${shared.title}: ${basename(path)}`,
            repository: target.repository,
            commitSha: target.commitSha,
            pullRequestNumber: target.pullRequest?.number ?? null
          });
          const file = await uploadOneFile(
            client, dependencies, run.id, path,
            option(args, "--caption") ?? "",
            detectKind(basename(path)),
            ticketInFilename(basename(path), tickets)
          );
          if (!target.pullRequest) {
            return { ok: true, publicUrl: null, runId: run.id };
          }
          await publishRun(run.id, dependencies, client);
          return { ok: true, publicUrl: file.publicUrl, runId: run.id };
        } catch (error) {
          const message = messageFor(error);
          // A quarantine is final for this file; anything else may be transient.
          // A 4xx other than a rate limit will fail the same way on every retry.
          // A recording that grew after settling ends in 409 upload_incomplete and
          // succeeds on the next sweep, so conflicts and rate limits stay retryable.
          const refused = error instanceof GatewayError && error.status >= 400 && error.status < 500
            && error.status !== 409 && error.status !== 429;
          return { ok: false, message, retryable: !refused && !/quarantined/i.test(message) };
        }
      },
      write: dependencies.write,
      writeError: dependencies.writeError
    }
  );
}

async function runStatus(runId: string, dependencies: CliDependencies, client: GatewayClient): Promise<number> {
  const detail = await client.getRun(runId);
  dependencies.write(`${JSON.stringify(detail, null, 2)}\n`);
  return 0;
}

async function runDoctor(dependencies: CliDependencies): Promise<number> {
  const checks: Array<[string, boolean, string]> = [];
  const git = dependencies.runCommand("git", ["rev-parse", "HEAD"]);
  checks.push(["git repository", git.code === 0, git.code === 0 ? git.stdout.trim().slice(0, 7) : "not a repository"]);
  if (machineAuthMode(dependencies.authMode) === "network-proxy") {
    try { checks.push(["gh repository REST", true, `${detectGitHubRepository(dependencies.runCommand)} readable; writes not tested`]); }
    catch { checks.push(["gh repository REST", false, "attached repository REST access unavailable"]); }
  } else {
    const gh = dependencies.runCommand("gh", ["auth", "status"]);
    const login = gh.code === 0 ? detectGitHubLogin(dependencies.runCommand) : "";
    checks.push(["gh authentication", gh.code === 0, gh.code === 0 ? `signed in as ${login || "unknown"}` : "run gh auth login"]);
  }

  // An unreadable *or empty* token is a failure worth reporting. Reporting
  // nothing at all is what made an earlier version exit 0 on a missing token.
  let token = "";
  if (machineAuthMode(dependencies.authMode) === "network-proxy") {
    // Validation and the reachability probe below use the real proxy transport.
    createMachineTransport({ ...dependencies, service: "evidence" });
    checks.push(["network proxy config", true, "configured; local credential lookup skipped"]);
  } else try {
    token = dependencies.readKeychainToken(dependencies.identity);
    checks.push([
      "keychain token",
      token.length > 0,
      token.length > 0 ? `${keychainService}/${dependencies.identity}` : `empty entry for ${dependencies.identity}`
    ]);
  } catch (error) {
    checks.push(["keychain token", false, error instanceof Error ? error.message : "unreadable"]);
  }

  // Actually ask the gateway rather than echoing the configured address.
  const probe = await probeGateway(dependencies);
  checks.push(["gateway", probe.ok, `${dependencies.baseUrl} — ${probe.detail}`]);
  if (machineAuthMode(dependencies.authMode) === "network-proxy") {
    const auth = await probeProxyAuthentication(dependencies);
    checks.push(["gateway read grant", auth.ok, auth.detail]);
  }

  for (const [name, ok, detail] of checks) {
    dependencies.write(`${ok ? "ok  " : "fail"} ${name.padEnd(20)} ${detail}\n`);
  }
  return checks.every(([, ok]) => ok) ? 0 : 1;
}

async function probeProxyAuthentication(dependencies: CliDependencies): Promise<{ ok: boolean; detail: string }> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const http = createMachineHttp({ ...dependencies, service: "evidence" });
    // Unknown ids return this exact error only after authentication and the
    // evidence:read permission check. A public health response proves neither.
    const response = await http.fetch(`${dependencies.baseUrl.replace(/\/$/, "")}/runs/doctor-${randomUUID()}`, { signal: controller.signal });
    const payload = await response.json() as { error?: unknown };
    return response.status === 404 && payload.error === "run_not_found"
      ? { ok: true, detail: "authenticated evidence:read grant; project/environment scope not inspected" }
      : { ok: false, detail: `authenticated read probe rejected (HTTP ${response.status})` };
  } catch {
    return { ok: false, detail: "authenticated read probe failed" };
  } finally { clearTimeout(timeout); }
}

async function probeGateway(dependencies: CliDependencies): Promise<{ ok: boolean; detail: string }> {
  const health = `${dependencies.baseUrl.replace(/\/$/, "").replace(/\/api\/v1$/, "")}/health/live`;
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 10_000);
  try {
    const transport = createMachineTransport({ ...dependencies, service: "evidence" });
    const response = await transport(health, { signal: controller.signal });
    return response.ok
      ? { ok: true, detail: "reachable" }
      : { ok: false, detail: `HTTP ${response.status}` };
  } catch (error) {
    return { ok: false, detail: (error as { name?: string }).name === "AbortError" ? "timed out" : "unreachable" };
  } finally {
    clearTimeout(timeout);
  }
}

export async function runEvidenceCommand(args: string[], dependencies: CliDependencies): Promise<number> {
  try {
    const command = ["--help", "-h"].includes(args[0]) ? "help" : positionals(args)[0];
    if (!command || command === "help") {
      dependencies.write(usage);
      return command ? 0 : 1;
    }

    if (command === "doctor") return await runDoctor(dependencies);

    if (!dependencies.identity) throw new Error("EVIDENCE_IDENTITY or --identity is required");
    const http = createMachineHttp({ ...dependencies, service: "evidence" });
    const factory = dependencies.clientFactory ?? createGatewayClient;
    const client = factory({ baseUrl: dependencies.baseUrl, token: http.token, authMode: http.authMode, fetch: http.fetch });

    if (command === "upload") return await runUpload(args, dependencies, client);
    if (command === "qa") return await runQa(args, dependencies, client);
    if (command === "watch") return await runWatchCommand(args, dependencies, client);
    const runId = positionals(args)[1];
    if (!runId) throw new Error(`${command} requires a run id`);
    if (command === "publish") return await publishRun(runId, dependencies, client);
    if (command === "status") return await runStatus(runId, dependencies, client);
    if (command === "archive") {
      const archived = await client.archive(runId);
      dependencies.write(`${archived.state}\n`);
      return 0;
    }
    dependencies.write(usage);
    return 1;
  } catch (error) {
    dependencies.writeError(`${messageFor(error)}\n`);
    return 1;
  }
}

function messageFor(error: unknown): string {
  if (error instanceof GitContextError || error instanceof GitHubError || error instanceof GatewayError) return error.message;
  if (error instanceof z.ZodError) {
    const fields = Object.entries(error.flatten().fieldErrors)
      .map(([field, problems]) => `--${field} ${(problems as string[] | undefined ?? []).join(", ")}`)
      .join("; ");
    return `invalid options: ${fields}`;
  }
  return error instanceof Error ? error.message : "dreambau-evidence failed";
}

/** `--stable-seconds 0` is a legitimate value, so this cannot use `||`. */
export function stableWindowMs(raw: string | undefined): number {
  if (raw === undefined) return defaultWatchOptions.stableMs;
  if (!/^[0-9]+$/.test(raw)) throw new Error(`--stable-seconds expects a whole number of seconds, got "${raw}"`);
  return Number(raw) * 1000;
}

/** Real filesystem and clock for the watcher; tests substitute their own. */
export function watchFileSystem(dependencies: CliDependencies): Omit<WatchDependencies, "upload" | "write" | "writeError"> {
  const statePath = join(homedir(), ".config", configDirectory, "watch-state.json");
  return {
    listFiles: (directory) => readdirSync(directory),
    statFile: (path) => {
      try {
        const stat = statSync(path);
        return stat.isFile() ? { size: stat.size, mtimeMs: stat.mtimeMs } : null;
      } catch {
        return null;
      }
    },
    now: () => Date.now(),
    sleep: (milliseconds) => new Promise((resolve) => setTimeout(resolve, milliseconds)),
    loadState: () => {
      try {
        return JSON.parse(readFileSync(statePath, "utf8")) as WatchState;
      } catch {
        return emptyWatchState;
      }
    },
    saveState: (state) => {
      mkdirSync(dirname(statePath), { recursive: true, mode: 0o700 });
      writeFileSync(statePath, JSON.stringify(state, null, 2), { mode: 0o600 });
    }
  };
}

export function readFileChunk(path: string, start: number, length: number): Buffer {
  const descriptor = openSync(path, "r");
  try {
    const buffer = Buffer.alloc(length);
    const read = readSync(descriptor, buffer, 0, length, start);
    return buffer.subarray(0, read);
  } finally {
    closeSync(descriptor);
  }
}

function spawn(command: string, args: string[], input?: string) {
  const result = spawnSync(command, args, { encoding: "utf8", timeout: 120_000, ...(input === undefined ? {} : { input }) });
  return { code: result.status ?? 1, stdout: String(result.stdout ?? ""), stderr: String(result.stderr ?? "") };
}

async function main() {
  const argv = process.argv.slice(2);
  const identityIndex = argv.indexOf("--identity");
  const identity = identityIndex >= 0 ? argv.splice(identityIndex, 2)[1] : process.env.EVIDENCE_IDENTITY ?? "";
  const publicBaseUrl = process.env.EVIDENCE_PUBLIC_URL ?? "https://evidence.dreambau.com";
  process.exitCode = await runEvidenceCommand(argv, {
    baseUrl: process.env.EVIDENCE_URL ?? `${publicBaseUrl}/api/v1`,
    publicBaseUrl,
    identity,
    authMode: process.env.EVIDENCE_AUTH_MODE,
    proxyUrl: process.env.HTTPS_PROXY,
    readKeychainToken: (name) => readMachineCredential(name, {
      readKeychain: (value) => readMacOSKeychainCredential(value, { service: keychainService }),
      configDirectory,
      subsystem: "dreambau-evidence"
    }),
    fetch,
    env: process.env,
    runCommand: (command, args) => spawn(command, args),
    gh: (args, input) => spawn("gh", args, input),
    readChunk: readFileChunk,
    fileSize: (path) => statSync(path).size,
    write: (value) => process.stdout.write(value),
    writeError: (value) => process.stderr.write(value)
  });
}

if (
  process.argv[1]
  && realpathSync(fileURLToPath(import.meta.url)) === realpathSync(process.argv[1])
) void main();
