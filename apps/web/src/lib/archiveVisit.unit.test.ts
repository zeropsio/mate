import type { EnvironmentId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { ARCHIVES_AT_ONCE, makeArchiveVisit, type ArchiveVisitState } from "./archiveVisit";

const mates = (count: number) =>
  Array.from({ length: count }, (_, index) => `mate-${String(index)}` as EnvironmentId);

function visit(inMemory: ReadonlyArray<EnvironmentId> = []) {
  const held = new Set<EnvironmentId>();
  const asked: EnvironmentId[] = [];
  const deadlines = new Set<() => void>();
  let state: ArchiveVisitState = { settled: new Set(), failed: new Map() };
  const made = makeArchiveVisit({
    due: (id) => !inMemory.includes(id),
    hold: (id) => {
      held.add(id);
      asked.push(id);
      return () => held.delete(id);
    },
    changed: (next) => {
      state = next;
    },
    after: (_delayMs, run) => {
      deadlines.add(run);
      return () => deadlines.delete(run);
    },
  });
  const passDeadlines = () => {
    for (const run of [...deadlines]) run();
  };
  return { ...made, held, asked, passDeadlines, state: () => state };
}

// witness: apps/web/src/lib/archiveVisit.ts | reading.size < ARCHIVES_AT_ONCE && →
it("WL-ARCHIVEFEW: The archive of eighty Mates is read a few at a time, and each Mate is let go once it answered; breaks: opening the archive connects every Mate of the organisation at once", () => {
  const all = mates(80);
  const read = visit();
  read.see(all);
  let most = 0;
  while (read.held.size > 0) {
    most = Math.max(most, read.held.size);
    const [environmentId] = read.held;
    read.answered({ environmentId: environmentId!, failure: null });
  }
  expect(most).toBe(ARCHIVES_AT_ONCE);
  expect(read.asked).toEqual(all);
  expect(read.state()).toEqual({ settled: new Set(all), failed: new Map() });
});

// witness: apps/web/src/lib/archiveVisit.ts | if (failure !== null) failed.set(id, failure); → if (failure !== null) failed.clear();
it("WL-ARCHIVESILENT: A Mate that refused its archive or did not answer in time is said by itself, and is read again when asked; breaks: its chats are missing with nothing to say so", () => {
  const [silent, refusing] = mates(2) as [EnvironmentId, EnvironmentId];
  const read = visit();
  read.see([silent, refusing]);
  read.answered({ environmentId: refusing, failure: { message: "Update it.", final: true } });
  expect(read.held).toEqual(new Set([silent]));
  read.passDeadlines();
  expect(read.held.size).toBe(0);
  expect([...read.state().failed]).toEqual([
    [refusing, "Update it."],
    [silent, "The Mate did not answer in time."],
  ]);
  read.again(silent);
  expect(read.held).toEqual(new Set([silent]));
  expect(read.state().failed.has(silent)).toBe(false);
});

// witness: apps/web/src/lib/archiveVisit.ts | if (!options.due(id)) { → if (options.due === undefined) {
it("WL-ARCHIVEKEPT: A Mate whose archive is in memory is not connected for it; breaks: every return to the archive asks all Mates again", () => {
  const [known, unread] = mates(2) as [EnvironmentId, EnvironmentId];
  const read = visit([known]);
  read.see([known, unread]);
  expect(read.asked).toEqual([unread]);
  expect(read.state().settled).toEqual(new Set([known]));
});

// witness: apps/web/src/lib/archiveVisit.ts | if (!wanted.includes(id)) { → if (wanted.length === 0) {
it("WL-ARCHIVELEFT: A Mate that stopped or was taken away is let go at once, and every Mate when the archive closes; breaks: a connection outlives the page or the right it was opened with", () => {
  const [gone, kept] = mates(2) as [EnvironmentId, EnvironmentId];
  const read = visit();
  read.see([gone, kept]);
  read.see([kept]);
  expect(read.held).toEqual(new Set([kept]));
  read.close();
  expect(read.held.size).toBe(0);
});
