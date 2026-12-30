import type { MateEntriesPageRead } from "@t3tools/client-runtime/data";
import type { HqMateEntriesPage, HqMateEntryRow } from "@t3tools/shared/hqActivity";
import { minutesAgo } from "./time.fixtures";
import { sharedNameActivity } from "./activity.fixtures";

export const visitor: HqMateEntryRow = {
  id: "visit",
  at: minutesAgo(20),
  endedAt: minutesAgo(16),
  action: "mate_entered",
  way: "ssh",
  unknownWho: true,
  actor: { kind: "core" },
  outcome: "ok",
  appId: null,
  repo: null,
  number: null,
  subjectId: null,
  subjectLabel: null,
  sha: null,
};
const team = {
  ...visitor,
  id: "team",
  action: "diagnostic_session",
  actor: { kind: "operator" },
  unknownWho: false,
  way: null,
  subjectLabel: "journal",
  endedAt: minutesAgo(8),
  why: "A build stopped",
} satisfies HqMateEntryRow;
const gap = { ...visitor, id: "gap", action: "mate_unwatched", unknownWho: false, way: null };
const knock = {
  ...visitor,
  id: "knock",
  action: "mate_knocked",
  endedAt: null,
  way: null,
  fromService: "worker",
  times: 214,
};
const since = minutesAgo(14400);
export function entriesPage(
  entries: readonly HqMateEntryRow[],
  changes: Partial<HqMateEntriesPage> = {},
): HqMateEntriesPage {
  return {
    entries,
    next: null,
    keptSince: since,
    watchedUntil: null,
    changesReadUntil: null,
    ownedFrom: null,
    watchedSince: since,
    unwatchedSince: null,
    changesUnreadSince: null,
    nobodySince: null,
    inNow: [],
    ...changes,
  };
}
export const entriesNames = {
  ...sharedNameActivity.names,
  person: (id: string) => (id === "river" ? "River" : undefined),
};
function fixture(read: MateEntriesPageRead) {
  return {
    projectId: "wren",
    groupId: "design-project",
    mate: "mate",
    name: "Wren",
    back: () => {},
    names: entriesNames,
    pages: [{ before: null, read }],
    again: () => {},
    onOlder: () => {},
  };
}
function known(
  entries: readonly HqMateEntryRow[],
  changes?: Partial<HqMateEntriesPage>,
  stale = false,
) {
  return fixture({ state: "known", page: entriesPage(entries, changes), stale });
}
const visits = [
  visitor,
  { ...team, at: minutesAgo(90), endedAt: minutesAgo(78) },
  { ...knock, at: minutesAgo(1500) },
  { ...gap, at: minutesAgo(3000), endedAt: minutesAgo(2996) },
];
const river = { actor: { kind: "person", userId: "river" }, unknownWho: false } as const;
const inside = { ...visitor, id: "inside", at: minutesAgo(12), endedAt: null };
/** One of each kind, over three days; the last visit of ours is from before the hand-over below. */
const full: readonly HqMateEntryRow[] = [
  inside,
  { ...team, at: minutesAgo(60), endedAt: minutesAgo(48), why: "An agent did not start" },
  { ...visitor, ...river, id: "deploy", action: "mate_deployed", at: minutesAgo(110) },
  { ...visitor, ...river, id: "variable", action: "mate_variables_changed", at: minutesAgo(112) },
  { ...gap, at: minutesAgo(150), endedAt: minutesAgo(138) },
  { ...visitor, id: "terminal", way: "zerops", at: minutesAgo(1500), endedAt: minutesAgo(1488) },
  { ...knock, at: minutesAgo(1560) },
  { ...visitor, id: "code", way: "code", at: minutesAgo(1700), endedAt: minutesAgo(1625) },
  { ...team, id: "earlier", at: minutesAgo(1800), endedAt: minutesAgo(1797), why: null },
  { ...visitor, id: "first", at: minutesAgo(2900), endedAt: minutesAgo(2896) },
];
export const mateEntriesFixtures = {
  full: known(full, { inNow: [inside.id] }),
  "new-owner-visits": known(
    full.filter(({ id }) => id !== "earlier"),
    { inNow: [inside.id], ownedFrom: minutesAgo(100) },
  ),
  "visitor-ssh": known([visitor]),
  "visitor-zerops": known([{ ...visitor, way: "zerops" }]),
  "visitor-in-now": known([{ ...visitor, endedAt: null }], { inNow: [visitor.id] }),
  "visitor-last-seen": known([{ ...visitor, endedAt: null, seenAt: minutesAgo(4) }]),
  "team-with-reason": known([team]),
  "team-no-reason": known([{ ...team, action: "operator_entry", endedAt: null, why: null }]),
  "team-refused": known([
    { ...team, action: "mate_command_run", subjectLabel: "restart", outcome: "refused" },
  ]),
  "variable-changed": known([{ ...visitor, action: "mate_variables_changed" }]),
  "deployed-by-person": known([
    {
      ...visitor,
      action: "mate_deployed",
      actor: { kind: "person", userId: "river" },
      unknownWho: false,
    },
  ]),
  unwatched: known([gap]),
  "changes-unseen": known([{ ...gap, now: "changes", at: minutesAgo(4320) }]),
  knock: known([knock], { nobodySince: since }),
  "silent-now": known([], { unwatchedSince: minutesAgo(10), changesUnreadSince: minutesAgo(1540) }),
  nobody: known([], { nobodySince: since }),
  "not-kept": fixture({ state: "notKept" }),
  "no-watcher": known([], { watchedSince: null }),
  failed: fixture({ state: "failed", words: "Read failed" }),
  stale: known(visits, {}, true),
  older: known(visits, { next: "previous" }),
  reading: fixture({ state: "reading" }),
  "unknown-kind": known([
    { ...visitor, action: "mate_checked", unknownWho: false, actor: { kind: "unknown" } },
  ]),
  "new-owner": known([], { ownedFrom: minutesAgo(2880), nobodySince: minutesAgo(2880) }),
  colleague: fixture({ state: "withheld" }),
};
