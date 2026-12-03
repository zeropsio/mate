import type { AppWorkRead, AppWorkRow } from "@t3tools/client-runtime/data";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { HqWork } from "@t3tools/shared/hqWork";

const mateProjectId = "harbor-wren";
const waiting = {
  repo: "web",
  state: "open",
  updatedAt: "2026-01-15T08:15:00.000Z",
  asks: true,
} as const;

const changeStandings = [
  {
    ...waiting,
    number: 1,
    title: "Tidy the catalogue",
    mateProjectId: "harbor-former-mate",
    hasHead: true,
    standing: { draft: null, change: { kind: "mergeable" } },
    may: ["review", "merge", "drop"],
  },
  {
    ...waiting,
    number: 2,
    title: "Add item filters",
    mateProjectId,
    hasHead: false,
    standing: { draft: { kind: "ready" }, change: null },
    may: ["accept", "drop"],
  },
] satisfies ReadonlyArray<HqNavigationChange>;

const rows = new Map(
  changeStandings.map((change): readonly [string, AppWorkRow] => {
    const key = `c:${change.repo}:${change.number}`;
    const checked = change.hasHead;
    return [
      key,
      {
        key,
        task: null,
        change: { repo: change.repo, number: change.number },
        title: change.title,
        state: checked ? "checked" : "making",
        ask: { kind: checked ? "merge" : "accept", since: change.updatedAt },
        mine: true,
        holder: { kind: "mate", id: change.mateProjectId },
        mate: checked ? null : mateProjectId,
        busy: [],
        failed: [],
        stands: null,
      },
    ];
  }),
);
const answer: HqWork = {
  phases: {
    making: ["c:web:2"],
    checked: ["c:web:1"],
    merged: [],
    live: [],
  },
  notStarted: [],
  release: {
    candidate: null,
    carries: [],
    gate: "closed",
    reason: "nothing-new",
    tag: null,
    inFlight: null,
    outside: 0,
  },
  live: null,
};

export const sidebarReviewMarksFixture = {
  groupId: "harbor",
  projectName: "Harbor",
  mateProjectId,
  mateName: "Wren",
  changeStandings,
  work: {
    answer,
    rows,
    observations: {},
    unavailable: false,
    reconnecting: false,
  } satisfies AppWorkRead,
  releaseSummary: { total: 6, changeCount: 6, atLeast: false },
} as const;
