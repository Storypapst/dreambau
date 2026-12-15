"""Build a private metadata snapshot. No prompts, paths or source text in output."""
import argparse
import collections
import datetime
import hashlib
import json
import os
import re
from pathlib import Path

import tiktoken

home = Path.home()
parser = argparse.ArgumentParser(description=__doc__)
parser.add_argument("--session", type=Path, help="Local Codex JSONL for the start catalog")
parser.add_argument("--oriso", type=Path, help="Include local repository rule sizes")
parser.add_argument("--usage-days", type=int, default=0, help="Opt in to count local read command hints")
parser.add_argument("--out", type=Path, default=Path("context.json"))
args = parser.parse_args()
enc = tiktoken.get_encoding("o200k_base")


def text(path):
    return path.read_text(errors="replace") if path.is_file() else ""


def size(path):
    return len(enc.encode_ordinary(text(path))) if path.is_file() else None


def events(stream, marker):
    for line in stream:
        if marker not in line:
            continue
        try:
            yield json.loads(line)
        except json.JSONDecodeError:
            continue  # The most recent record can still be in flight.


def catalog(log):
    if log:
        with log.open() as stream:
            for event in events(stream, "### Available skills"):
                payload = event.get("payload", {})
                if payload.get("role") != "developer":
                    continue
                for chunk in payload.get("content", []):
                    block = chunk.get("text", "")
                    if "### Available skills" not in block or "<skills_instructions>" not in block:
                        continue
                    block = block[block.index("<skills_instructions>"):].split("</skills_instructions>")[0] + "</skills_instructions>"
                    roots = dict(re.findall(r"^- `(r\d+)` = `([^`]+)`", block, re.M))
                    prices = collections.Counter()
                    for row in block.splitlines(True):
                        m = re.search(r"file: (r\d+)/(.+?)\)", row)
                        if m and m[1] in roots:
                            prices[(Path(roots[m[1]]) / m[2]).resolve()] += len(enc.encode_ordinary(row))
                    if prices:
                        return len(enc.encode_ordinary(block)), prices
    return None, {}


logs = sorted((home / ".codex/sessions").glob("*/*/*/*.jsonl"), key=lambda f: f.stat().st_mtime, reverse=True)
total, prices = catalog(args.session or next(iter(logs), None))
usage = collections.Counter()
if args.usage_days:
    cutoff = datetime.datetime.now().timestamp() - args.usage_days * 86400
    for log in logs:
        if log.stat().st_mtime < cutoff:
            continue
        hits = set()
        with log.open() as stream:
            for event in events(stream, "SKILL.md"):
                obj = event.get("payload", {})
                if obj.get("type") not in ("function_call", "custom_tool_call"):
                    continue
                try:
                    time = datetime.datetime.fromisoformat(event["timestamp"].replace("Z", "+00:00"))
                except (KeyError, ValueError, AttributeError):
                    continue
                if time.timestamp() < cutoff:
                    continue
                cmd = obj.get("input", obj.get("arguments", ""))
                if re.search(r"\b(cat|head|sed|tail)\b", cmd):
                    hits.update(re.findall(r"/([\w.-]+)/SKILL\.md\b", cmd))
        usage.update(hits)

skills = []
seen = {}
counted_paths = set()
lock = json.loads(text(home / ".agents/.skill-lock.json") or "{}").get("skills", {})
for root, pattern, group, mode in [
    (".agents/skills", "*/SKILL.md", "Local", "auto"),
    (".codex/skills", "*/SKILL.md", "Codex", "auto"),
    (".codex/skills", ".system/*/SKILL.md", "System", "auto"),
    (".agents/skills", "synced/*/*/SKILL.md", "Synced", "auto"),
    (".claude/skills", "*/SKILL.md", "Claude", "auto"),
    (".claude/skills-gstack-parked", "gstack/*/SKILL.md", "Garry Tan · gstack", "archive"),
    (".claude/skills-gstack-parked", "gstack/SKILL.md", "Garry Tan · gstack", "archive"),
    (".agents/skills-pstack-parked", "*/SKILL.md", "pstack", "archive"),
    (".agents/skills", "deprecated/*/SKILL.md", "Deprecated", "archive"),
    (".agents/skills-disabled", "**/SKILL.md", "Disabled", "archive"),
    (".codex/plugins/cache", "*/*/*/skills/*/SKILL.md", "Plugin", "auto"),
]:
    for path in sorted((home / root).glob(pattern)):
        if not path.is_file() or (group == "Plugin" and path.resolve() not in prices):
            continue
        name = path.parent.name
        source = group
        if group == "Local" and lock.get(name, {}).get("source") == "mattpocock/skills":
            source = "Matt Pocock"
        if group == "Plugin":
            source += " · " + path.parents[3].name
        if name.startswith("understand"):
            source = "Understand Anything"
        body = text(path)
        key = (name, hashlib.sha256(body.encode()).digest())
        if not re.fullmatch(r"[\w. ·:@()+-]{1,100}", name):
            continue
        # A skill can have independent copies and aliases to the same file.
        # Count each catalog line once, regardless of inventory traversal order.
        resolved = path.resolve()
        measured = 0 if resolved in counted_paths else prices.get(resolved, 0)
        counted_paths.add(resolved)
        if key in seen:
            if total is not None:
                seen[key]["start"] += measured
            continue
        if any(s["name"] == name and s["group"] == source for s in skills):
            source += " " + key[1].hex()[:8]
        call = "manual" if mode != "archive" and ("disable-model-invocation: true" in body[:1500] or "superpowers" in source) else mode
        skills.append(dict(name=name, group=source, mode=call, tokens=size(path),
                           start=measured if total is not None else None,
                           uses=usage[name] if args.usage_days else None))
        seen[key] = skills[-1]

repos = []
if args.oriso:
    for root in sorted(args.oriso.iterdir()):
        if not (root / ".git").exists() or not re.fullmatch(r"ORISO-[\w.-]+", root.name):
            continue
        agents = root / "AGENTS.md"
        body = text(agents)
        branch = next((b for b in ["pre-dev", "dev"] if any("integration branch" in l.lower() and "`"+b+"`" in l for l in body.splitlines())), "unknown")
        repos.append(dict(name=root.name, agents=size(agents), claude=size(root / "CLAUDE.md"),
                          branch=branch, config=(root / ".claude").is_dir(), cloud=bool(re.search(r"\bcloud\b", body, re.I))))
snapshot = dict(date=datetime.date.today().isoformat(), catalog=total, rules=size(home / ".codex/AGENTS.md"), skills=skills, repos=repos)
with os.fdopen(os.open(args.out, os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600), "w") as out:
    json.dump(snapshot, out, ensure_ascii=False)
print(len(skills), "skills,", total, "catalog tokens,", len(repos), "repositories")
