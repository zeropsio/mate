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

type Current = Pick<HqNavigationChange, "number" | "state" | "acceptedVersion">;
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

export const startAskFixtures = {
  "Q-one": { ask: one, changes: [current(layout)] },
  "Q-several": { ask: several, changes: [current(reports), current(layout)] },
  "Q-unnamed": { ask: unnamed, changes: [current(layout)] },
  "Q-newer": { ask: one, changes: [newer] },
  "Q-merged": { ask: one, changes: [merged] },
  "Q-one-left": { ask: several, changes: [current(reports), merged] },
};
