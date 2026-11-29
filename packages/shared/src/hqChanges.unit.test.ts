import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import { HqChangeStanding } from "./hqChanges.ts";

// witness: packages/shared/src/hqChanges.ts | const AcceptanceNote = Schema.optionalKey(Schema.Literal("then merges")); → const AcceptanceNote = Schema.optionalKey(Schema.Literal("building"));
it("SH25: Change standing keeps HQ's notes for an acceptance that will merge and a merge made by rule; breaks: the strip cannot say which work moves automatically", () => {
  const accepting = {
    draft: { kind: "accepting", reason: "building", note: "then merges" },
    change: null,
  };
  const merged = { draft: null, change: { kind: "merged", reason: "in Mate", note: "by rule" } };
  const read = Schema.decodeUnknownSync(HqChangeStanding);
  expect(read(accepting)).toEqual(accepting);
  expect(read(merged)).toEqual(merged);
});
