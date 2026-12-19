"""Measure only the skill block of a fresh offline Codex request. Never retain prompts."""

import http.server
import json
import re
import secrets
import subprocess
import threading
from collections import Counter
from pathlib import Path


def catalog(body, encoding, lines=None):
    blocks = [
        block
        for item in body["input"]
        if item.get("role") == "developer"
        for entry in item.get("content", [])
        for block in re.findall(
            r"<skills_instructions>.*?</skills_instructions>",
            entry.get("text", ""),
            re.S,
        )
        if "### Available skills" in block
    ]
    if len(blocks) != 1:
        raise ValueError("unknown skill block")
    block = blocks[0]
    roots = dict(re.findall(r"^- `(r\d+)` = `([^`]+)`", block, re.M))
    prices = Counter()
    heading, entries = block.split("### Available skills", 1)
    if lines is not None:
        lines.append((None, heading))
    for line in entries.splitlines(True):
        if "SKILL.md" not in line:
            if lines is not None:
                lines.append((None, line))
            continue
        match = re.search(r"\(file: (r\d+)/(.+?/SKILL.md)\)", line)
        if not match:
            raise ValueError("unknown catalog row")
        path = str(Path(roots[match[1]]) / match[2])
        if lines is not None:
            lines.append((path, line))
        prices[path] += len(encoding.encode_ordinary(line))
    if not prices:
        raise ValueError("empty catalog")
    return len(encoding.encode_ordinary(block)), prices


def measure(codex, cwd):
    import tiktoken

    encoding = tiktoken.get_encoding("o200k_base")
    result = []
    route = "/" + secrets.token_hex(16) + "/v1"

    class Handler(http.server.BaseHTTPRequestHandler):
        timeout = 3

        def log_message(self, *args):
            pass

        def do_POST(self):
            if self.path != route + "/responses":
                return self.send_error(404)
            length = int(self.headers.get("content-length", 0))
            if not 0 < length < 16000000:
                return self.send_error(413)
            data = self.rfile.read(length)
            if self.headers.get("content-encoding") == "zstd":
                from compression import zstd

                data = zstd.decompress(data)
            try:
                result.append(catalog(json.loads(data), encoding))
            except ValueError:
                return self.send_error(400)
            # End before a model can run. No external inference or output.
            self.send_error(400)

    with http.server.HTTPServer(("127.0.0.1", 0), Handler) as server:
        server.handle_error = lambda *args: None
        thread = threading.Thread(
            target=server.serve_forever, args=(0.05,), daemon=True
        )
        thread.start()
        url = f"http://127.0.0.1:{server.server_port}{route}"
        try:
            subprocess.run(
                [
                    codex,
                    "exec",
                    "--ephemeral",
                    "--skip-git-repo-check",
                    "-c",
                    'model_provider="studio_local"',
                    "-c",
                    'model_providers.studio_local={name="Local",base_url="'
                    + url
                    + '",wire_api="responses",request_max_retries=0}',
                    "--model",
                    "gpt-5.4",
                    "check",
                ],
                cwd=cwd,
                stdin=subprocess.DEVNULL,
                stdout=subprocess.DEVNULL,
                stderr=subprocess.DEVNULL,
                timeout=25,
            )
        finally:
            server.shutdown()
            thread.join()
    if len(result) != 1:
        raise ValueError("no reliable measurement")
    return result[0]


def receipt(before, after, rows, previous, paths, now):
    changes, sizes, affected = [], [], set()
    for index, (group, name, mode) in enumerate(rows):
        key = group, name
        files = set(paths.get(key, []))
        archived = mode == "archive"
        size = sum(after[1].get(p, 0) for p in files) if files else None
        sizes.append(size)
        if key in previous and previous[key] != archived:
            old = sum(before[1].get(p, 0) for p in files)
            affected.update(files)
            changes.append(
                dict(
                    index=index,
                    archived=archived,
                    confirmed=size is not None
                    and (size == 0) == archived
                    and (old > 0) == archived,
                )
            )
    unrelated = any(
        before[1].get(p) != after[1].get(p)
        for p in set(before[1]) | set(after[1])
        if p not in affected
    )
    return dict(
        measuredAt=now,
        before=before[0] if not unrelated else None,
        after=after[0],
        changes=changes,
        sizes=sizes,
    )
