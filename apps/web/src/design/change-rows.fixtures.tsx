import { EnvironmentId, ZeropsUserId } from "@t3tools/contracts";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { ComponentProps } from "react";

import type { TurnReport } from "~/components/chat/TurnReport";
import type { EvidenceFixture, FlowEvidence } from "./mount";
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

/**
 * Wren, a Mate of the Acme Docs project, the viewer's own and connected: what a result row's fix
 * is offered to, so its press stands as it does in the person's own conversation.
 */
const wrenProjectId = "design-wren";
const wrenEnvironmentId = EnvironmentId.make("design-wren");
const wrenEvidence: FlowEvidence = {
  viewer: {
    user: { id: ZeropsUserId.make("design-avery"), email: "avery@example.test" },
    activeOrganization: {
      id: "design-acme",
      name: "Acme",
      membershipId: "design-avery-membership",
      roleCode: "OWNER",
      canCreateProjects: true,
    },
  },
  atomSeeds: {
    candidates: {
      state: "known",
      asOf: { ordinal: 1, atMs: 0 },
      coverage: "complete",
      freshness: { kind: "live" },
      value: [
        {
          key: wrenProjectId,
          project: {
            id: wrenProjectId,
            name: "Wren",
            clientId: "design-acme",
            status: "ACTIVE",
          },
          group: "connected",
          environmentId: wrenEnvironmentId,
          presence: "known",
        },
      ],
    },
  },
};

const NOTHING_LATER = twoDraftReport.outcome.later;

const quietOutcome = {
  ...twoDraftReport.outcome,
  changes: [],
} satisfies ComponentProps<typeof TurnReport>["outcome"];

/** What zcp answers a first stand-up of a project whose setup files are not merged yet. */
const STANDUP_REFUSAL =
  "group has no 0 — AI Agent/import.yaml on main: the project's recipe is not merged yet, so there is nothing to stand up from";

/** The stand-up of a new Mate that stopped before it touched anything: its setup is not merged. */
export const standupStoppedReport: EvidenceFixture<ComponentProps<typeof TurnReport>> = {
  kind: "evidence",
  evidence: wrenEvidence,
  props: {
    onOpenImage: nothing,
    outcome: {
      ...quietOutcome,
      key: "outcome:standup-stopped",
      turnKey: "standup-stopped",
      notDone: [
        {
          key: "op:standup-1",
          subject: "development",
          word: "Failed",
          reason: STANDUP_REFUSAL,
          at: minutesAgo(3),
          standupStop: { code: "PREREQUISITE_MISSING" },
        },
      ],
      later: NOTHING_LATER,
    },
    facts: { mate: { projectId: wrenProjectId, groupId: "acme-docs" } },
  },
};

/** The project's setup change, open for review: the setup files `main` lacks. */
const SETUP_CHANGE = {
  ...readyDraft,
  repo: "group",
  mateProjectId: wrenProjectId,
  number: 1,
  title: "Add the docs site's setup files",
  updatedAt: minutesAgo(4),
  standing: { draft: null, change: { kind: "mergeable" } },
  may: ["review", "merge"],
} satisfies HqNavigationChange;

/** The same stop, where the result reads the project's open setup change: it waits on that. */
export const standupWaitsOnSetupReport: EvidenceFixture<ComponentProps<typeof TurnReport>> = {
  ...standupStoppedReport,
  props: {
    ...standupStoppedReport.props,
    facts: {
      ...standupStoppedReport.props.facts,
      changes: {
        groupId: "acme-docs",
        rows: [SETUP_CHANGE],
        reader: { mateName: "Wren", person: () => undefined, clock: (at) => at },
      },
    },
  },
};

/** A run that left things broken: a build that fails, and a database it could not create. */
export const brokenReport: EvidenceFixture<ComponentProps<typeof TurnReport>> = {
  kind: "evidence",
  evidence: wrenEvidence,
  props: {
    onOpenImage: nothing,
    outcome: {
      ...quietOutcome,
      key: "outcome:broken",
      turnKey: "broken",
      live: [
        {
          hostname: "docsdev",
          tone: "failed",
          word: "Build failing",
          version: null,
          url: null,
          at: minutesAgo(4),
          failure: {
            reason: "3 type errors in src/search/index.ts",
            at: minutesAgo(4),
            logLines: ["src/search/index.ts(14,7): error TS2322"],
          },
        },
      ],
      notDone: [
        {
          key: "op:import-1",
          subject: "searchdb",
          word: "Import failed",
          reason: "The project already has a service named searchdb",
          at: minutesAgo(6),
        },
      ],
      later: NOTHING_LATER,
    },
    facts: { mate: { projectId: wrenProjectId, groupId: "acme-docs" } },
  },
};
