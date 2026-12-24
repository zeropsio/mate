import { assert, describe, it } from "@effect/vitest";

import { EMPTY_RECORD, folderFiles } from "./designRecord.ts";

describe("a design's record beside its folder", () => {
  // witness: apps/server/src/zerops/design/designRecord.ts | if (before !== undefined && now === before.id) return { _tag: "unwritten", held: expected }; → if (before !== undefined && now === expected.id) return { _tag: "unwritten", held: expected };
  it("DG-RECORDSTOP: A file whose write the record announced and the folder never got is written again, never taken as a step; one written over since is a step on what the folder held; breaks: a Mate killed between its record and its folder saves the others' live change as its own", () => {
    const record = {
      ...EMPTY_RECORD,
      folder: {
        "home.html": { id: "e2", ids: ["c:1:0", "s:b:4:0"] },
        "plans.html": { id: "p2", ids: ["c:1:0"] },
        "about.html": { id: "a1", ids: [] },
      },
      before: {
        "home.html": { id: "e1", ids: ["c:1:0"] },
        "plans.html": { id: "p1", ids: [] },
      },
    };
    const files = folderFiles(
      record,
      new Map([
        ["home.html", "e1"],
        ["plans.html", "p3"],
        ["about.html", "a1"],
      ]),
    );
    assert.deepStrictEqual(files.get("home.html"), {
      _tag: "unwritten",
      held: { id: "e2", ids: ["c:1:0", "s:b:4:0"] },
    });
    assert.deepStrictEqual(files.get("plans.html"), {
      _tag: "written",
      on: [
        { id: "p2", ids: ["c:1:0"] },
        { id: "p1", ids: [] },
      ],
    });
    assert.deepStrictEqual(files.get("about.html"), { _tag: "same" });
  });
});
