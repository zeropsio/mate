import { EnvironmentId, ThreadId, ZeropsUserId } from "@t3tools/contracts";
import {
  acceptingPreviewBuild,
  handCheck,
} from "@t3tools/client-runtime/zerops/__fixtures__/acceptingPreviewBuild";
import { standingLiterals } from "@t3tools/client-runtime/zerops/__fixtures__/overviewStanding";
import { automaticChangeRecords } from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import type { AppAddress } from "@t3tools/client-runtime/data/projections/place";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { ComponentProps } from "react";

import type { TurnReport } from "~/components/chat/TurnReport";
import { handedChanges, type HandedRunWork } from "./handed-work.fixtures";
import type { EvidenceFixture, FlowEvidence } from "./mount";
import { minutesAgo } from "./time.fixtures";

const readyDraft = {
  repos: [{ repo: "web", hasHead: true }],
  mateProjectId: "mate",
  state: "open",
  ...standingLiterals.ready,
  may: ["accept", "drop"],
  open: null,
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
    changes: DRAFTS.map(({ number }) => ({ repository: "web", number })),
    cards: DRAFTS.map(({ number }) => ({ repository: "web", number })),
    crewTask: null,
    activity: [],
    later: {
      services: [],
      tasks: [],
      pages: [],
      views: [],
      files: [],
      answered: false,
    },
  },
  facts: {
    changes: handedChanges({
      groupId: "project",
      rows: DRAFTS,
      mate: { id: "pip", name: "Pip", tint: "slate", shape: "squircle" },
    }),
  },
  onOpenImage: nothing,
} satisfies ComponentProps<typeof TurnReport>;

/** What HQ says to Dana of Wren's changes: the base the states below vary. */
const readerWork = {
  groupId: "project",
  rows: [],
  mate: { id: "wren", name: "Wren", tint: "slate", shape: "squircle" },
  userId: "dana",
  people: { ada: "Ada K." },
} satisfies HandedRunWork;

/** A one-change result read by Dana, in Wren's conversation. */
const readerReport = {
  ...twoDraftReport,
  facts: { changes: handedChanges(readerWork) },
} satisfies ComponentProps<typeof TurnReport>;

function previewBuildReport(key: string, change: HqNavigationChange) {
  return {
    ...readerReport,
    outcome: {
      ...readerReport.outcome,
      key: `outcome:${key}`,
      turnKey: key,
      changes: [{ number: change.number }],
      cards: [{ number: change.number }],
    },
    facts: { changes: handedChanges({ ...readerWork, rows: [change] }) },
  } satisfies ComponentProps<typeof TurnReport>;
}

const previewChange = { ...DRAFTS[0]!, title: "Colours" };
const previewBuild = {
  id: "preview-colours",
  number: previewChange.number,
  repos: acceptingPreviewBuild.repos,
  at: previewChange.updatedAt,
};

export const previewBuildingReport = previewBuildReport("preview-building", {
  ...previewChange,
  ...standingLiterals.acceptingBuilding,
  revision: {
    heads: { web: acceptingPreviewBuild.repos[0].head },
    text: "Colours",
    state: "ready",
  },
  previewBuild: { ...acceptingPreviewBuild, ...previewBuild },
});

