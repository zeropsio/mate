import type { HqMateEntriesPage } from "@t3tools/shared/hqActivity";
import {
  mateEntriesId,
  mateEntriesLink,
  mateEntriesScope,
  type MateEntriesKey,
} from "../families/hqMateEntries.ts";
import type { Projection } from "../store.ts";
import { sameValue } from "./equal.ts";
import type { ActivityPageRead } from "./hqActivity.ts";
import { mineMates } from "./mate/index.ts";

export type MateEntriesPageRead =
  | Exclude<ActivityPageRead, { state: "known" }>
  | { readonly state: "notKept" }
  | { readonly state: "known"; readonly page: HqMateEntriesPage; readonly stale: boolean };

export const mateEntriesPage: Projection<MateEntriesKey, MateEntriesPageRead> = {
  name: "mateEntriesPage",
  keyOf: mateEntriesId,
  derive: (read, key) => {
    const mine = read.derived(mineMates, key.orgId);
    if (mine === undefined) return { state: "unread" };
    if (!mine.includes(key.projectId)) return { state: "withheld" };
    const fact = read.fact("hqMateEntries", mateEntriesId(key));
    const stream = read.stream(mateEntriesScope(key));
    const fault = read.fault(mateEntriesLink(key)) ?? stream.fault;
    if (fact.kind === "known")
      return fact.value === "notKept"
        ? { state: "notKept" }
        : { state: "known", page: fact.value, stale: fault !== null };
    if (fact.kind === "withheld" || fault?.outcome === "authoritative-denial")
      return { state: "withheld" };
    if (fault !== null) return { state: "failed", words: fault.message };
    return {
      state: stream.phase === "baselining" || stream.phase === "connecting" ? "reading" : "unread",
    };
  },
  equals: sameValue,
};

type Cursor = string | null;
interface DrawnPage {
  readonly before: Cursor;
  readonly read: MateEntriesPageRead;
}

export function mateEntriesChain(
  count: number,
  readPage: (before: Cursor) => MateEntriesPageRead,
  previous: readonly DrawnPage[] = [],
) {
  const pages: DrawnPage[] = [];
  const cursors = new Set<Cursor>();
  let before: Cursor = null;
  while (pages.length < count && !cursors.has(before)) {
    cursors.add(before);
    const read = readPage(before);
    if (read.state === "reading" || read.state === "unread") {
      const pending = pages.length;
      for (const old of previous.slice(pages.length, count)) {
        if (old.read.state !== "known" || cursors.has(old.before)) break;
        const held = readPage(old.before);
        if (held.state !== "known") break;
        cursors.add(old.before);
        pages.push({ before: old.before, read: held });
      }
      if (pages.length > pending) {
        // The page still being read stands last, so the list says it is not whole.
        pages.push({ before, read });
        break;
      }
    }
    pages.push({ before, read });
    if (read.state !== "known" || read.page.next === null) break;
    before = read.page.next;
  }
  return { pages, cursors: [...cursors] };
}
