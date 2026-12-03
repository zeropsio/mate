import { EnvironmentId, HqEnvironmentId, ZeropsUserId } from "@t3tools/contracts";
import { acceptingPreviewBuild } from "@t3tools/client-runtime/zerops/__fixtures__/acceptingPreviewBuild";
import { automaticChangeRecords } from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import type { AppAddress } from "@t3tools/client-runtime/zerops";
import type { HqJob } from "@t3tools/client-runtime/zerops/hq";
import type { HqChange } from "@t3tools/shared/hqChanges";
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

const askChange = {
  ...DRAFTS[0]!,
  standing: { draft: null, change: { kind: "mergeable" } },
  may: ["review", "ask", "drop"],
  asks: false,
  next: { move: "merge", who: "mergers" },
  mergeCandidates: ["ada"],
} satisfies HqNavigationChange;

export const askMergeReport = {
  ...twoDraftReport,
  outcome: {
    ...twoDraftReport.outcome,
    key: "outcome:ask-to-merge",
    turnKey: "ask-to-merge",
    changes: [{ repository: askChange.repo, number: askChange.number }],
  },
  facts: {
    changes: {
      groupId: "project",
      rows: [askChange],
      reader: {
        mateName: "Wren",
        userId: "dana",
        person: (id) => (id === "ada" ? "Ada K." : undefined),
        clock: (at) => at,
      },
    },
  },
} satisfies ComponentProps<typeof TurnReport>;

function previewBuildReport(key: string, change: HqNavigationChange) {
  return {
    ...askMergeReport,
    outcome: {
      ...askMergeReport.outcome,
      key: `outcome:${key}`,
      turnKey: key,
      changes: [{ repository: change.repo, number: change.number }],
    },
    facts: {
      changes: { ...askMergeReport.facts.changes, rows: [change] },
    },
  } satisfies ComponentProps<typeof TurnReport>;
}

const previewChange = { ...DRAFTS[0]!, title: "Colours" };
const previewBuild = {
  id: "preview-colours",
  repo: previewChange.repo,
  number: previewChange.number,
  head: acceptingPreviewBuild.head,
  at: previewChange.updatedAt,
};

export const previewBuildingReport = previewBuildReport("preview-building", {
  ...previewChange,
  standing: { draft: { kind: "accepting", reason: "building" }, change: null },
  may: ["stop", "drop"],
  asks: false,
  revision: { head: previewBuild.head, text: "Colours", state: "ready" },
  previewBuild: { ...acceptingPreviewBuild, ...previewBuild },
});

export const previewFailedReport = previewBuildReport("preview-failed", {
  ...previewChange,
  standing: { draft: { kind: "failed", notice: "taken" }, change: null },
  previewBuild: {
    ...previewBuild,
    origin: "accept",
    state: "failed",
    parts: [
      {
        part: acceptingPreviewBuild.steps[0].part,
        setup: "web",
        stage: "web.example.test",
        outcome: "failed",
        phase: "deploy",
        reason: "The service did not start",
      },
    ],
  },
});

const automaticAccept = automaticChangeRecords.accepted;
const acceptedNavigation = {
  ...readyDraft,
  title: automaticAccept.title,
  number: automaticAccept.number,
  updatedAt: automaticAccept.updatedAt,
  standing: automaticAccept.standing,
  acceptedVersion: automaticAccept.acceptedVersion,
  may: automaticAccept.may,
} satisfies HqNavigationChange;

export const acceptedBySettingReport = {
  ...askMergeReport,
  outcome: {
    ...askMergeReport.outcome,
    key: "outcome:accepted-by-setting",
    turnKey: "accepted-by-setting",
    changes: [{ repository: acceptedNavigation.repo, number: acceptedNavigation.number }],
  },
  facts: {
    changes: {
      ...askMergeReport.facts.changes,
      rows: [acceptedNavigation],
      ended: [automaticAccept],
    },
  },
} satisfies ComponentProps<typeof TurnReport>;

export const mergedAutomaticallyReport = {
  ...acceptedBySettingReport,
  outcome: {
    ...acceptedBySettingReport.outcome,
    key: "outcome:merged-automatically",
    turnKey: "merged-automatically",
  },
  facts: {
    changes: {
      ...acceptedBySettingReport.facts.changes,
      rows: [],
      ended: [
        {
          ...automaticChangeRecords.merged,
          work: {
            key: `c:${automaticChangeRecords.merged.repo}:${automaticChangeRecords.merged.number}`,
            state: "merged",
            stands: null,
          },
        },
      ],
    },
  },
} satisfies ComponentProps<typeof TurnReport>;

/** The same change, its release live in Production: its box says so, and nothing under it does. */
export const mergedLiveReport = {
  ...mergedAutomaticallyReport,
  outcome: {
    ...mergedAutomaticallyReport.outcome,
    key: "outcome:merged-live",
    turnKey: "merged-live",
  },
  facts: {
    changes: {
      ...mergedAutomaticallyReport.facts.changes,
      ended: mergedAutomaticallyReport.facts.changes.ended.map((change) => ({
        ...change,
        work: { ...change.work, state: "live" },
      })),
    },
  },
} satisfies ComponentProps<typeof TurnReport>;

