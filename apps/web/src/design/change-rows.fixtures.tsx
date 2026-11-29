import type { FlowPullRequest } from "@t3tools/client-runtime/zerops";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { ComponentProps } from "react";

import type { TurnReport } from "~/components/chat/TurnReport";
import type { ProjectWaits } from "~/components/zerops/project/ProjectWaits";
import { MateFace } from "~/components/zerops/primitives/MateFace";

const readyDraft = {
  repo: "web",
  mateProjectId: "mate",
  state: "open",
  hasHead: true,
  updatedAt: "2026-01-15T08:15:00.000Z",
  standing: { draft: { kind: "ready" }, change: null },
  may: ["accept", "drop"],
  asks: true,
} satisfies Omit<HqNavigationChange, "number" | "title">;

const DRAFTS = [
  { ...readyDraft, number: 5, title: "Add a contact page" },
  { ...readyDraft, number: 6, title: "Add a health check" },
];

const nothing = () => {};

export const twoDraftReport = {
  outcome: {
    key: "outcome:two-drafts",
    turnKey: "two-drafts",
    live: [],
    landed: [],
    checks: null,
    pictures: [],
    created: [],
    notDone: [],
    planLeft: [],
    changes: DRAFTS.map(({ repo, number }) => ({ repository: repo, number })),
    crewTask: null,
    activity: [],
    later: {
      services: [],
      changes: [],
      tasks: [],
      pages: [],
      views: [],
      files: [],
      answered: false,
    },
  },
  facts: {
    changes: {
      groupId: "project",
      rows: DRAFTS,
      reader: { mateName: "Pip", person: () => undefined, clock: (at) => at },
    },
  },
  onOpenImage: nothing,
} satisfies ComponentProps<typeof TurnReport>;

const pulls = DRAFTS.map((draft): FlowPullRequest => ({
  ...draft,
  repository: draft.repo,
  kind: "code",
  url: undefined,
  merged: false,
  mergedAt: undefined,
  headSha: undefined,
  baseBranch: "main",
  line: `${draft.repo} #${draft.number}`,
}));

export const twoDraftWaits = {
  groups: [
    {
      wait: {
        kind: "review",
        key: "review:mate",
        mate: {
          projectId: "mate",
          name: "Pip",
          tint: "sky",
          shape: "pick",
          face: "needs",
          kind: "change",
          reviewCounts: { drafts: 2, changes: 0 },
        },
        change: { groupId: "project", repository: "web", number: 6, title: "Add a health check" },
      },
      face: <MateFace size={20} state="needs" tint="sky" />,
      onVerb: nothing,
      rows: pulls,
    },
  ],
  onOpenChange: nothing,
} satisfies ComponentProps<typeof ProjectWaits>;
