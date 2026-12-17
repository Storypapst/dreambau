import { describe, it, expect, vi } from "vitest";
import { confirmedRelease, readSecurityRegister } from "../src/server/security-register.js";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";

const tag = "v2.0.21";
const sha = "a".repeat(40);
const release = {
  tag_name: tag,
  html_url: "https://github.com/OpenResilienceInitiative/ORISO-Helm/releases/tag/" + tag,
  draft: false,
  prerelease: false,
  published_at: "2026-01-02T00:00:00Z",
};

describe("Security report", () => {
  it("only attributes a release to a published tag containing the merged fix", async () => {
    for (const [published, merged, status, base, expected] of [
      [true, true, "ahead", sha, tag],
      [true, true, "identical", sha, tag],
      [true, false, "ahead", sha, undefined],
      [false, true, "ahead", sha, undefined],
      [true, true, "behind", sha, undefined],
      [true, true, "ahead", "b".repeat(40), undefined],
    ] as const) {
      const fetcher = vi.fn(async (url: string | Request | URL) =>
        Response.json(
          String(url).includes("/releases/")
            ? { ...release, draft: !published }
            : String(url).includes("/pulls/")
              ? { merged, merge_commit_sha: sha }
              : { status, merge_base_commit: { sha: base } },
        ),
      );
      expect(await confirmedRelease(tag, fetcher)).toBe(expected);
    }
    const blocked = vi.fn(async () => new Response(null, { status: 403 }));
    expect(await confirmedRelease("../x", blocked)).toBeUndefined();
    expect(blocked).not.toHaveBeenCalled();
    expect(await confirmedRelease(tag, blocked)).toBeUndefined();
  });
  it("rejects malformed or duplicate evidence and drops unknown metadata", async () => {
    const dir = mkdtempSync(join(tmpdir(), "report-"));
    const path = join(dir, "input");
    const entry = {
      id: "S01",
      ticket: 752,
      image: "synapse",
      package: "libxml2",
      previous: "1",
      current: "2",
      open: true,
      advisory: "CVE-2026-6653",
      scanned: "2026-12-16T12:27:18Z",
    };
    try {
      expect((await readSecurityRegister("")).state).toBe("disabled");
      for (const rows of [
        [],
        [entry, entry],
        [entry, { ...entry, id: "S02" }],
        [{ ...entry, image: "unknown" }],
      ]) {
        writeFileSync(path, JSON.stringify({ rows }));
        expect(await readSecurityRegister(path)).toEqual({ state: "invalid" });
      }
      writeFileSync(path, JSON.stringify({ rows: [{ ...entry, private: "private" }] }));
      expect(await readSecurityRegister(path)).toEqual({ state: "ready", rows: [entry] });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