export const readingWorkReport = {
  ...mergedLiveReport,
  facts: {
    changes: {
      ...mergedLiveReport.facts.changes,
      ended: mergedLiveReport.facts.changes.ended.map(({ work: _work, ...change }) => change),
      workReading: true,
    },
  },
} satisfies ComponentProps<typeof TurnReport>;

export const workWithoutVerdictReport = {
  ...readingWorkReport,
  facts: {
    changes: { ...readingWorkReport.facts.changes, workReading: false },
  },
} satisfies ComponentProps<typeof TurnReport>;

/** A change a colleague merged after you accepted it twice: its card's line names them. */
const { byRule: _byRule, ...personVersion } = automaticChangeRecords.merged.acceptedVersion;
const kanbanTitle = "Build a simple Bun Kanban board";
const kanbanVersions = [
  {
    ...personVersion,
    number: 2,
    title: kanbanTitle,
    acceptedAt: minutesAgo(41),
    acceptedBy: "dana",
  },
  {
    ...personVersion,
    number: 1,
    title: kanbanTitle,
    acceptedAt: minutesAgo(58),
    acceptedBy: "dana",
  },
] as const;
const kanbanMergedAt = minutesAgo(34);
const kanbanChange = {
  ...automaticChangeRecords.merged,
  number: 2,
  title: kanbanTitle,
  standing: { draft: null, change: { kind: "merged", reason: "in Mate" } },
  merge: { id: "merge-kanban", by: "ola", version: 2, via: "hq", state: "merged" },
  mergedSha: "e".repeat(40),
  mergedAt: kanbanMergedAt,
  closedAt: kanbanMergedAt,
  updatedAt: kanbanMergedAt,
  acceptedVersion: kanbanVersions[0],
  versions: kanbanVersions,
} satisfies HqChange;
const kanbanStageJob = {
  id: "stage-kanban",
  kind: "deploy",
  service: "web",
  sha: kanbanChange.mergedSha,
  ref: kanbanChange.mergedSha,
  state: "live",
  cause: "merge",
  reason: null,
  appVersionId: null,
  processId: null,
  requestedBy: null,
  at: minutesAgo(33),
  endedAt: minutesAgo(31),
  supersededBy: null,
} as const satisfies HqJob;
const kanbanEnvironments = [
  { id: HqEnvironmentId.make("stage"), tier: "stage", sources: ["main"], jobs: [kanbanStageJob] },
  {
    id: HqEnvironmentId.make("production"),
    tier: "production",
    sources: "release",
    jobs: [],
    release: {
      id: "rollout-v0.1.0",
      tag: "v0.1.0",
      planned: true,
      ended: true,
      landed: true,
      endedAt: minutesAgo(12),
      leftOut: [],
    },
  },
] as const;
export const mergedOnStageReport = {
  ...mergedAutomaticallyReport,
  outcome: {
    ...mergedAutomaticallyReport.outcome,
    key: "outcome:merged-stage",
    turnKey: "merged-stage",
    changes: [{ repository: kanbanChange.repo, number: kanbanChange.number }],
  },
  facts: {
    changes: {
      ...mergedAutomaticallyReport.facts.changes,
      reader: {
        ...mergedAutomaticallyReport.facts.changes.reader,
        person: (id) => (id === "ola" ? "Ola M." : id === "ada" ? "Ada K." : undefined),
      },
      ended: [
        {
          ...kanbanChange,
          work: {
            key: `c:${kanbanChange.repo}:${kanbanChange.number}`,
            state: "merged",
            stands: { stage: true, release: "pending", reason: null, liveIn: null },
          },
        },
      ],
      placement: {
        ladder: { mainStages: [kanbanEnvironments[0]], production: "mate" },
        environments: kanbanEnvironments,
      },
    },
  },
} satisfies ComponentProps<typeof TurnReport>;

/** The same change once its release is live in Production, the release it went out in named. */
export const mergedLiveHistoryReport = {
  ...mergedOnStageReport,
  outcome: {
    ...mergedOnStageReport.outcome,
    key: "outcome:merged-live-history",
    turnKey: "merged-live-history",
  },
  facts: {
    changes: {
      ...mergedOnStageReport.facts.changes,
      ended: mergedOnStageReport.facts.changes.ended.map((change) => ({
        ...change,
        work: {
          ...change.work,
          state: "live",
          stands: { ...change.work.stands, liveIn: "v0.1.0" },
        },
      })),
      releasesEnded: [
        {
          key: "v0.1.0-live",
          tag: "v0.1.0",
          outcome: "live",
          taggedAt: kanbanChange.updatedAt,
          endedAt: kanbanChange.updatedAt,
          cause: undefined,
          stillRuns: undefined,
        },
      ],
    },
  },
} satisfies ComponentProps<typeof TurnReport>;

export const draftAddressUrl = "https://apppool-9abc-4001.prg1.example.app/contact";
const draftHost = new URL(draftAddressUrl).hostname;
export const contactDraftAddress: AppAddress = {
  key: draftHost,
  host: draftHost,
  url: `https://${draftHost}`,
  kind: "draft",
  place: "draft",
  change: { repo: "web", number: 5 },
  answers: "unknown",
  tab: "Draft #5",
  line: ["Draft", "Add a contact page", "#5", "temporary"],
  versionKey: undefined,
};

export const resolveReportAddress = (url: string) =>
  url === draftAddressUrl
    ? { kind: "live" as const, href: url, address: contactDraftAddress, open: nothing }
    : null;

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
