import { expect, it } from "vite-plus/test";
import { mateEntriesChain, type MateEntriesPageRead } from "./hqMateEntries.ts";

const known = (next: string | null): MateEntriesPageRead => ({
  state: "known",
  stale: false,
  page: {
    entries: [],
    next,
    keptSince: null,
    watchedUntil: null,
    changesReadUntil: null,
    ownedFrom: null,
    watchedSince: null,
    unwatchedSince: null,
    changesUnreadSince: null,
    nobodySince: null,
    inNow: [],
  },
});

// witness: packages/client-runtime/src/data/projections/hqMateEntries.ts | before = read.page.next; → before = previous[pages.length]?.before ?? read.page.next;
it("PJ-ENTRIES-CHAIN: A new first row moves each following cursor and leaves the older page visible until its replacement arrives", () => {
  const old = mateEntriesChain(3, (before) =>
    known(before === null ? "7" : before === "7" ? "4" : null),
  );
  const pending = mateEntriesChain(
    3,
    (before) =>
      before === "8"
        ? { state: "reading" }
        : known(before === null ? "8" : before === "7" ? "4" : null),
    old.pages,
  );
  expect(pending.cursors).toContain("8");
  expect(pending.pages.slice(1)).toEqual([
    ...old.pages.slice(1),
    { before: "8", read: { state: "reading" } },
  ]);
  const next = mateEntriesChain(
    3,
    (before) => known(before === null ? "8" : before === "8" ? "5" : null),
    pending.pages,
  );
  expect(next.pages.map((page) => page.before)).toEqual([null, "8", "5"]);
});
