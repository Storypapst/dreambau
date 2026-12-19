import unittest
from measure import receipt


class Check(unittest.TestCase):
    def test_scoped(self):
        def check(after):
            return receipt(
                (120, {"a": 20, "b": 20}),
                after,
                [("g", "tdd", "archive"), ("other", "tdd", "auto")],
                {("g", "tdd"): False},
                {("g", "tdd"): ["a"], ("other", "tdd"): ["b"]},
                1,
            )

        result = check((100, {"b": 20}))
        self.assertEqual(result["sizes"], [0, 20])
        self.assertEqual(result["before"] - result["after"], 20)
        self.assertTrue(result["changes"][0]["confirmed"])
        self.assertFalse(check((120, {"a": 20, "b": 20}))["changes"][0]["confirmed"])
        self.assertIsNone(check((110, {"b": 30}))["before"])

    def test_write_guard(self):
        import json, sqlite3
        from live import PUBLISH

        c = sqlite3.connect(":memory:")
        c.executescript(
            """CREATE TABLE context_studio(owner,project,scope,version,payload,PRIMARY KEY(owner,project,scope));
          INSERT INTO context_studio VALUES('me','oriso','private',2,'{}');"""
        )
        for version in [1, 2, 1, 3]:
            exec(
                PUBLISH,
                dict(
                    c=c, u="me", version=version, report={"after": version}, json=json
                ),
            )
        self.assertEqual(
            c.execute(
                "select version,payload from context_studio where scope='cli'"
            ).fetchall(),
            [(2, '{"after": 2}')],
        )

    def test_already_absent(self):
        same = (100, {"other": 15})
        r = receipt(
            same,
            same,
            [("local", "wizard", "archive")],
            {("local", "wizard"): False},
            {("local", "wizard"): ["wizard"]},
            1,
        )
        self.assertFalse(r["changes"][0]["confirmed"])
