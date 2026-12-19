import io, json, unittest
from desktop import read_start, identity, compare, transition


class Encoder:
    def encode_ordinary(self, value):
        return list(value)


class DesktopTest(unittest.TestCase):
    meta = dict(
        originator="Codex Desktop",
        source="vscode",
        thread_source="user",
        creator_account_id="a",
        creator_user_id="u",
        cwd="/work",
        cli_version="1",
        timestamp="2026-12-15T12:00:00Z",
    )

    def start(self, names=("wizard", "other"), **overrides):
        block = (
            "<skills_instructions>\n## Host skills\n- `r1` = `/skills`\n### Available skills\n"
            + "".join(f"- {n}: (file: r1/{n}/SKILL.md)\n" for n in names)
            + "</skills_instructions>"
        )
        records = [
            ("session_meta", self.meta | overrides),
            (
                "response_item",
                dict(role="developer", type="message", content=[dict(text=block)]),
            ),
            ("turn_context", dict(model="model")),
        ]
        stream = io.BytesIO(
            "".join(
                json.dumps(dict(type=k, payload=p)) + "\n" for k, p in records
            ).encode()
        )
        return read_start(stream, identity(self.meta), Encoder())

    def test_not_desktop(self):
        for x in [
            dict(originator="codex_cli_rs"),
            dict(source={"subagent": {}}),
            dict(forked_from_id="x"),
            dict(thread_source="automation"),
            dict(creator_user_id="x"),
        ]:
            self.assertIsNone(self.start(**x))

    def test_freshness(self):
        base = self.start()
        self.assertIsNone(compare([base], base["at"], [], [], {}))
        after = self.start(("other",), timestamp="2026-12-15T12:01:00Z")
        report = compare(
            [base, after],
            base["at"] + 1,
            [["local", "wizard", "archive"]],
            [["local", "wizard"]],
            {("local", "wizard"): ["/skills/wizard/SKILL.md"]},
        )
        self.assertTrue(report["changes"][0]["confirmed"])
        self.assertGreater(report["before"], report["after"])
        after["profile"] = "unrelated"
        self.assertIsNone(
            compare(
                [base, after],
                base["at"] + 1,
                [["local", "wizard", "archive"]],
                [["local", "wizard"]],
                {("local", "wizard"): ["/skills/wizard/SKILL.md"]},
            )["before"]
        )

    def test_preserve_pending_across_prompt(self):
        s = transition({}, [["g", "s", "auto"]], 1)
        s = transition(s, [["g", "s", "archive"]], 2)
        self.assertEqual(transition(s, [["g", "s", "archive"]], 3)["applied"], 2)
