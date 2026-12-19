"""Adapter for the existing single-user Mac archive worker, inside its lock."""

import json
import time
from pathlib import Path
from measure import measure, receipt

# Run remotely after the machine's private account lookup has bound c and u.
PUBLISH = """
with c:
    written = c.execute('''
      INSERT INTO context_studio(owner, project, scope, version, payload)
      SELECT owner, project, 'cli', version, ?
      FROM context_studio WHERE owner=? AND project='oriso' AND scope='private' AND version=?
      ON CONFLICT(owner,project,scope) DO UPDATE SET
        version=excluded.version, payload=excluded.payload
      WHERE context_studio.version < excluded.version
    ''', (json.dumps(report),u,version)).rowcount
print('published' if written else 'superseded')
"""


def observe(root, version, rows, paths, apply, ssh, write):
    from probe import codex
    from desktop import observe_desktop

    apply_archive = apply

    def apply():
        result = apply_archive()
        if (root / "desktop-owner").exists():
            try:
                observe_desktop(root, version, rows, paths, ssh, write)
                result["desktop"] = "ok"
            except Exception as exc:
                result["desktop"] = type(exc).__name__
        return result

    state = root / "measurement.json"
    last = json.loads(state.read_text()) if state.exists() else {}
    if last.get("version") == version and last.get("published"):
        return apply()
    if last.get("version") != version:
        prior = (
            last["prior"] if last.get("applied") == version else last.get("modes", [])
        )
        previous = {(g, n): value for g, n, value in prior}
        modes = [[g, n, m == "archive"] for g, n, m in rows]
        cwd = Path.home() / "ORISO"
        changed = any(
            (g, n) in previous and previous[g, n] != value for g, n, value in modes
        )
        pre = root / "before.json"
        try:
            before = None
            if changed:
                saved = json.loads(pre.read_text()) if pre.exists() else {}
                if saved.get("version") != version:
                    saved = dict(version=version, sample=measure(codex, cwd))
                    write(pre, json.dumps(saved))
                before = saved["sample"]
        except Exception:
            # The archive still works when the tokenizer or CLI is unavailable.
            before = None
        result = apply()
        try:
            after = measure(codex, cwd)
        except Exception:
            # Retry this version against its original baseline. Later edits
            # start from the modes already applied, even if sampling failed.
            write(
                state,
                json.dumps(
                    dict(
                        applied=version,
                        modes=modes,
                        prior=(
                            last.get("prior")
                            if last.get("applied") == version
                            else last.get("modes", [])
                        ),
                    )
                ),
            )
            raise
        report = receipt(
            before or after, after, rows, previous, paths, int(time.time() * 1000)
        )
        if before is None:
            report["before"] = None
        last = dict(version=version, modes=modes, report=report, published=False)
        write(state, json.dumps(last))
    else:
        result = apply()
    prefix = (root / "receipt-owner.py").read_text()
    code = (
        prefix
        + "\nversion,report=json.loads("
        + repr(json.dumps([version, last["report"]]))
        + ")\n"
    )
    if ssh(code + PUBLISH) not in ("published", "superseded"):
        raise RuntimeError("missing receipt acknowledgement")
    last["published"] = True
    write(state, json.dumps(last))
    return result
