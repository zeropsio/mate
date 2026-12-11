import {
  EnvironmentId,
  EventId,
  MessageId,
  ProjectId,
  ProviderInstanceId,
  ThreadId,
  TurnId,
  ZeropsUserId,
  type OrchestrationThread,
  type OrchestrationThreadActivity,
} from "@t3tools/contracts";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { ComponentProps } from "react";
import type { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import type { TimelineEntry } from "~/session-logic";
import type { ChatMessage } from "~/types";
import { fixtureMateLink, fixtureTimeline, type EvidenceFixture, type FlowEvidence } from "./mount";

const environmentId = EnvironmentId.make("design-conversation");
const entries: TimelineEntry[] = [
  {
    id: "ask",
    kind: "message",
    createdAt: "2026-11-20T09:12:00.000Z",
    message: {
      id: MessageId.make("ask"),
      role: "user",
      text: "Can you check why the inventory page keeps showing sold-out products?",
      turnId: null,
      createdAt: "2026-11-20T09:12:00.000Z",
      updatedAt: "2026-11-20T09:12:00.000Z",
      streaming: false,
    },
  },
  {
    id: "reply",
    kind: "message",
    createdAt: "2026-11-20T09:13:00.000Z",
    message: {
      id: MessageId.make("reply"),
      role: "assistant",
      text: "The inventory query includes products with zero stock. I’m updating the filter and checking what the page shows when the last item sells.",
      turnId: null,
      createdAt: "2026-11-20T09:13:00.000Z",
      updatedAt: "2026-11-20T09:13:00.000Z",
      streaming: false,
    },
  },
];
const ignore = () => undefined;

export const watchedConversation: ComponentProps<typeof ConversationTranscript> = {
  timeline: {
    open: "design-conversation",
    crewTimeline: null,
    timeline: {
      listRef: { current: null },
      timelineEntries: entries,
      routeThreadKey: "design-conversation",
      activeThreadEnvironmentId: environmentId,
      asker: "Avery",
      isWorking: false,
      activeTurnStartedAt: null,
      latestTurn: null,
      runningTurnId: null,
      onImageExpand: ignore,
      markdownCwd: undefined,
      resolvedTheme: "light",
      timestampFormat: "locale",
      workspaceRoot: undefined,
      anchorMessageId: null,
      onAnchorReady: ignore,
      contentInsetEndAdjustment: 0,
      liveFollowEnabled: true,
      watching: true,
      onIsAtEndChange: ignore,
      onPersonInput: ignore,
      onManualNavigation: ignore,
    },
  },
  watcher: {
    environmentId,
    mateName: "Willow",
    ownerName: "Avery",
    pendingApprovals: [],
    pendingUserInputs: [],
  },
};

/**
 * A screenshot's address in the answer's markdown (`public/design-fixtures`), drawn as a Mate's own
 * picture is: an address on its asset path holds a picture's room (`DirectMarkdownImage`). The path
 * stands in the fragment, so the fixture's own file is what loads.
 */
const origin = import.meta.url;
const shot = (name: string) =>
  `${new URL(`/design-fixtures/${name}.svg`, origin).href}#/api/assets/`;

/** The Mate answers with the page at a desktop's width and at a phone's, one after the other. */
const pictureEntries: TimelineEntry[] = [
  {
    id: "ask-pictures",
    kind: "message",
    createdAt: "2026-11-20T09:12:00.000Z",
    message: {
      id: MessageId.make("ask-pictures"),
      role: "user",
      text: "How does the status page look on a phone?",
      turnId: null,
      createdAt: "2026-11-20T09:12:00.000Z",
      updatedAt: "2026-11-20T09:12:00.000Z",
      streaming: false,
    },
  },
  {
    id: "reply-pictures",
    kind: "message",
    createdAt: "2026-11-20T09:14:00.000Z",
    message: {
      id: MessageId.make("reply-pictures"),
      role: "assistant",
      text: [
        "The cards stack on a phone, and the chart moves under them:",
        "",
        `![The status page on a desktop](${shot("status-wide")})`,
        `![The status page on a phone](${shot("status-phone")})`,
        "",
        "Nothing is cut off at 390 px.",
      ].join("\n"),
      turnId: null,
      createdAt: "2026-11-20T09:14:00.000Z",
      updatedAt: "2026-11-20T09:14:00.000Z",
      streaming: false,
    },
  },
];

export const pictureAnswerConversation: ComponentProps<typeof ConversationTranscript> = {
  ...watchedConversation,
  timeline: {
    ...watchedConversation.timeline,
    timeline: { ...watchedConversation.timeline.timeline, timelineEntries: pictureEntries },
  },
};

export const turnId = TurnId.make("open-inventory-draft");
const orgId = "design-org";
export const appId = "inventory";
const projectId = "design-nova";
const serviceId = "design-service";
const mateKey = `${projectId}:${serviceId}`;
export const thread = { environmentId, threadId: ThreadId.make("inventory-draft") };
const user = { id: ZeropsUserId.make("design-author"), email: "author@example.test" };
const activeOrganization = {
  id: orgId,
  name: "Inventory",
  membershipId: "design-author-membership",
  roleCode: "OWNER",
  canCreateProjects: true,
};
const project = { id: projectId, name: "Inventory - Nova", clientId: orgId, status: "ACTIVE" };
export const change: HqNavigationChange = {
  number: 8,
  title: "Hide sold-out products",
  repos: [{ repo: "storefront", hasHead: true }],
  mateProjectId: projectId,
  updatedAt: "2026-11-20T09:14:27.000Z",
  state: "open",
  standing: { draft: { kind: "ready" }, change: null },
  may: ["accept", "drop"],
  asks: true,
};
const branch = "hide-sold-out-products";
const hqRevision = { kind: "hq", incarnation: "conversation-fixture", revision: 1 } as const;
const zeropsRevision = { kind: "zerops", version: 1 } as const;
type Commit = NonNullable<FlowEvidence["account"]>["commits"][number];
type Baseline = Extract<Commit, { kind: "baseline-commit" }>;

function baseline(scope: Baseline["scope"], rows: Baseline["rows"]): Baseline {
  return {
    kind: "baseline-commit",
    scope,
    generation: 0,
    via: scope.startsWith("hq:") ? "hq-stream" : "zerops-read",
    members: rows.map(({ id }) => id),
    rows,
  };
}

function openCall(
  id: string,
  createdAt: string,
  input: { service: string } | { branch: string },
  status: "failed" | "completed",
  answer: object,
): OrchestrationThreadActivity {
  return {
    id: EventId.make(id),
    kind: "tool.completed",
    tone: "tool",
    summary: "Tool call",
    createdAt,
    turnId,
    payload: {
      toolCallId: id,
      status,
      data: {
        toolName: "zerops_workflow",
        input: { action: "open-change", title: change.title, ...input },
        zerops: { toolName: "zerops_workflow", resultText: JSON.stringify(answer) },
      },
    },
  };
}

const refusals = [
  openCall("refused-service", "2026-11-20T09:13:00.000Z", { service: "apppool-7" }, "failed", {
    code: "UNKNOWN",
    error: `The checkout has moved to ${branch}.`,
  }),
  openCall("refused-branch", "2026-11-20T09:13:29.000Z", { branch }, "failed", {
    code: "PREREQUISITE_MISSING",
    error: `No working copy was found for branch "${branch}".`,
  }),
];
const overLimit = openCall(
  "refused-limit",
  "2026-11-20T09:13:29.000Z",
  { branch: "work-6" },
  "failed",
  {
    code: "PREREQUISITE_MISSING",
    error:
      'Nothing was opened for "work-6": this Mate already holds, in "appdev", as many open drafts and changes as HQ allows there: draft #1 on "work-1" ("Work 1"), draft #2 on "work-2" ("Work 2"), draft #3 on "work-3" ("Work 3"), draft #4 on "work-4" ("Work 4"), draft #5 on "work-5" ("Work 5").',
    suggestion:
      'An open change must merge or an open draft must be discarded before another can be opened. You can close an abandoned draft of this Mate with zerops_workflow action="close-change" branch="<its branch>". Keep unrelated drafts separate. The branch you pushed is kept.',
    apiCode: "too_many_open",
    class: "refused",
    recovery: { tool: "zerops_workflow", action: "status" },
  },
);
export const opened = openCall(
  "opened-draft",
  change.updatedAt,
  { service: "apppool-8" },
  "completed",
  {
    service: "apppool-8",
    branch,
    pullRequest: change.number,
    pullRequestUrl: `https://hq.example.test/changes/${appId}/${change.number}`,
    created: true,
  },
);
export const ask: ChatMessage = {
  id: MessageId.make("handover-ask"),
  role: "user",
  text: "Can you open the inventory filter change for review?",
  turnId,
  createdAt: "2026-11-20T09:12:00.000Z",
  updatedAt: "2026-11-20T09:12:00.000Z",
  streaming: false,
};
const answer: ChatMessage = {
  id: MessageId.make("handover-answer"),
  role: "assistant",
  text: "I opened the draft for review. The inventory page now shows only products in stock.",
  turnId,
  createdAt: "2026-11-20T09:15:00.000Z",
  updatedAt: "2026-11-20T09:15:00.000Z",
  streaming: false,
};

export function draftConversation(
  calls: ReadonlyArray<OrchestrationThreadActivity>,
  recovered: boolean,
): EvidenceFixture<ComponentProps<typeof ConversationTranscript>> {
  const { threadKey, entries } = fixtureTimeline(thread, recovered ? [ask, answer] : [ask], calls);
  return {
    kind: "evidence",
    props: {
      timeline: {
        ...watchedConversation.timeline,
        open: threadKey,
        timeline: {
          ...watchedConversation.timeline.timeline,
          routeThreadKey: threadKey,
          timelineEntries: entries,
          latestTurn: {
            turnId,
            state: "completed",
            startedAt: ask.createdAt,
            completedAt: recovered ? answer.createdAt : calls.at(-1)!.createdAt,
          },
          asker: undefined,
          watching: false,
        },
      },
    },
    evidence: {
      viewer: { user, activeOrganization },
      account: {
        orgId,
        commits: [
          baseline(`zerops:${orgId}:organization-user:${orgId}`, [
            {
              family: "organizationUser",
              id: orgId,
              revision: zeropsRevision,
              value: {
                ...user,
                clientUserList: [
                  {
                    id: activeOrganization.membershipId,
                    clientId: orgId,
                    status: "ACTIVE",
                    roleCode: activeOrganization.roleCode,
                    canCreateProjects: true,
                  },
                ],
              },
            },
          ]),
          baseline(`zerops:${orgId}:projects`, [
            { family: "project", id: projectId, value: project, revision: zeropsRevision },
          ]),
          baseline(`hq:${orgId}:hq-apps`, [
            {
              family: "hqApp",
              id: appId,
              revision: hqRevision,
              value: {
                id: appId,
                name: activeOrganization.name,
                projectIds: [projectId],
                changes: recovered ? [change] : [],
              },
            },
          ]),
          baseline(`hq:${orgId}:hq-placements`, [
            {
              family: "placement",
              id: projectId,
              revision: hqRevision,
              value: {
                projectId,
                appId,
                name: "Nova",
                kind: "mate",
                mate: { face: "", madeBy: null, standupRequestedBy: null },
              },
            },
          ]),
          fixtureMateLink(orgId, projectId, mateKey, environmentId),
        ],
      },
      atomSeeds: {
        mates: new Map([
          [
            environmentId,
            {
              name: "Nova",
              projectId,
              tint: "sky",
              shape: "gem",
              project: undefined,
              projectUrl: "https://app.example.test/project/design-nova",
              connected: true,
            },
          ],
        ]),
        candidates: {
          state: "known",
          asOf: { ordinal: 1, atMs: 0 },
          coverage: "complete",
          freshness: { kind: "live" },
          value: [
            {
              key: projectId,
              project,
              group: "connected",
              environmentId,
              presence: "known",
            },
          ],
        },
      },
    },
    route: { path: "/conversation", entry: "/conversation" },
  };
}

export const refusedChangeConversation = draftConversation(
  [
    ...refusals,
    openCall("failed-no-error", "2026-11-20T09:13:45.000Z", { branch }, "failed", {
      code: "UNKNOWN",
    }),
    opened,
  ],
  true,
);
export const unresolvedChangeConversation = draftConversation(refusals, false);

// ── One draft: the held Draft's quiet note follows its commits; Merge keeps its card ─────────

const footerTurn = TurnId.make("one-draft-footer");
const footerAsk: ChatMessage = {
  id: MessageId.make("one-draft-ask"),
  role: "user",
  text: "Add a small footer that reads Sold out today.",
  turnId: footerTurn,
  createdAt: "2026-11-20T09:20:00.000Z",
  updatedAt: "2026-11-20T09:20:00.000Z",
  streaming: false,
};
const footerAnswer: ChatMessage = {
  id: MessageId.make("one-draft-answer"),
  role: "assistant",
  text: "The footer is on the same Draft, under the product list.",
  turnId: footerTurn,
  createdAt: "2026-11-20T09:21:10.000Z",
  updatedAt: "2026-11-20T09:21:10.000Z",
  streaming: false,
};
const oneDraftMode = {
  value: "one-draft",
  choices: [{ mode: "one-draft", may: true }],
  waiting: 0,
  hint: false,
} as const;
const heldDraft = {
  ...change,
  may: ["accept", "accept-merge", "drop"],
  movedAt: "2026-11-20T09:20:50.000Z",
} satisfies HqNavigationChange;
const detailOf = { body: "", comments: 0 };
const making = { key: `c:${change.number}`, title: change.title, state: "making", stands: null };

/** Where the held Draft stands: its note, Merge's check running, merged, and merged before its detail says so. */
type OneDraftStage = "held" | "checking" | "merged" | "merged-unread";

function oneDraftConversation(stage: OneDraftStage): ReturnType<typeof draftConversation> {
  const base = draftConversation([opened], true);
  const { threadKey, entries } = fixtureTimeline(
    thread,
    [ask, answer, footerAsk, footerAnswer],
    [opened],
  );
  const accepting = {
    ...heldDraft,
    standing: { draft: { kind: "accepting", reason: "building" }, change: null },
    may: ["stop"],
    asks: false,
  } satisfies HqNavigationChange;
  const mergedAt = "2026-11-20T09:23:00.000Z";
  const merged = {
    ...heldDraft,
    state: "merged",
    mergedAt,
    closedAt: mergedAt,
    updatedAt: mergedAt,
    standing: { draft: null, change: { kind: "merged" } },
    may: [],
    asks: false,
    work: { ...making, state: "merged" },
  };
  const listed = stage === "held" ? [heldDraft] : stage === "checking" ? [accepting] : [];
  const detail = {
    ...detailOf,
    ...(stage === "merged"
      ? merged
      : { ...(stage === "checking" ? accepting : heldDraft), work: making }),
  };
  const commits = base.evidence.account!.commits.map((commit) =>
    commit.kind === "baseline-commit" && commit.scope === `hq:${orgId}:hq-apps`
      ? baseline(commit.scope, [
          {
            family: "hqApp",
            id: appId,
            revision: hqRevision,
            value: {
              id: appId,
              name: activeOrganization.name,
              projectIds: [projectId],
              changes: listed,
              draftMode: oneDraftMode,
            },
          },
        ])
      : commit,
  );
  return {
    ...base,
    props: {
      timeline: {
        ...base.props.timeline,
        open: threadKey,
        timeline: {
          ...base.props.timeline.timeline,
          routeThreadKey: threadKey,
          timelineEntries: entries,
          latestTurn: {
            turnId: footerTurn,
            state: "completed",
            startedAt: footerAsk.createdAt,
            completedAt: footerAnswer.createdAt,
          },
        },
      },
    },
    evidence: {
      ...base.evidence,
      account: {
        ...base.evidence.account!,
        commits: [
          ...commits,
          baseline(`hq:${orgId}:hq-app-detail:${appId}`, [
            {
              family: "hqAppDetail",
              id: `${appId}/changes`,
              revision: hqRevision,
              // A prototype's record: the fields the card reads, not a whole HqChange.
              value: { kind: "changes", value: [detail], unread: 0 } as never,
            },
          ]),
        ],
      },
    },
  };
}

export const oneDraftHeldConversation = oneDraftConversation("held");
export const oneDraftCheckingConversation = oneDraftConversation("checking");
export const oneDraftMergedConversation = oneDraftConversation("merged");
export const oneDraftMergedUnreadConversation = oneDraftConversation("merged-unread");

export const limitedChangeConversation = draftConversation([overLimit], false);

// ── The asks a turn made: each its own card under the answer, open or answered ────────────────

const askTurnId = TurnId.make("keep-shop-code");
const askThread = { environmentId, threadId: ThreadId.make("shop-deploys") };
const asker = {
  id: ZeropsUserId.make("design-dana"),
  email: "dana@example.test",
  fullName: "Dana Reyes",
};
const askedBy = { kind: "person", subject: `zerops-user:${asker.id}` } as const;
const askedAt = "2026-11-20T09:20:00.000Z";
const answeredAt = Date.parse("2026-11-20T09:26:00.000Z");
const askRequest: ChatMessage = {
  id: MessageId.make("shop-ask"),
  role: "user",
  text: "Can you set up deploys for the shop? Keep its code wherever it lives now.",
  turnId: askTurnId,
  createdAt: "2026-11-20T09:18:00.000Z",
  updatedAt: "2026-11-20T09:18:00.000Z",
  streaming: false,
};
const askAnswer: ChatMessage = {
  id: MessageId.make("shop-answer"),
  role: "assistant",
  text: "Deploys are set up: every merge to main builds and goes to stage. I asked where the shop's code lives and for the payment key the checkout needs, and put the slow product search on the Board for later.",
  turnId: askTurnId,
  createdAt: "2026-11-20T09:24:00.000Z",
  updatedAt: "2026-11-20T09:24:00.000Z",
  streaming: false,
};

function askActivity(
  id: string,
  kind: string,
  createdAt: string,
  payload: object,
): OrchestrationThreadActivity {
  return {
    id: EventId.make(id),
    kind,
    tone: "info",
    summary: "Asked",
    createdAt,
    turnId: askTurnId,
    payload,
  };
}

const keyAsk = {
  key: "PAYMENT_SECRET_KEY",
  label: "Payment provider secret key",
  why: "The checkout signs each payment with it.",
};
/** zcp's call that asked for the key: the operation the vault ask's card stands for. */
const keyCall: OrchestrationThreadActivity = {
  id: EventId.make("shop-key-call"),
  kind: "tool.completed",
  tone: "tool",
  summary: "Tool call",
  createdAt: "2026-11-20T09:21:00.000Z",
  turnId: askTurnId,
  payload: {
    toolCallId: "shop-key-call",
    status: "completed",
    data: {
      toolName: "zerops_env",
      input: { action: "request", service: "api", ...keyAsk },
      zerops: {
        toolName: "zerops_env",
        resultText: JSON.stringify({
          requested: { ...keyAsk, scope: "service", serviceHostname: "api", sensitive: true },
        }),
      },
    },
  },
};

function askActivities(origin: "connected" | "open"): ReadonlyArray<OrchestrationThreadActivity> {
  return [
    askActivity("shop-origin", "origin.requested", askedAt, {
      requestId: "shop-origin",
      url: "https://github.com/northwind/shop.git",
      repo: "shop",
      reason: "Deploys build from where the code is kept.",
      state: origin,
      answer: origin === "open" ? null : { by: askedBy, at: answeredAt },
    }),
    keyCall,
    askActivity("shop-key", "vault.requested", "2026-11-20T09:21:01.000Z", {
      requestId: "shop-key",
      key: keyAsk.key,
      label: keyAsk.label,
      scope: { kind: "service", hostname: "api" },
      sensitive: true,
      reason: keyAsk.why,
      state: "saved",
      answer: { by: askedBy, at: answeredAt + 60_000 },
    }),
    askActivity("shop-search", "board.proposed", "2026-11-20T09:23:00.000Z", {
      requestId: "shop-search",
      title: "Speed up product search",
      brief: "Search scans every product on each keystroke; index the names instead.",
      state: "put",
      answer: { by: askedBy, at: answeredAt + 120_000 },
      taskId: null,
      plan: null,
      taskIds: null,
    }),
  ];
}

function askedThread(activities: ReadonlyArray<OrchestrationThreadActivity>): OrchestrationThread {
  return {
    id: askThread.threadId,
    projectId: ProjectId.make(projectId),
    title: "Shop deploys",
    modelSelection: { instanceId: ProviderInstanceId.make("claudeAgent"), model: "claude-opus" },
    runtimeMode: "full-access",
    interactionMode: "default",
    branch: null,
    worktreePath: null,
    latestTurn: null,
    createdAt: askRequest.createdAt,
    updatedAt: askAnswer.createdAt,
    archivedAt: null,
    settledOverride: null,
    settledAt: null,
    deletedAt: null,
    messages: [],
    proposedPlans: [],
    activities: [...activities],
    session: null,
  };
}

function askedConversation(
  origin: "connected" | "open",
  watching: boolean,
): EvidenceFixture<ComponentProps<typeof ConversationTranscript>> {
  const activities = askActivities(origin);
  const draft = draftConversation([], true);
  const { threadKey, entries } = fixtureTimeline(askThread, [askRequest, askAnswer], activities);
  const place = (requestId: string, createdAt: string) => ({
    requestId,
    turnId: askTurnId,
    createdAt,
  });
  return {
    ...draft,
    props: {
      ...(watching ? { watcher: { ...watchedConversation.watcher!, ownerName: "Dana" } } : {}),
      timeline: {
        ...draft.props.timeline,
        open: threadKey,
        timeline: {
          ...draft.props.timeline.timeline,
          routeThreadKey: threadKey,
          timelineEntries: entries,
          latestTurn: {
            turnId: askTurnId,
            state: "completed",
            startedAt: askRequest.createdAt,
            completedAt: askAnswer.createdAt,
          },
          watching,
          originAsks: [
            {
              ...place("shop-origin", askedAt),
              requestIds: ["shop-origin"],
            },
          ],
          boardAsks: [
            { ...place("shop-search", "2026-11-20T09:23:00.000Z"), taskId: null, put: [] },
          ],
        },
      },
    },
    evidence: {
      ...draft.evidence,
      viewer: { ...draft.evidence.viewer, user: watching ? user : asker },
      threads: [{ environmentId, thread: askedThread(activities) }],
    },
  };
}

export const settledAsksConversation = askedConversation("connected", false);
export const openAskConversation = askedConversation("open", false);
export const watchedAsksConversation = askedConversation("connected", true);
