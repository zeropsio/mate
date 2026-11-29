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

const current = (candidate: typeof layout) =>
  ({
    number: candidate.number,
    state: "open",
    acceptedVersion: {
      number: candidate.version,
      title: candidate.title,
      acceptedAt: candidate.acceptedAt,
      head: "a".repeat(40),
    },
  }) satisfies Pick<HqNavigationChange, "number" | "state" | "acceptedVersion">;
const moved = {
  ...current(layout),
  acceptedVersion: { ...current(layout).acceptedVersion, number: 4 },
};

export const startAskFixtures = {
  "Q-one": { ask: one, changes: [current(layout)] },
  "Q-several": { ask: several, changes: [current(reports), current(layout)] },
  "Q-moved": { ask: one, changes: [moved] },
};
