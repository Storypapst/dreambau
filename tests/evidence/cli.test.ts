import type { AddressInfo } from "node:net";
import type { Server } from "node:http";
import { createHash } from "node:crypto";
import { mkdtempSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { loadEvidenceConfig } from "../../src/evidence/config.js";
import { commentMarker } from "../../src/evidence/cli/comment.js";
import {
  captionFromFilename,
  contentTypeFor,
  detectKind,
  positionals,
  readFileChunk,
  runEvidenceCommand,
  type CliDependencies
} from "../../src/evidence/cli/index.js";
import { createProcessor } from "../../src/evidence/processing.js";
import { createEvidenceApp } from "../../src/evidence/server/app.js";
import { MemoryObjectStore } from "../../src/evidence/storage.js";
import { createEvidenceStore, type EvidenceStore } from "../../src/evidence/store.js";
import { makePng } from "./fixtures.js";

const token = "evidence-cli-token";
const headSha = "1111111111111111111111111111111111111111";

let server: Server;
let store: EvidenceStore;
let workingDirectory: string;
let comments: Array<{ id: number; body: string }>;
let stdout: string[];
let stderr: string[];

const listPullRequests = JSON.stringify([
  { number: 42, url: "https://github.com/OpenResilienceInitiative/ORISO-E2E/pull/42", state: "OPEN", headRefOid: headSha }
]);

function startGateway(): Promise<string> {
  store = createEvidenceStore(
    path.join(mkdtempSync(path.join(tmpdir(), "evidence-cli-")), "evidence.sqlite"),
    { publicBaseUrl: "https://evidence.dreambau.com" }
  );
  const objectStore = new MemoryObjectStore();
  let publicIds = 0;
  const { app } = createEvidenceApp({
    config: loadEvidenceConfig({ EVIDENCE_PUBLIC_BASE_URL: "https://evidence.dreambau.com" }),
    store,
    objectStore,
    processor: createProcessor({ store, objectStore, now: () => new Date("2026-07-22T09:00:00.000Z") }),
    createPublicId: () => { publicIds += 1; return String(publicIds).padStart(32, "a"); },
    machineIdentities: [{
      id: "evidence-m4-oriso",
      tokenHash: createHash("sha256").update(token).digest("hex"),
      projects: ["oriso"],
      environments: ["pre-dev", "dev"],
      actions: ["evidence:upload", "evidence:publish", "evidence:read", "evidence:archive"],
      expiresAt: "2027-01-01T00:00:00.000Z",
      revokedAt: null
    }]
  });
  return new Promise((resolve) => {
    server = app.listen(0, "127.0.0.1", () => {
      resolve(`http://127.0.0.1:${(server.address() as AddressInfo).port}/api/v1`);
    });
  });
}

function dependencies(baseUrl: string, overrides: Partial<CliDependencies> = {}): CliDependencies {
  return {
    baseUrl,
    publicBaseUrl: "https://evidence.dreambau.com",
    identity: "evidence-m4-oriso",
    readKeychainToken: () => token,
    fetch,
    runCommand: (command, args) => {
      if (command === "git" && args[1] === "HEAD") return { code: 0, stdout: `${headSha}\n`, stderr: "" };
      if (command === "git") return { code: 0, stdout: "feat/pr-evidence\n", stderr: "" };
      if (command === "gh" && args[0] === "api" && args[1] === "repos/{owner}/{repo}") {
        return { code: 0, stdout: "OpenResilienceInitiative/ORISO-E2E\n", stderr: "" };
      }
      if (command === "gh" && args[0] === "api" && args[1]?.includes("/pulls")) return { code: 0, stdout: listPullRequests, stderr: "" };
      if (command === "gh" && args[0] === "auth") return { code: 0, stdout: "signed in\n", stderr: "" };
      return { code: 1, stdout: "", stderr: "unexpected" };
    },
    gh: (args, input) => {
      if (args[1] === "--paginate") {
        return {
          code: 0,
          stdout: comments
            .map((comment) => JSON.stringify({ ...comment, html_url: `https://github.com/a/b#issuecomment-${comment.id}` }))
            .join("\n"),
          stderr: ""
        };
      }
      const body = JSON.parse(String(input)).body as string;
      const method = args[args.indexOf("--method") + 1];
      if (method === "POST") {
        const created = { id: comments.length + 1, body };
        comments.push(created);
        return { code: 0, stdout: JSON.stringify({ ...created, html_url: `https://github.com/a/b#issuecomment-${created.id}` }), stderr: "" };
      }
      const id = Number(args.find((argument) => argument.includes("/comments/"))?.split("/").pop());
      const existing = comments.find((comment) => comment.id === id)!;
      existing.body = body;
      return { code: 0, stdout: JSON.stringify({ ...existing, html_url: `https://github.com/a/b#issuecomment-${id}` }), stderr: "" };
    },
    readChunk: readFileChunk,
    fileSize: (filePath) => statSync(filePath).size,
    write: (value) => { stdout.push(value); },
    writeError: (value) => { stderr.push(value); },
    ...overrides
  };
}

function writeScreenshot(name = "redirect.png", bytes = makePng()) {
  const filePath = path.join(workingDirectory, name);
  writeFileSync(filePath, bytes);
  return filePath;
}

const uploadArgs = (filePath: string, extra: string[] = []) => [
  "upload", filePath,
  "--project", "oriso",
  "--environment", "pre-dev",
  "--result", "PASS",
  "--source", "codex",
  "--title", "Invitation redirect verified",
  "--caption", "Redirect and landing page validated",
  ...extra
];

let baseUrl: string;

beforeEach(async () => {
  baseUrl = await startGateway();
  workingDirectory = mkdtempSync(path.join(tmpdir(), "evidence-cli-files-"));
  comments = [];
  stdout = [];
  stderr = [];
});

afterEach(async () => {
  await new Promise((resolve) => server.close(resolve));
  store.close();
});

describe("argument parsing", () => {
  it("separates positionals from options", () => {
    expect(positionals(uploadArgs("/tmp/a.png", ["--publish"]))).toEqual(["upload", "/tmp/a.png"]);
  });

  it("refuses an unknown option instead of ignoring it", () => {
    expect(() => positionals(["upload", "a.png", "--unknown", "x"])).toThrow(/unknown option/);
  });

  it("derives the evidence kind and content type from the filename", () => {
    expect(detectKind("redirect.png")).toBe("screenshot");
    expect(detectKind("flow.mp4")).toBe("video");
    expect(detectKind("run.log")).toBe("log");
    expect(detectKind("playwright-report.zip")).toBe("playwright-report");
    expect(detectKind("trace.zip")).toBe("trace");
    expect(contentTypeFor("redirect.PNG")).toBe("image/png");
    expect(contentTypeFor("unknown.bin")).toBe("application/octet-stream");
  });
});

describe("upload and publish", () => {
  it("uploads a screenshot, publishes it and writes the pull request comment", async () => {
    const filePath = writeScreenshot();
    const code = await runEvidenceCommand(uploadArgs(filePath, ["--publish"]), dependencies(baseUrl));

    expect(code).toBe(0);
    expect(comments).toHaveLength(1);
    const body = comments[0].body;
    expect(body).toContain("## Verification evidence");
    expect(body).toContain("| PASS | Pre-Dev | `1111111` | Codex |");
    expect(body).toMatch(/!\[Redirect and landing page validated\]\(https:\/\/evidence\.dreambau\.com\/e\//);
    expect(stdout.join("")).toContain("https://github.com/a/b#issuecomment-1");

    const [run] = store.listRuns({ state: "published" });
    expect(run.githubCommentUrl).toBe("https://github.com/a/b#issuecomment-1");
  });

  it("updates the same comment when the run is published again", async () => {
    const filePath = writeScreenshot();
    await runEvidenceCommand(uploadArgs(filePath, ["--publish"]), dependencies(baseUrl));
    const [run] = store.listRuns({ state: "published" });

    stdout = [];
    const code = await runEvidenceCommand(["publish", run.id], dependencies(baseUrl));
    expect(code).toBe(0);
    expect(comments).toHaveLength(1);
    expect(comments[0].body).toContain(commentMarker(run.id));
    expect(stderr.join("")).toContain("updated the evidence comment");
  });

  it("adds a second comment for a different run on the same pull request", async () => {
    await runEvidenceCommand(uploadArgs(writeScreenshot("first.png"), ["--publish"]), dependencies(baseUrl));
    await runEvidenceCommand(
      uploadArgs(writeScreenshot("second.png", makePng({ text: "second" })), ["--publish"]),
      dependencies(baseUrl)
    );
    expect(comments).toHaveLength(2);
    expect(comments[0].body).not.toBe(comments[1].body);
  });

  it("uploads without publishing and prints the run id", async () => {
    const code = await runEvidenceCommand(uploadArgs(writeScreenshot()), dependencies(baseUrl));
    expect(code).toBe(0);
    expect(comments).toHaveLength(0);
    expect(store.listRuns({ state: "processing" })).toHaveLength(1);
    expect(stderr.join("")).toContain("publish with: dreambau-evidence publish");
  });
});

describe("refusals", () => {
  it("stops when the branch has no open pull request", async () => {
    const noPullRequests = dependencies(baseUrl, {
      runCommand: (command, args) => {
        if (command === "gh" && args[0] === "api" && args[1]?.includes("/pulls")) return { code: 0, stdout: "[]", stderr: "" };
        return dependencies(baseUrl).runCommand(command, args);
      }
    });
    const code = await runEvidenceCommand(uploadArgs(writeScreenshot(), ["--publish"]), noPullRequests);
    expect(code).toBe(1);
    expect(stderr.join("")).toContain("--draft");
    expect(store.listRuns()).toHaveLength(0);
  });

  it("keeps a draft upload private when no pull request exists", async () => {
    const noPullRequests = dependencies(baseUrl, {
      runCommand: (command, args) => {
        if (command === "gh" && args[0] === "api" && args[1]?.includes("/pulls")) return { code: 0, stdout: "[]", stderr: "" };
        return dependencies(baseUrl).runCommand(command, args);
      }
    });
    const code = await runEvidenceCommand(uploadArgs(writeScreenshot(), ["--draft"]), noPullRequests);
    expect(code).toBe(0);
    expect(comments).toHaveLength(0);
    expect(store.listRuns()[0].pullRequestNumber).toBeNull();
    expect(store.listFiles(store.listRuns()[0].id)[0].publicUrl).toBeNull();
  });

  it("refuses to upload against a pull request whose head has moved on", async () => {
    const moved = dependencies(baseUrl, {
      runCommand: (command, args) => {
        if (command === "gh" && args[0] === "api" && args[1]?.includes("/pulls")) {
          return {
            code: 0,
            stdout: JSON.stringify([{ number: 42, url: "u", state: "OPEN", headRefOid: "2".repeat(40) }]),
            stderr: ""
          };
        }
        return dependencies(baseUrl).runCommand(command, args);
      }
    });
    const code = await runEvidenceCommand(uploadArgs(writeScreenshot(), ["--publish"]), moved);
    expect(code).toBe(1);
    expect(stderr.join("")).toContain("--allow-older-commit");
  });

  it("reports a quarantined file and writes no comment", async () => {
    const logPath = path.join(workingDirectory, "run.log");
    writeFileSync(logPath, "start\n-----BEGIN OPENSSH PRIVATE KEY-----\n");
    const code = await runEvidenceCommand([
      "upload", logPath, "--project", "oriso", "--environment", "pre-dev",
      "--result", "PASS", "--source", "codex", "--title", "Run log", "--publish"
    ], dependencies(baseUrl));

    expect(code).toBe(1);
    expect(stderr.join("")).toContain("quarantined");
    expect(comments).toHaveLength(0);
    expect(store.listRuns()[0].state).toBe("quarantined");
  });

  it("leaves the run unpublished when GitHub refuses the comment", async () => {
    const failingGitHub = dependencies(baseUrl, {
      gh: (args) => args[1] === "--paginate"
        ? { code: 0, stdout: "", stderr: "" }
        : { code: 1, stdout: "", stderr: "HTTP 403: Resource not accessible" }
    });
    const code = await runEvidenceCommand(uploadArgs(writeScreenshot(), ["--publish"]), failingGitHub);

    expect(code).toBe(1);
    expect(stderr.join("")).toContain("GitHub rejected the evidence comment");
    const [run] = store.listRuns();
    expect(run.state).not.toBe("published");
    expect(run.githubCommentUrl).toBeNull();
    // No public address exists for a run that never made it onto the PR.
    expect(store.listFiles(run.id).every((file) => file.publicUrl === null)).toBe(true);
  });

  it("publishes on a retry after GitHub recovers", async () => {
    const failingGitHub = dependencies(baseUrl, {
      gh: (args) => args[1] === "--paginate"
        ? { code: 0, stdout: "", stderr: "" }
        : { code: 1, stdout: "", stderr: "HTTP 403" }
    });
    await runEvidenceCommand(uploadArgs(writeScreenshot(), ["--publish"]), failingGitHub);
    const [run] = store.listRuns();

    const code = await runEvidenceCommand(["publish", run.id], dependencies(baseUrl));
    expect(code).toBe(0);
    expect(comments).toHaveLength(1);
    expect(store.getRun(run.id)?.state).toBe("published");
    expect(store.listFiles(run.id)[0].publicUrl).toContain("/e/");
  });

  it("explains a missing token instead of contacting the gateway", async () => {
    const code = await runEvidenceCommand(
      uploadArgs(writeScreenshot()),
      dependencies(baseUrl, { readKeychainToken: () => "" })
    );
    expect(code).toBe(1);
    expect(stderr.join("")).toContain("Keychain token missing");
  });

  it("explains a rejected token", async () => {
    const code = await runEvidenceCommand(
      uploadArgs(writeScreenshot()),
      dependencies(baseUrl, { readKeychainToken: () => "wrong-token" })
    );
    expect(code).toBe(1);
    expect(stderr.join("")).toContain("token was rejected");
  });

  it("names the missing options rather than failing obscurely", async () => {
    const code = await runEvidenceCommand(["upload", writeScreenshot()], dependencies(baseUrl));
    expect(code).toBe(1);
    expect(stderr.join("")).toContain("invalid options");
  });
});

describe("status, archive and doctor", () => {
  it("shows a run with its files and findings", async () => {
    await runEvidenceCommand(uploadArgs(writeScreenshot(), ["--publish"]), dependencies(baseUrl));
    const [run] = store.listRuns({ state: "published" });
    stdout = [];
    await runEvidenceCommand(["status", run.id], dependencies(baseUrl));
    const parsed = JSON.parse(stdout.join(""));
    expect(parsed).toMatchObject({ id: run.id, state: "published" });
    expect(parsed.files).toHaveLength(1);
  });

  it("archives a run and reports the new state", async () => {
    await runEvidenceCommand(uploadArgs(writeScreenshot(), ["--publish"]), dependencies(baseUrl));
    const [run] = store.listRuns({ state: "published" });
    stdout = [];
    await runEvidenceCommand(["archive", run.id], dependencies(baseUrl));
    expect(stdout.join("").trim()).toBe("archived");
    expect(store.listFiles(run.id)[0].publicUrl).toBeNull();
  });

  it("checks the local prerequisites without needing a run", async () => {
    const code = await runEvidenceCommand(["doctor"], dependencies(baseUrl));
    expect(code).toBe(0);
    const report = stdout.join("");
    expect(report).toContain("git repository");
    expect(report).toContain("gh authentication");
    expect(report).toContain("keychain token");
  });

  it("watches a folder, uploads a finished recording and publishes it", async () => {
    writeScreenshot("recording-still.png");
    const code = await runEvidenceCommand([
      "watch", workingDirectory,
      "--project", "oriso", "--environment", "pre-dev",
      "--result", "PASS", "--source", "obs",
      "--title", "Session recording",
      "--stable-seconds", "0",
      "--once"
    ], dependencies(baseUrl));

    expect(code).toBe(0);
    // It announces what it is about to attach before uploading anything.
    expect(stderr.join("")).toContain("pull request #42");
    expect(stderr.join("")).toContain("OpenResilienceInitiative/ORISO-E2E");
    const [run] = store.listRuns({ state: "published" });
    expect(run.title).toContain("recording-still.png");
    expect(comments).toHaveLength(1);
  }, 30_000);

  it("refuses to watch without a pull request unless it is a draft", async () => {
    const noPullRequests = dependencies(baseUrl, {
      runCommand: (command, args) => {
        if (command === "gh" && args[0] === "api" && args[1]?.includes("/pulls")) return { code: 0, stdout: "[]", stderr: "" };
        return dependencies(baseUrl).runCommand(command, args);
      }
    });
    writeScreenshot("recording-still.png");
    const code = await runEvidenceCommand([
      "watch", workingDirectory, "--project", "oriso", "--environment", "pre-dev",
      "--result", "PASS", "--source", "obs", "--once"
    ], noPullRequests);
    expect(code).toBe(1);
    expect(stderr.join("")).toContain("--draft");
    expect(store.listRuns()).toHaveLength(0);
  });
});

describe("token handling", () => {
  it("never puts the token into an argument list", async () => {
    const gh = vi.fn(dependencies(baseUrl).gh);
    await runEvidenceCommand(uploadArgs(writeScreenshot(), ["--publish"]), dependencies(baseUrl, { gh }));
    for (const [args] of gh.mock.calls) {
      expect(args.join(" ")).not.toContain(token);
    }
  });
});

describe("findings raised by review", () => {
  it("rejects a --pr value that is not a number", async () => {
    const code = await runEvidenceCommand(
      uploadArgs(writeScreenshot(), ["--pr", "abc"]),
      dependencies(baseUrl)
    );
    expect(code).toBe(1);
    expect(stderr.join("")).toContain('--pr expects a pull request number, got "abc"');
  });

  it("reports an unreachable gateway in doctor instead of passing", async () => {
    const unreachable = dependencies("http://127.0.0.1:1/api/v1");
    const code = await runEvidenceCommand(["doctor"], unreachable);
    expect(code).toBe(1);
    expect(stdout.join("")).toMatch(/fail gateway|fail {2}gateway/);
  });

  it("reports a reachable gateway in doctor", async () => {
    const code = await runEvidenceCommand(["doctor"], dependencies(baseUrl));
    expect(code).toBe(0);
    expect(stdout.join("")).toContain("reachable");
  });

  it("fails doctor on an empty keychain entry rather than staying silent", async () => {
    const code = await runEvidenceCommand(
      ["doctor"],
      dependencies(baseUrl, { readKeychainToken: () => "" })
    );
    expect(code).toBe(1);
    expect(stdout.join("")).toContain("empty entry");
  });

  it("explains a gateway that answers with something other than JSON", async () => {
    const htmlFetch: typeof fetch = async () =>
      new Response("<html>gateway error</html>", { status: 502, headers: { "content-type": "text/html" } });
    const code = await runEvidenceCommand(
      uploadArgs(writeScreenshot()),
      dependencies(baseUrl, { fetch: htmlFetch })
    );
    expect(code).toBe(1);
    expect(stderr.join("")).toContain("non-JSON body");
  });
});

describe("who tested and with which accounts", () => {
  it("records --tested-by and every --account as display name and role", async () => {
    const code = await runEvidenceCommand(uploadArgs(writeScreenshot(), [
      "--tested-by", "QA Dev: Live-Chat",
      "--account", "marge.simpson=Beratende",
      "--account", "robbe_aven=Ratsuchende"
    ]), dependencies(baseUrl, { env: {} }));
    expect(code).toBe(0);
    const [run] = store.listRuns({ state: "processing" });
    expect(run.testedBy).toBe("QA Dev: Live-Chat");
    expect(run.testAccounts).toEqual([
      { displayName: "marge.simpson", role: "Beratende" },
      { displayName: "robbe_aven", role: "Ratsuchende" }
    ]);
  });

  it("falls back to EVIDENCE_TESTED_BY, then to the cloud session, then to the GitHub workflow", async () => {
    const cases: Array<[Record<string, string>, string]> = [
      [{ EVIDENCE_TESTED_BY: "Frank", CLAUDE_CODE_REMOTE_SESSION_ID: "session_abc" }, "Frank"],
      [{ CLAUDE_CODE_REMOTE_SESSION_ID: "session_012oHuLzNsrEvoLLBX2mydy4" }, "Claude cloud session …BX2mydy4"],
      [{ EVIDENCE_TESTED_BY: "Frank" }, "Frank"],
      [{ GITHUB_ACTIONS: "true", GITHUB_WORKFLOW: "nightly-visual-smoke", GITHUB_RUN_ID: "77" }, "GitHub Actions nightly-visual-smoke run 77"]
    ];
    for (const [env, expected] of cases) {
      store.close();
      await new Promise((resolve) => server.close(resolve));
      baseUrl = await startGateway();
      await runEvidenceCommand(uploadArgs(writeScreenshot()), dependencies(baseUrl, { env }));
      expect(store.listRuns({ state: "processing" })[0].testedBy, JSON.stringify(env)).toBe(expected);
    }
  });

  it("falls back to EVIDENCE_TESTED_BY when --tested-by is empty", async () => {
    await runEvidenceCommand(uploadArgs(writeScreenshot(), ["--tested-by", ""]), dependencies(baseUrl, { env: { EVIDENCE_TESTED_BY: "Frank" } }));
    expect(store.listRuns({ state: "processing" })[0].testedBy).toBe("Frank");
  });

  it("shortens a long workflow name instead of failing the upload", async () => {
    const env = { GITHUB_ACTIONS: "true", GITHUB_WORKFLOW: "w".repeat(200), GITHUB_RUN_ID: "1" };
    expect(await runEvidenceCommand(uploadArgs(writeScreenshot()), dependencies(baseUrl, { env }))).toBe(0);
    const label = store.listRuns({ state: "processing" })[0].testedBy!;
    expect(label).toHaveLength(160);
    expect(label.endsWith(" run 1")).toBe(true);
  });

  it("refuses an e-mail address in an account before contacting the gateway", async () => {
    const fetchSpy = vi.fn(fetch);
    expect(await runEvidenceCommand(uploadArgs(writeScreenshot(), ["--account", "marge@example.org=Beratende"]), dependencies(baseUrl, { env: {}, fetch: fetchSpy }))).toBe(1);
    expect(stderr.join("")).toContain("never an e-mail address");
    expect(stderr.join("")).not.toContain("marge@example.org");
    expect(store.listRuns({ state: "processing" })).toHaveLength(0);
  });

  it("sends no context keys when there is no context, so an older gateway still accepts the run", async () => {
    const bodies: string[] = [];
    const recordingFetch: typeof fetch = async (input, init) => {
      if (String(input).endsWith("/runs") && init?.method === "POST") bodies.push(String(init.body));
      return fetch(input, init);
    };
    await runEvidenceCommand(uploadArgs(writeScreenshot()), dependencies(baseUrl, { env: {}, fetch: recordingFetch }));
    expect(bodies).toHaveLength(1);
    expect(bodies[0]).not.toContain("testedBy");
    expect(bodies[0]).not.toContain("testAccounts");
  });

  it("refuses --account without a value and never echoes a rejected value", async () => {
    expect(await runEvidenceCommand([...uploadArgs(writeScreenshot()), "--account"], dependencies(baseUrl, { env: {} }))).toBe(1);
    expect(stderr.join("")).toContain("--account needs a value");
    stderr = [];
    expect(await runEvidenceCommand(uploadArgs(writeScreenshot(), ["--account", "user:secretpw"]), dependencies(baseUrl, { env: {} }))).toBe(1);
    expect(stderr.join("")).not.toContain("secretpw");
  });

  it("refuses an account without a role instead of guessing one", async () => {
    await expect(runEvidenceCommand(uploadArgs(writeScreenshot(), ["--account", "marge.simpson"]), dependencies(baseUrl, { env: {} })))
      .resolves.toBe(1);
    expect(stderr.join("")).toContain("--account expects <display name>=<role>");
  });
});

describe("tickets", () => {
  it("records every --ticket on the run", async () => {
    await runEvidenceCommand(uploadArgs(writeScreenshot(), ["--ticket", "FE#2883", "--ticket", "US#1892"]), dependencies(baseUrl, { env: {} }));
    expect(store.listRuns({ state: "processing" })[0].tickets).toEqual(["FE#2883", "US#1892"]);
  });

  it("refuses an eleventh ticket before uploading", async () => {
    const args = Array.from({ length: 11 }, (_, index) => ["--ticket", `FE#${index + 1}`]).flat();
    expect(await runEvidenceCommand(uploadArgs(writeScreenshot(), args), dependencies(baseUrl, { env: {} }))).toBe(1);
    expect(stderr.join("")).toContain("at most 10 tickets");
    expect(store.listRuns({ state: "processing" })).toHaveLength(0);
  });
});

describe("qa: one call for a QA-internal session", () => {
  const qaArgs = (files: string[], extra: string[] = []) => [
    "qa", ...files,
    "--title", "Live-Chat & Anklopfen",
    "--result", "FAIL",
    "--ticket", "FE#2883", "--ticket", "US#1903",
    "--account", "marge.simpson-trail.ist=Beratende",
    "--account", "robbe_aven_9676=Ratsuchende",
    ...extra
  ];
  const noPullRequest = (overrides: Partial<CliDependencies> = {}) => dependencies(baseUrl, {
    env: { CLAUDE_CODE_REMOTE_SESSION_ID: "session_012oHuLzNsrEvoLLBX2mydy4" },
    now: () => new Date("2026-12-10T20:34:00.000Z"),
    runCommand: (command, args) => {
      if (command === "gh" && args[1]?.includes("/pulls")) return { code: 0, stdout: "[]", stderr: "" };
      return dependencies(baseUrl).runCommand(command, args);
    },
    ...overrides
  });

  it("dates the title, defaults to ORISO on Dev, and records tester, accounts and tickets", async () => {
    const code = await runEvidenceCommand(qaArgs([writeScreenshot("01-fe2883-call-start.png")], ["--tested-by", "[Arbeit] QA Dev: Live-Chat"]), noPullRequest());
    expect(code).toBe(0);
    const [run] = store.listRuns({ state: "processing" });
    expect(run).toMatchObject({
      project: "oriso", environment: "dev", source: "claude", result: "FAIL", pullRequestNumber: null,
      title: "QA Dev 10 Dec 2026: Live-Chat & Anklopfen",
      testedBy: "[Arbeit] QA Dev: Live-Chat",
      tickets: ["FE#2883", "US#1903"],
      testAccounts: [{ displayName: "marge.simpson-trail.ist", role: "Beratende" }, { displayName: "robbe_aven_9676", role: "Ratsuchende" }]
    });
    expect(store.listFiles(run.id)[0].caption).toBe("01 fe2883 call start");
    expect(stderr.join("")).toContain("Testmails");
  });

  it("refuses a QA upload that does not say which accounts or tickets it covers", async () => {
    const withoutAccounts = qaArgs([writeScreenshot()]).filter((value, index, all) => value !== "--account" && all[index - 1] !== "--account");
    expect(await runEvidenceCommand(withoutAccounts, noPullRequest())).toBe(1);
    expect(stderr.join("")).toContain("--account");
    stderr = [];
    const withoutTickets = qaArgs([writeScreenshot()]).filter((value, index, all) => value !== "--ticket" && all[index - 1] !== "--ticket");
    expect(await runEvidenceCommand(withoutTickets, noPullRequest())).toBe(1);
    expect(stderr.join("")).toContain("--ticket");
  });

  it("refuses when nobody is named as the tester, even inside a cloud session", async () => {
    expect(await runEvidenceCommand(qaArgs([writeScreenshot()]), noPullRequest())).toBe(1);
    expect(stderr.join("")).toContain("--tested-by");
  });

  it("does not attach the run to the branch's open pull request", async () => {
    const code = await runEvidenceCommand(qaArgs([writeScreenshot()], ["--tested-by", "Frank"]), dependencies(baseUrl, { env: {} }));
    expect(code).toBe(0);
    expect(store.listRuns({ state: "processing" })[0].pullRequestNumber).toBeNull();
    expect(stderr.join("")).toContain("the run is private");
  });

  it("keeps @ and : out of a caption taken from a file name", () => {
    expect(captionFromFilename("/tmp/login-marge@trail.ist:ok.png")).toBe("login marge trail.ist ok");
    expect(captionFromFilename("01-fe2883_call-start.png")).toBe("01 fe2883 call start");
  });

  it("explains a title that is too long once the date is added, and a wrong environment", async () => {
    const longTitle = qaArgs([writeScreenshot()], ["--tested-by", "Frank"]).map((value, index, all) => all[index - 1] === "--title" ? "x".repeat(190) : value);
    expect(await runEvidenceCommand(longTitle, noPullRequest())).toBe(1);
    expect(stderr.join("")).toMatch(/--title is too long: "QA Dev 10 Dec 2026: " is added, which leaves \d+ characters/);
    expect(await runEvidenceCommand(qaArgs([writeScreenshot()], ["--tested-by", "Frank", "--environment", "staging"]), noPullRequest())).toBe(1);
    expect(stderr.join("")).toContain("--environment must be one of local, pre-dev, dev, production-test");
  });

  it("writes September as Sep in the title", async () => {
    await runEvidenceCommand(qaArgs([writeScreenshot()], ["--tested-by", "Frank"]), noPullRequest({ now: () => new Date("2026-09-10T10:00:00.000Z") }));
    expect(store.listRuns({ state: "processing" })[0].title).toBe("QA Dev 10 Sep 2026: Live-Chat & Anklopfen");
  });
});

describe("ticket per screenshot from its file name", () => {
  it("tags a file whose name carries one of the run's tickets", async () => {
    const code = await runEvidenceCommand(uploadArgs(writeScreenshot("01-fe2883-call-start.png"), ["--ticket", "FE#2883", "--ticket", "US#1892"]), dependencies(baseUrl, { env: {} }));
    expect(code).toBe(0);
    await runEvidenceCommand(uploadArgs(writeScreenshot("us-1892_queue.png", makePng({ text: "q" })), ["--ticket", "FE#2883", "--ticket", "US#1892"]), dependencies(baseUrl, { env: {} }));
    await runEvidenceCommand(uploadArgs(writeScreenshot("overview.png", makePng({ text: "o" })), ["--ticket", "FE#2883"]), dependencies(baseUrl, { env: {} }));
    const tags = store.listRuns({ state: "processing" }).flatMap((item) => store.listFiles(item.id).map((one) => [one.filename, one.ticket ?? null]));
    expect(Object.fromEntries(tags)).toEqual({ "01-fe2883-call-start.png": "FE#2883", "us-1892_queue.png": "US#1892", "overview.png": null });
  });
});

describe("file tickets against an older gateway", () => {
  it("uploads the file untagged when the gateway refuses the ticket key", async () => {
    const olderFetch: typeof fetch = async (input, init) => {
      if (String(input).endsWith("/files/init") && String(init?.body).includes('"ticket"')) {
        return new Response(JSON.stringify({ error: "invalid_file", fieldErrors: {} }), { status: 400, headers: { "content-type": "application/json" } });
      }
      return fetch(input, init);
    };
    const code = await runEvidenceCommand(uploadArgs(writeScreenshot("fe2883-call.png"), ["--ticket", "FE#2883"]), dependencies(baseUrl, { env: {}, fetch: olderFetch }));
    expect(code).toBe(0);
    expect(stderr.join("")).toContain("does not store file tickets yet");
    const [run] = store.listRuns({ state: "processing" });
    expect(store.listFiles(run.id)[0].ticket).toBeUndefined();
  });
});
