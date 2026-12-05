import type { HqNavigationChange } from "@t3tools/shared/hqStream";

const mateProjectId = "harbor-wren";
const waiting = {
  repo: "web",
  state: "open",
  updatedAt: "2026-01-15T08:15:00.000Z",
  asks: true,
} as const;

export const sidebarReviewMarksFixture = {
  groupId: "harbor",
  projectName: "Harbor",
  mateProjectId,
  mateName: "Wren",
  changeStandings: [
    {
      ...waiting,
      number: 1,
      title: "Tidy the catalogue",
      mateProjectId: "harbor-former-mate",
      hasHead: true,
      standing: { draft: null, change: { kind: "mergeable" } },
      may: ["review", "merge", "drop"],
      work: {
        key: "c:web:1",
        state: "checked",
        stands: null,
        ask: { kind: "merge", since: waiting.updatedAt },
      },
    },
    {
      ...waiting,
      number: 2,
      title: "Add item filters",
      mateProjectId,
      hasHead: false,
      standing: { draft: { kind: "ready" }, change: null },
      may: ["accept", "drop"],
      work: {
        key: "c:web:2",
        state: "making",
        stands: null,
        ask: { kind: "accept", since: waiting.updatedAt },
      },
    },
  ] satisfies ReadonlyArray<HqNavigationChange>,
  releaseSummary: { total: 6, changeCount: 6, atLeast: false },
} as const;
