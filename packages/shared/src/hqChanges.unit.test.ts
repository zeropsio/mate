import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import { HqChangeStanding } from "./hqChanges.ts";
import { HqNavigationChange } from "./hqStream.ts";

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

// witness: packages/shared/src/hqChanges.ts | const MateTold = Schema.optionalKey(Schema.Literal(true)); → const MateTold = Schema.optionalKey(Schema.Literal(false));
it("SH+1: Change standing keeps HQ's word that the Mate was told of a failed build, on a Draft and on a change; breaks: no reader sees that the Mate already has the failure", () => {
  const told = {
    draft: { kind: "failed", mateTold: true },
    change: { kind: "rebuild-failed", mateTold: true },
  };
  expect(Schema.decodeUnknownSync(HqChangeStanding)(told)).toEqual(told);
});

// witness: packages/shared/src/hqChanges.ts | heldBy: Schema.optionalKey(ChangeNumber), → heldBy: Schema.optionalKey(Schema.String),
it("SH26: Change navigation keeps HQ's declared base, holdings, carrier and omissions; breaks: the Preview and the review describe different work", () => {
  const relations = {
    base: { number: 12, version: 2, behind: true },
    holds: [
      { number: 12, admitted: "base" },
      { number: 13, admitted: "combined" },
      { number: 14, admitted: "none" },
    ],
    heldBy: 17,
    without: [11],
  };
  const change = {
    repo: "code",
    number: 15,
    mateProjectId: "mate",
    title: "Footer",
    state: "open",
    hasHead: true,
    updatedAt: "2026-11-28T10:00:00Z",
    standing: { draft: null, change: null },
    may: [],
    asks: false,
  };
  const read = Schema.decodeUnknownSync(HqNavigationChange);
  expect(read(change)).toEqual(change);
  expect(Schema.decodeUnknownOption(HqNavigationChange)({ ...change, ...relations })).toMatchObject(
    {
      _tag: "Some",
      value: relations,
    },
  );
});
