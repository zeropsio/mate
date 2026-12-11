import { describe, expect, it } from "@effect/vitest";

import { EMPTY_TALLY, tallied, type RunTally, type TalliedItem } from "./runTally.ts";

const call = (id: string, seq: number, by: string, body: unknown): TalliedItem => ({
  item_id: id,
  kind: "call",
  state: "open",
  by_json: JSON.stringify({ kind: by }),
  body_json: JSON.stringify(body),
  opened_seq: seq,
});

const fold = (changes: ReadonlyArray<readonly [TalliedItem | undefined, TalliedItem]>): RunTally =>
  changes.reduce((tally, [before, after]) => tallied(tally, before, after).tally, EMPTY_TALLY);

describe("runTally", () => {
  // witness: apps/server/src/engine/store/runTally.ts | let next = was === undefined ? tally : withContribution(tally, was, -1); → let next = tally;
  it("ES-RUN-TALLY: A run's card counts each of its own calls once by its step and tool, and the files its edits name as they stand after every change, never its helpers' calls; breaks: a call updated while it runs counts twice, or an edit that moved to another file counts both", () => {
    const editA = call("edit", 2, "mate", { step: "edit", shows: { path: "src/a.ts" } });
    const editB = {
      ...editA,
      body_json: JSON.stringify({ step: "edit", shows: { changes: [{ filePath: "src/b.ts" }] } }),
    };
    const grep = call("grep", 3, "mate", { step: "tool", tool: { name: "grep" } });
    const grepDone = {
      ...grep,
      state: "closed",
      body_json: JSON.stringify({ step: "tool", tool: { name: "grep" }, result: "3 lines" }),
    };
    const helpers = call("helper", 4, "helper", { step: "command" });
    const tally = fold([
      [undefined, editA],
      [undefined, grep],
      [undefined, helpers],
      [editA, editB],
      [grep, grepDone],
    ]);
    expect(tally.items).toBe(3);
    expect(tally.lastItemSeq).toBe(4);
    expect(tally.calls).toEqual({ edit: 1, tool: 1 });
    expect(tally.tools).toEqual({ grep: 1 });
    expect(tally.editPaths).toEqual({ "src/b.ts": 1 });
    expect(tally.unnamedEdits).toBe(0);
  });
});
