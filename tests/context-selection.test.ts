import { expect, it } from "vitest";
import { onDemandGroups } from "../src/client/studio/selection.js";

it("honors explicit modes even without measurements or catalog entries", () => {
  const rows = [
    { group: "A", name: "unmeasured", start: null, mode: "auto" },
    { group: "A", name: "absent", start: 0, mode: "auto" },
    { group: "B", name: "absent", start: 9, mode: "archive" },
    { group: "A", name: "selected", start: 12, mode: "auto" },
    { group: "A", name: "manual", start: 12, mode: "manual" },
  ];
  expect(onDemandGroups(rows, [rows[3]])).toEqual(["A / unmeasured, absent"]);
});
