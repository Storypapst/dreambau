"""Read only the initial Desktop skill block. Keep identity and paths local."""

import datetime as dt
import hashlib
import json
import time
from pathlib import Path
from measure import catalog


def digest(value):
    return hashlib.sha256(json.dumps(value, sort_keys=True).encode()).hexdigest()


def identity(meta):
    return digest([meta["creator_account_id"], meta["creator_user_id"]])


def read_start(stream, owner, enc):
    head = json.loads(stream.readline(524288))
    m = head["payload"]
    if (
        head["type"] != "session_meta"
        or m.get("originator") != "Codex Desktop"
        or m.get("source") != "vscode"
        or m.get("thread_source") != "user"
        or m.get("forked_from_id")
        or not m.get("creator_user_id")
        or not m.get("creator_account_id")
        or identity(m) != owner
    ):
        return None
    at = int(
        dt.datetime.fromisoformat(m["timestamp"].replace("Z", "+00:00")).timestamp()
        * 1000
    )
    blocks = []
    for _ in range(32):
        raw = stream.readline(524288)
        if not raw:
            raise EOFError
        event = json.loads(raw)
        p = event["payload"]
        if event["type"] == "turn_context":
            if not blocks or not p.get("model"):
                return None
            total, prices = catalog({"input": blocks}, enc)
            profile = digest(
                [m["cwd"], m["cli_version"], m.get("model_provider"), p["model"]]
            )
            return dict(
                at=at,
                profile=profile,
                total=total,
                prices={digest(k): v for k, v in prices.items()},
            )
        if event["type"] == "response_item":
            if p.get("role") in ("user", "assistant"):
                return None
            if p.get("role") == "developer" and p.get("type") == "message":
                blocks.append(p)
    return None


def transition(old, rows, now):
    modes = [[g, n, m == "archive"] for g, n, m in rows]
    prev = {(g, n): a for g, n, a in old.get("modes", [])}
    changed = [[g, n] for g, n, a in modes if (g, n) in prev and prev[g, n] != a]
    if changed:
        return dict(modes=modes, applied=now, changed=changed)
    return dict(
        modes=modes, applied=old.get("applied", 0), changed=old.get("changed", [])
    )


def compare(samples, applied, rows, changed, paths):
    latest = max(
        (s for s in samples if s["at"] > applied), key=lambda s: s["at"], default=None
    )
    if not latest:
        return None
    prior = max(
        (s for s in samples if s["at"] < applied and s["profile"] == latest["profile"]),
        key=lambda s: s["at"],
        default=None,
    )
    after = latest["prices"]
    before = prior["prices"] if prior else {}
    sizes = []
    changes = []
    affected = set()
    for i, (g, n, m) in enumerate(rows):
        files = {digest(p) for p in paths.get((g, n), [])}
        size = sum(after.get(p, 0) for p in files) if files else None
        sizes.append(size)
        if [g, n] not in changed:
            continue
        affected.update(files)
        archived = m == "archive"
        if (
            size is not None
            and (size == 0) == archived
            and prior
            and (sum(before.get(p, 0) for p in files) > 0) == archived
        ):
            confirmed = True
        else:
            confirmed = False
        changes.append(dict(index=i, archived=archived, confirmed=confirmed))
    clean = (
        prior
        and changes
        and all(c["confirmed"] for c in changes)
        and all(
            before.get(k) == after.get(k)
            for k in (before.keys() | after.keys()) - affected
        )
    )
    return dict(
        measuredAt=latest["at"],
        before=prior["total"] if clean else None,
        after=latest["total"],
        sizes=sizes,
        changes=changes,
    )


def recent(root, owner, now, write):
    cache = root / "desktop-starts.json"
    entries = json.loads(cache.read_text()) if cache.exists() else {}
    today = dt.date.today()
    enc = None
    for days in range(3):
        folder = (
            Path.home()
            / ".codex/sessions"
            / (today - dt.timedelta(days=days)).strftime("%Y/%m/%d")
        )
        for path in folder.glob("rollout-*.jsonl"):
            key = digest(path.name)
            if key in entries or path.is_symlink():
                continue
            try:
                if enc is None:
                    import tiktoken

                    enc = tiktoken.get_encoding("o200k_base")
                with path.open("rb") as stream:
                    sample = read_start(stream, owner, enc)
                entries[key] = dict(day=today.toordinal(), sample=sample)
            except (OSError, ValueError, TypeError, KeyError, EOFError):
                continue
    keep = {
        k: v
        for k, v in entries.items()
        if today.toordinal() - v["day"] < (14 if v["sample"] else 3)
    }
    if (
        keep != entries
        or not cache.exists()
        or cache.stat().st_size != len(json.dumps(keep))
    ):
        write(cache, json.dumps(keep))
    return [
        v["sample"] for v in keep.values() if v["sample"] and v["sample"]["at"] <= now
    ]


PUBLISH = """
with c:
    c.execute('''
      INSERT INTO context_studio(owner, project, scope, version, payload)
      SELECT owner, project, 'desktop', version, ?
      FROM context_studio WHERE owner=? AND project='oriso' AND scope='private' AND version=?
      ON CONFLICT(owner,project,scope) DO UPDATE SET
        version=excluded.version, payload=excluded.payload
      WHERE context_studio.version <= excluded.version
    ''', (json.dumps(report),u,version))
print('ok')
"""


def observe_desktop(root, version, rows, paths, ssh, write):
    owner = (root / "desktop-owner").read_text().strip()
    dest = root / "desktop-state.json"
    old = json.loads(dest.read_text()) if dest.exists() else {}
    now = int(time.time() * 1000)
    state = transition(old, rows, now)
    state["version"] = version
    if state["modes"] != old.get("modes"):
        write(dest, json.dumps(state))
    starts = recent(root, owner, now, write)
    sample = compare(starts, state["applied"], rows, state["changed"], paths)
    report = dict(appliedAt=state["applied"], sample=sample)
    state["sent"] = digest(report)
    if state == old:
        return
    prefix = (root / "receipt-owner.py").read_text()
    code = (
        prefix
        + "\nversion,report=json.loads("
        + repr(json.dumps([version, report]))
        + ")\n"
    )
    if ssh(code + PUBLISH) != "ok":
        raise RuntimeError("missing Desktop acknowledgement")
    write(dest, json.dumps(state))
