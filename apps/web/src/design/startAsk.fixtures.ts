import type { StartAskValue } from "@t3tools/contracts";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

const layout = {
  number: 42,
  version: 3,
  title: "Layout",
  authorUserId: "dana",
  acceptedAt: "2026-11-29T08:15:00.000Z",
};
const reports = {
  number: 39,
  version: 2,
  title: "Reports",
  authorUserId: "ada",
  acceptedAt: "2026-11-28T10:30:00.000Z",
};
const one = {
  id: "start-1",
  repo: "web",
  work: "Search box",
  candidates: [layout],
  likely: layout.number,
  reason: "same-files",
} as const satisfies StartAskValue;
const several = {
  ...one,
  candidates: [layout, reports],
  likely: "main",
  reason: "nothing-in-common",
} as const satisfies StartAskValue;
/** From a zcp that names no work. */
const unnamed = {
  id: one.id,
  repo: one.repo,
  candidates: one.candidates,
  likely: "main",
  reason: "nothing-in-common",
} as const satisfies StartAskValue;

type Current = Pick<HqNavigationChange, "number" | "state" | "acceptedVersion"> &
  Partial<Pick<HqNavigationChange, "title" | "startPlace" | "acceptWish">>;
const current = (candidate: typeof layout): Current => ({
  number: candidate.number,
  state: "open",
  acceptedVersion: {
    number: candidate.version,
    title: candidate.title,
    acceptedAt: candidate.acceptedAt,
    heads: { web: "a".repeat(40) },
  },
});
/** Accepted again since zcp listed it: a newer version, under a title its author changed. */
const newer: Current = {
  ...current(layout),
  acceptedVersion: {
    number: 4,
    title: "Layout and spacing",
    acceptedAt: "2026-11-29T09:40:00.000Z",
    heads: { web: "b".repeat(40) },
  },
};
const merged: Current = { number: layout.number, state: "merged" };

/** zcp with capability "place": the places HQ admits for new work, in zcp's order. */
/**
 * The work needs #42, whose unaccepted work stands on version 3: a Draft on it waits for the
 * Accept, and main is no place, since it lacks the code the work needs (zcp b69). Work needing a
 * Draft whose Accepted version holds its current work starts on it with no card.
 */
const needsFirst = {
  ...one,
  why: "needs",
  places: [
    { place: "into", change: 42 },
    { place: "on", change: 42 },
  ],
} as const satisfies StartAskValue;
const setToMerge = {
  ...one,
  why: "set-to-merge",
  places: [
    { place: "into", change: 42 },
    { place: "main", without: [42] },
  ],
} as const satisfies StartAskValue;
const sameFiles = {
  ...one,
  why: "same-files",
  places: [
    { place: "into", change: 42 },
    { place: "on", change: 42, version: 3 },
    // zcp b69's main row names every open Draft it leaves out.
    { place: "main", without: [42] },
  ],
} as const satisfies StartAskValue;
const firstOpen: Current = { ...current(layout), title: "Layout", startPlace: "accept_first" };
const severalRepositories: Current = { ...firstOpen, startPlace: "multi_repository" };
const nowAccepted: Current = { ...newer, title: "Layout and spacing", startPlace: "accepted" };

export const startAskFixtures = {
  "P-accept-first": { ask: needsFirst, changes: [firstOpen] },
  "P-several-repositories": { ask: needsFirst, changes: [severalRepositories] },
  "P-accepted-since": { ask: needsFirst, changes: [nowAccepted] },
  "P-set-to-merge": { ask: setToMerge, changes: [{ ...current(layout), acceptWish: "merge" }] },
  "P-accept-alone": { ask: setToMerge, changes: [{ ...current(layout), acceptWish: "change" }] },
  "P-accept-live": { ask: setToMerge, changes: [{ ...current(layout), acceptWish: "live" }] },
  "P-same-files-accepted": {
    ask: sameFiles,
    changes: [{ ...current(layout), acceptWish: "merge" }],
  },
  "P-accept-ended": { ask: setToMerge, changes: [current(layout)] },
  "P-same-files": { ask: sameFiles, changes: [current(layout)] },
  "P-merged": { ask: setToMerge, changes: [merged] },
  "Q-one": { ask: one, changes: [current(layout)] },
  "Q-several": { ask: several, changes: [current(reports), current(layout)] },
  "Q-unnamed": { ask: unnamed, changes: [current(layout)] },
  "Q-newer": { ask: one, changes: [newer] },
  "Q-merged": { ask: one, changes: [merged] },
  "Q-one-left": { ask: several, changes: [current(reports), merged] },
};
