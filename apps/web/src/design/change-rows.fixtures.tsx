import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { ComponentProps } from "react";

import type { TurnReport } from "~/components/chat/TurnReport";
import { minutesAgo } from "./time.fixtures";

const readyDraft = {
  repo: "web",
  mateProjectId: "mate",
  state: "open",
  hasHead: true,
  standing: { draft: { kind: "ready" }, change: null },
  may: ["accept", "drop"],
  asks: true,
} satisfies Omit<HqNavigationChange, "number" | "title" | "updatedAt">;

const DRAFTS = [
  { ...readyDraft, number: 5, title: "Add a contact page", updatedAt: minutesAgo(11) },
  { ...readyDraft, number: 6, title: "Add a health check", updatedAt: minutesAgo(7) },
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

export const draftAddressUrl = "https://apppool-9abc-4001.prg1.example.app/contact";
export const previewAddressUrl = "https://appstage-9abc-3000.prg1.example.app/contact";

export const resolveReportAddress = (url: string) =>
  url === draftAddressUrl ? { href: url, role: "draft" as const, open: nothing } : null;

export const draftAddressReport = {
  ...twoDraftReport,
  outcome: {
    ...twoDraftReport.outcome,
    changes: twoDraftReport.outcome.changes.slice(0, 1),
    live: [
      {
        hostname: "apppool-1",
        tone: "ok",
        word: "Dev server running",
        version: null,
        url: draftAddressUrl,
        at: minutesAgo(8),
        failure: null,
      },
    ],
  },
} satisfies ComponentProps<typeof TurnReport>;
