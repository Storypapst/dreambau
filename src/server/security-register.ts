import { readFile, stat } from "node:fs/promises";
import { z } from "zod";

// Project-owned, read-only inventory. Never serve raw scanner output, URLs or arbitrary fields.
const version = z.string().regex(/^[A-Za-z0-9._+:~-]{1,120}$/);
const row = z.object({
  id: z.string().regex(/^[A-Z]\d{2,5}$/),
  image: z.enum(["synapse", "zookeeper", "infisical", "controller"]),
  ticket: z.number().int().positive().safe(),
  package: version,
  advisory: z.string().regex(/^CVE-\d{4}-\d{4,}$/),
  current: z.union([version, z.literal("nicht enthalten")]),
  previous: version,
  open: z.boolean(),
  scanned: z.iso.datetime({ offset: true }),
});

export type Finding = z.infer<typeof row>;
export async function readSecurityRegister(file = process.env.ORISO_SECURITY_REGISTER) {
  if (!file) return { state: "disabled" as const };
  try {
    const info = await stat(file);
    if (!info.isFile() || info.size > 2_000_000) throw Error();
    const { rows, release } = z
      .object({ release: z.unknown().optional(), rows: z.array(row).min(1).max(2000) })
      .parse(JSON.parse(await readFile(file, "utf8")));
    if (
      new Set(rows.map((r) => r.id)).size !== rows.length ||
      new Set(rows.map((r) => [r.image, r.package, r.advisory].join("/"))).size !== rows.length
    )
      throw Error();
    const verified = await confirmedRelease(release);
    return { state: "ready" as const, rows, ...(verified ? { release: verified } : {}) };
  } catch {
    return { state: "invalid" as const };
  }
}

// A planning label or a published tag alone does not establish inclusion.
export async function confirmedRelease(candidate: unknown, fetcher = fetch) {
  if (typeof candidate !== "string" || !/^v\d{1,5}\.\d{1,5}\.\d{1,5}$/.test(candidate)) return;
  const signal = AbortSignal.timeout(2500);
  const repo = "OpenResilienceInitiative/ORISO-Helm";
  async function get(path: string) {
    const response = await fetcher("https://api.github.com/repos/" + repo + "/" + path, {
      signal,
      redirect: "error",
    });
    if (!response.ok) throw Error();
    return response.json();
  }
  try {
    const [release, pull] = await Promise.all([get("releases/tags/" + candidate), get("pulls/755")]);
    if (
      release.tag_name !== candidate ||
      release.draft !== false ||
      release.prerelease !== false ||
      !release.published_at ||
      release.html_url !== "https://github.com/" + repo + "/releases/tag/" + candidate ||
      pull.merged !== true ||
      typeof pull.merge_commit_sha !== "string" ||
      !/^[a-f0-9]{40}$/.test(pull.merge_commit_sha)
    )
      return;
    const comparison = await get("compare/" + pull.merge_commit_sha + "..." + candidate + "?per_page=1");
    if (
      ["ahead", "identical"].includes(comparison.status) &&
      comparison.merge_base_commit?.sha === pull.merge_commit_sha
    )
      return candidate;
  } catch {
    /* Leave the field blank if GitHub is unavailable or the release cannot be proven. */
  }
}
