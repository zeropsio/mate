import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { HqNavigationAsks } from "./hqStream.ts";
import { HqWorkRow, HqWorkVerdict } from "./hqWork.ts";

// witness: packages/shared/src/hqStream.ts |             return Option.isSome(ask) ? [[key, ask.value] as const] : []; →             return [[key, Option.getOrElse(ask, () => ({ kind: "accept" as const, since: "" }))] as const];
it("SH-ASKKIND: An ask of a kind this build does not know reads as none: navigation's asks keep every other ask, and a Work row or verdict keeps itself with no ask; breaks: one ask kind HQ adds empties the reader's Needs you, the pill's dot and the menu count, or drops a Board task", () => {
  const since = "2026-12-12T10:00:00.000Z";
  const asks = Schema.decodeUnknownSync(HqNavigationAsks)({
    "c:2": { kind: "accept", since, title: "Weather dashboard" },
    "t:9": { kind: "a-kind-from-later", since, title: "Answer the question" },
    "t:7": { kind: "mark-done", since, title: "Which plants are safe for cats?" },
  });
  const verdict = Schema.decodeUnknownSync(HqWorkVerdict)({
    key: "t:9",
    title: "Answer the question",
    state: "making",
    stands: null,
    ask: { kind: "a-kind-from-later", since },
  });
  const row = Schema.decodeUnknownSync(HqWorkRow)({
    task: "9",
    change: null,
    title: "Answer the question",
    state: "making",
    standing: null,
    ask: { kind: "a-kind-from-later", since },
    mine: true,
    holder: null,
    conversations: [],
    busy: [],
    failed: [],
    stands: null,
  });
  expect({ asks: Object.keys(asks).sort(), verdict: verdict.ask, row: row.ask }).toEqual({
    asks: ["c:2", "t:7"],
    verdict: null,
    row: null,
  });
});
