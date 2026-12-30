import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import { HqMateEntriesPage } from "./hqActivity.ts";

const decode = Schema.decodeUnknownOption(HqMateEntriesPage);
const earlier = {
  entries: [],
  next: null,
  keptSince: null,
  watchedUntil: null,
  changesReadUntil: null,
};
const added = {
  ownedFrom: null,
  watchedSince: null,
  unwatchedSince: null,
  changesUnreadSince: null,
  nobodySince: null,
  inNow: [],
};

// witness: packages/shared/src/hqActivity.ts | Effect.succeedSome({ kind: "unknown" } as const) → Effect.succeedSome({ kind: "core" } as const)
it("SH-VISITOR: An unfamiliar visitor stays in the Mate's record with the action, way and outcome HQ sent", () => {
  const entry = {
    id: "7",
    at: "2026-10-12T12:00:00Z",
    actor: { kind: "courier" },
    action: "delivered",
    way: "parcel",
    outcome: "received",
    appId: null,
    repo: null,
    number: null,
    subjectId: null,
    subjectLabel: null,
    sha: null,
    endedAt: null,
  };
  const page = { ...earlier, ...added, entries: [entry], inNow: ["7"], ownedFrom: entry.at };
  expect(decode(page)).toMatchObject({
    value: { ...page, entries: [{ ...entry, actor: { kind: "unknown" } }] },
  });
});

// witness: packages/shared/src/hqActivity.ts | inNow: Schema.Array(Schema.String).pipe(Schema.withDecodingDefaultKey(Effect.succeed([]))) → inNow: Schema.Array(Schema.String)
it("SH-VISITS-EARLIER: A Mate's entries from an earlier HQ have no ownership or coverage dates beyond those supplied and no current visitors", () => {
  expect(decode(earlier)).toMatchObject({ value: { ...earlier, ...added } });
});
