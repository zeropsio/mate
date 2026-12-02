import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import { HqChangeStanding } from "./hqChanges.ts";
import { HqNavigationChange } from "./hqStream.ts";

// witness: packages/shared/src/hqChanges.ts | Schema.Struct({ kind: Schema.Literal("rebuilding") }), → Schema.Struct({ kind: Schema.Literal("rebuilding"), reason: Schema.String }),
it("SH34: HQ can name an accepted change's running Rebuild without clearing its offered Stop", () => {
  const building = {
    repo: "web",
    number: 7,
    title: "Colours",
    mateProjectId: "mate",
    state: "open",
    hasHead: true,
    updatedAt: "2026-11-28T10:00:00Z",
    standing: { draft: null, change: { kind: "rebuilding" } },
    may: ["review", "stop", "drop"],
    asks: false,
  };
  const read = Schema.decodeUnknownSync(HqNavigationChange);
  expect(read(building)).toEqual(building);
  expect(
    read({ ...building, standing: { draft: { kind: "rebuilding" }, change: null } }),
  ).toMatchObject({
    standing: { draft: { kind: "unknown" }, change: null },
    may: [],
  });
});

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

// witness: packages/shared/src/hqChanges.ts | Schema.Literals(["main moved", "checks state"]) → Schema.Literals(["main moved", "checks state", "accepted by rule"])
it("SH+1: A mergeable standing keeps HQ's current notes and does not read the retired rule note as mergeable", () => {
  const read = Schema.decodeUnknownSync(HqChangeStanding);
  const notes = ["main moved", "checks state"];
  const standing = { draft: null, change: { kind: "mergeable", notes } };
  expect(read(standing)).toEqual(standing);
  expect(
    read({ ...standing, change: { ...standing.change, notes: [...notes, "accepted by rule"] } })
      .change,
  ).toEqual({ kind: "unknown" });
});

// witness: packages/shared/src/hqChanges.ts | const HqChangeNotice = Schema.Literals(["waiting", "taken"]); → const HqChangeNotice = Schema.Literals(["taken"]);
it("SH29: Change standing keeps HQ's notice receipt on either side of a failed Preview", () => {
  const read = Schema.decodeUnknownSync(HqChangeStanding);
  for (const notice of ["waiting", "taken"] as const) {
    const standing = {
      draft: { kind: "failed", notice },
      change: { kind: "rebuild-failed", notice },
    };
    expect(read(standing)).toEqual(standing);
  }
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
