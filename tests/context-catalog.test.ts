import { execFileSync } from "node:child_process";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";

it("keeps measured rows across copies and symlinks, with no private paths or source text", () => {
  const home = mkdtempSync(join(tmpdir(), "studio-catalog-"));
  try {
    // Character counts provide deterministic traversal coverage without model downloads.
    writeFileSync(
      join(home, "tiktoken.py"),
      "def get_encoding(name):\n    return type('Encoder', (), {'encode_ordinary': staticmethod(list)})()\n",
    );
    const dirs = [".agents", ".codex", ".claude"].map((v) =>
      join(home, v, "skills"),
    );
    for (const dir of dirs) mkdirSync(join(dir, "test"), { recursive: true });
    const files = dirs.map((dir) => join(dir, "test", "SKILL.md"));
    for (const file of files.slice(0, 2)) writeFileSync(file, "private text");
    symlinkSync(files[1], files[2]);
    for (const ids of [[1], [0, 1], [1, 2]]) {
      const lines = ids
        .map((i) => "- test: (file: r" + i + "/test/SKILL.md)\n")
        .join("");
      const roots = dirs
        .map((v, i) => "- `r" + i + "` = `" + v + "`")
        .join("\n");
      const text =
        "<skills_instructions>\n" +
        roots +
        "\n### Available skills\n" +
        lines +
        "</skills_instructions>";
      const log = join(home, "log.jsonl");
      writeFileSync(
        log,
        JSON.stringify({ payload: { role: "developer", content: [{ text }] } }),
      );
      const out = join(home, ids.join("-") + ".json");
      execFileSync(
        "python3",
        ["src/client/studio/catalog.py", "--session", log, "--out", out],
        {
          env: { ...process.env, HOME: home, PYTHONPATH: home },
        },
      );
      const result = readFileSync(out, "utf8");
      expect(result).not.toContain(home);
      expect(result).not.toContain("private text");
      expect(JSON.parse(result).skills).toEqual([
        expect.objectContaining({ name: "test", start: lines.length }),
      ]);
    }
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});