export const previewFailedReport = previewBuildReport("preview-failed", {
  ...previewChange,
  ...standingLiterals.failed,
  previewBuild: {
    ...previewBuild,
    origin: "accept",
    state: "failed",
    check: handCheck("failed", "deploy", false, "Check failed"),
    parts: [
      {
        repo: "web",
        part: acceptingPreviewBuild.steps[0].part,
        setup: "web",
        role: "changed",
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
  said: standingLiterals.mergeableWithRule.said,
  standing: automaticAccept.standing,
  acceptedVersion: automaticAccept.versions[0],
  may: automaticAccept.may,
} satisfies HqNavigationChange;

/** What HQ says of the change accepted on its own. */
const automaticAcceptWork = {
  ...readerWork,
  rows: [acceptedNavigation],
  ended: [automaticAccept],
} satisfies HandedRunWork;

const automaticAcceptReport = {
  ...readerReport,
  outcome: {
    ...readerReport.outcome,
    key: "outcome:accepted-automatically",
    turnKey: "accepted-automatically",
    changes: [{ number: acceptedNavigation.number }],
    cards: [{ number: acceptedNavigation.number }],
  },
  facts: { changes: handedChanges(automaticAcceptWork) },
} satisfies ComponentProps<typeof TurnReport>;

/** The same change merged, navigation no longer listing it. */
const mergedAutomaticallyWork = {
  ...automaticAcceptWork,
  rows: [],
  ended: [automaticChangeRecords.merged],
} satisfies HandedRunWork;

export const mergedAutomaticallyReport = {
  ...automaticAcceptReport,
  outcome: {
    ...automaticAcceptReport.outcome,
    key: "outcome:merged-automatically",
    turnKey: "merged-automatically",
  },
  facts: { changes: handedChanges(mergedAutomaticallyWork) },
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
    changes: handedChanges({
      ...mergedAutomaticallyWork,
      ended: mergedAutomaticallyWork.ended.map((change) => ({
        ...change,
        work: {
          key: `c:${change.number}`,
          title: change.title,
          state: "live",
          stands: null,
        },
      })),
    }),
  },
} satisfies ComponentProps<typeof TurnReport>;

/** A change a colleague merged after you accepted it twice: its card's line names them. */
export const draftAddressUrl = "https://apppool-9abc-4001.prg1.example.app/contact";
const draftHost = new URL(draftAddressUrl).hostname;
export const contactDraftAddress: AppAddress = {
  key: draftHost,
  host: draftHost,
  url: `https://${draftHost}`,
  kind: "draft",
  place: "draft",
  change: { number: 5 },
  state: "live",
  answers: "unknown",
  open: false,
  listed: false,
  tab: "Draft #5",
  line: ["Draft", "Add a contact page", "#5", "temporary"],
  versionKey: undefined,
};

export const resolveReportAddress = (url: string) =>
  url === draftAddressUrl
    ? { kind: "live" as const, href: url, address: contactDraftAddress, open: nothing }
    : null;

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
  repos: [{ repo: "group", hasHead: true }],
  mateProjectId: wrenProjectId,
  number: 1,
  title: "Add the docs site's setup files",
  updatedAt: minutesAgo(4),
  said: {
    ...standingLiterals.mergeableAuthor.said,
    now: {
      ...standingLiterals.mergeableAuthor.said.now,
      word: "setup-mergeable",
      line: "This setup needs someone to merge it.",
    },
    facts: { side: "setup" },
  },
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
      changes: handedChanges({
        groupId: "acme-docs",
        rows: [SETUP_CHANGE],
        mate: { id: "wren", name: "Wren", tint: "slate", shape: "squircle" },
      }),
    },
  },
};

/**
 * What Wren's conversation's browser shows (`browserAddressList`) beside a turn's report: its docs
 * dev site and its deployed stage; not search's dev site, whose tile opens a new tab instead.
 */
export const reportBrowser = {
  threadRef: { environmentId: wrenEnvironmentId, threadId: ThreadId.make("design-wren-chat") },
  addresses: [
    {
      key: "docsdev-a001-3000.prg1.zerops.app",
      host: "docsdev-a001-3000.prg1.zerops.app",
      url: "https://docsdev-a001-3000.prg1.zerops.app",
      place: "draft",
      kind: "dev",
      mate: { projectId: wrenProjectId, name: "Wren" },
      part: "docsdev",
      state: "live",
      answers: "serves",
      open: true,
      listed: true,
      tab: "Dev · docsdev",
      line: ["Dev", "docsdev"],
      versionKey: undefined,
    },
    {
      key: "docsstage-a001.prg1.zerops.app",
      host: "docsstage-a001.prg1.zerops.app",
      url: "https://docsstage-a001.prg1.zerops.app",
      place: "main",
      kind: "main",
      mate: { projectId: wrenProjectId, name: "Wren" },
      part: "docsstage",
      state: "live",
      answers: "serves",
      open: true,
      listed: true,
      tab: "Wren's app",
      line: ["Wren's app"],
      versionKey: undefined,
    },
  ] satisfies ReadonlyArray<AppAddress>,
};

/** A turn of Wren's that touched no change: two dev servers it left running and a stage it deployed. */
export const partsRunningReport: EvidenceFixture<ComponentProps<typeof TurnReport>> = {
  kind: "evidence",
  // Its Mate's runs report unread: each part stands as the turn saw it.
  evidence: { ...wrenEvidence, account: { orgId: "design-acme", commits: [] } },
  props: {
    onOpenImage: nothing,
    facts: { mate: { projectId: wrenProjectId, groupId: "design-docs" } },
    outcome: {
      ...quietOutcome,
      key: "outcome:parts-running",
      turnKey: "parts-running",
      live: [
        {
          hostname: "docsdev",
          tone: "ok",
          word: "Dev server running",
          url: "https://docsdev-a001-3000.prg1.zerops.app",
          at: minutesAgo(3),
          failure: null,
        },
        {
          hostname: "searchdev",
          tone: "ok",
          word: "Dev server running",
          url: "https://searchdev-a001-7700.prg1.zerops.app",
          at: minutesAgo(3),
          failure: null,
        },
        {
          hostname: "docsstage",
          tone: "ok",
          word: "Deployed",
          url: "https://docsstage-a001.prg1.zerops.app",
          at: minutesAgo(2),
          failure: null,
        },
      ],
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
        },
      ],
      later: NOTHING_LATER,
    },
    facts: { mate: { projectId: wrenProjectId, groupId: "acme-docs" } },
  },
};
