import { expect, it } from "vite-plus/test";
import { readChangeAdditions, readCheckAdditions, readRefusalAdditions } from "./hqChangeSaid.ts";

import * as Schema from "effect/Schema";
import { HqChange, MateBranchChange } from "./hqChanges.ts";
import {
  HqNavigationAsk,
  HqNavigationAsks,
  HqNavigationChange,
  HqCurrentWork,
  HqAppDetailFields,
} from "./hqStream.ts";
import { HqWorkRow } from "./hqWork.ts";
import {
  now,
  review,
  accept,
  drop,
  close,
  dim,
  said,
  handDraft,
} from "./__fixtures__/changeOffers.ts";

// witness: packages/shared/src/hqChanges.ts | may: HqChangeOffers.pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))), → may: HqChangeOffers,
it("SH-OFFERS: A new answer without string may stays readable through every change decoder.", () => {
  const next = { who: ["a"], move: "review", why: "checks_failed" };
  const mateWork = { at: "asking", asks: "a", seen: null };
  const input = { said, next, mateWork };
  const full = { ...handDraft, ...input };
  const row = {
    ...full,
    key: "c:2",
    state: "making",
    liveTag: null,
    busy: [],
    failed: [],
    task: null,
    change: 2,
    ask: null,
    mine: true,
    holder: null,
    conversations: [],
    stands: null,
  };
  expect(Schema.decodeUnknownOption(HqChange)(full)._tag).toBe("Some");
  expect(Schema.decodeUnknownSync(HqNavigationChange)(full)).toMatchObject(input);
  expect(Schema.decodeUnknownSync(HqAppDetailFields.changes)([full])).toMatchObject([input]);
  expect(Schema.decodeUnknownSync(MateBranchChange)({ change: full }).change).toMatchObject(input);
  expect(Schema.decodeUnknownSync(HqCurrentWork)(row)).toMatchObject(input);
  expect(Schema.decodeUnknownSync(HqWorkRow)(row)).toMatchObject(input);
  expect(() => readChangeAdditions(input)).not.toThrow();
  expect(readChangeAdditions(input)).toEqual(input);
  expect(readChangeAdditions({ may: ["accept"] })).toEqual({});
  expect(readChangeAdditions({ next: { move: "later" } })).toEqual({ next: null });
  expect(readChangeAdditions({ next: { ...next, who: [] } })).toEqual({ next: null });
  expect(() => readChangeAdditions({ said: { ...said, beside: now } })).toThrow();
  expect(() =>
    readChangeAdditions({ said: { ...said, now: { ...now, since: "later" } } }),
  ).toThrow();
  const besideFacts = { side: "change", review: "", landed: ["api"] };
  const both = { ...said, beside: now, besideFacts, drop, may: [accept, dim, review, close] };
  const bad = [
    null,
    { act: "end-task" },
    { act: "later", basis: "x" },
    { ...dim, basis: "x" },
    { ...accept, line: "bad" },
    { ...accept, basis: " " },
    { ...review, basis: "x" },
    { act: "stop" },
  ];
  expect(readChangeAdditions({ said: { ...both, may: [...bad, ...both.may] } }).said).toEqual(both);
  expect(readChangeAdditions({ said: { ...said, may: [close, review] } }).said).toMatchObject({
    seat: null,
    may: [review],
  });
  const outgoing = {
    ...said,
    now: { ...now, word: "asked-by-you" },
    facts: { side: "change", by: "b" },
    seat: "take-back",
    may: [
      { act: "ask", basis: "more" },
      { act: "take-back", basis: "mine" },
    ],
  };
  expect(readChangeAdditions({ said: outgoing }).said).toEqual(outgoing);
  const decline = { act: "decline-ask", basis: "mine" };
  const ask = Schema.decodeUnknownSync(HqNavigationAsk);
  expect(ask({ kind: "merge", since: "then", decline }).decline).toEqual(decline);
  expect(ask({ kind: "merge", since: "then", decline: accept }).decline).toBeNull();
  const merge = { kind: "merge", since: "then" };
  expect(
    Schema.decodeUnknownSync(HqNavigationAsks)({
      "c:1": { ...merge, decline },
      "c:2": { ...merge, decline: accept },
    }),
  ).toEqual({ "c:1": { ...merge, decline }, "c:2": { ...merge, decline: null } });
  expect(readRefusalAdditions({ line: "Moved." })).toEqual({ line: "Moved." });
});

// witness: packages/shared/src/hqChangeSaid.ts | reason: Schema.String, → reason: Schema.Literals(["build", "deploy", "health"]),
it("SH-CHECK-UNKNOWN: A future check reason leaves its supplied fallback readable.", () => {
  for (const word of ["failed", "later"]) {
    const check = { says: { ...now, word }, reason: "future", total: null, done: null };
    expect(() => readCheckAdditions({ check })).not.toThrow();
    const previewBuild = {
      id: "selected",
      number: 2,
      repos: [],
      origin: "accept",
      state: "failed",
      at: handDraft.updatedAt,
      check,
    };
    for (const schema of [HqChange, HqNavigationChange]) {
      const acceptedVersion = {
        number: 1,
        title: "Change",
        acceptedAt: handDraft.updatedAt,
        heads: {},
        repos: [],
        text: "",
        body: "",
        buildId: "selected",
        latestBuildId: "selected",
      };
      const input = { ...handDraft, acceptedVersion, previewBuild };
      expect(Schema.decodeUnknownOption(schema)(input)._tag).toBe("Some");
      const row = Schema.decodeUnknownSync(schema)(input);
      expect.soft(row.previewBuild).toMatchObject({ check });
    }
    expect(readCheckAdditions({ check, extra: true })).toEqual({ check });
  }
  expect(readCheckAdditions({})).toEqual({});
});
