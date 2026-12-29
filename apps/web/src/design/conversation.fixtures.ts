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
import { automaticChangeRecords } from "@t3tools/client-runtime/zerops/__fixtures__/changeNotices";
import { hqFiled } from "@t3tools/client-runtime/zerops/__fixtures__/hqTaskFiled";
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import type { ComponentProps } from "react";
import type { ConversationTranscript } from "~/components/chat/ConversationTranscript";
import type { TimelineEntry } from "~/session-logic";
import type { ChatMessage } from "~/types";
import { fixtureMateLink, fixtureTimeline, type EvidenceFixture, type FlowEvidence } from "./mount";
import { navigationApps } from "./navigation-apps.fixtures";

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
    ownerName: "Avery",
    pendingApprovals: [],
    pendingUserInputs: [],
  },
};

const undelivered = (
  id: string,
  createdAt: string,
  text: string,
  state: "refused" | "unknown",
): TimelineEntry => ({
  id,
  kind: "message",
  createdAt,
  message: {
    id: MessageId.make(id),
    role: "user",
    text,
    turnId: TurnId.make(`run-${id}`),
    createdAt,
    updatedAt: createdAt,
    streaming: false,
    notDelivered: { state },
  },
});

/** Two messages that did not arrive, neither with a reason: one refused, one whose send broke off. */
export const undeliveredConversation: ComponentProps<typeof ConversationTranscript> = {
  timeline: {
    ...watchedConversation.timeline,
    timeline: {
      ...watchedConversation.timeline.timeline,
      timelineEntries: [
        ...entries,
        undelivered(
          "ask-refused",
          "2026-11-20T09:20:00.000Z",
          "Show how many are left, too.",
          "refused",
        ),
        undelivered(
          "ask-unknown",
          "2026-11-20T09:24:00.000Z",
          "And sort the list by name.",
          "unknown",
        ),
      ],
      // Both runs came and ended: that alone never says the agent had the message.
      latestTurn: {
        turnId: TurnId.make("run-ask-unknown"),
        state: "error",
        startedAt: "2026-11-20T09:24:00.000Z",
        completedAt: "2026-11-20T09:24:10.000Z",
      },
      routeThreadKey: `${environmentId}:design-undelivered`,
      watching: false,
    },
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

/**
 * A picture from another site, as a text an agent read can carry one: on a dev server the fixture's
 * own file at the page's IPv6 loopback address, an origin of its own that still answers there, so
 * Show loads it; on a deployed page, which has no port and no second origin serving the fixture, an
 * example site's address (a portless `[::1]` address never reaches the picture renderer).
 */
const foreignShot = (name: string) => {
  const at = new URL(`/design-fixtures/${name}.svg`, origin);
  if (at.port === "") return `https://pictures.example.com/${name}.svg`;
  at.hostname = "[::1]";
  return at.href;
};

/** The Mate's own screenshot beside a picture from another site its answer quotes. */
const remotePictureEntries: TimelineEntry[] = [
  pictureEntries[0]!,
  {
    id: "reply-remote-picture",
    kind: "message",
    createdAt: "2026-11-20T09:14:00.000Z",
    message: {
      id: MessageId.make("reply-remote-picture"),
      role: "assistant",
      text: [
        "Here is the status page on a phone, as I checked it:",
        "",
        `![The status page on a phone](${shot("status-phone")})`,
        "",
        "The library's README shows the same layout:",
        "",
        `![The layout in the README](${foreignShot("status-wide")})`,
      ].join("\n"),
      turnId: null,
      createdAt: "2026-11-20T09:14:00.000Z",
      updatedAt: "2026-11-20T09:14:00.000Z",
      streaming: false,
    },
  },
];

export const remotePictureConversation: ComponentProps<typeof ConversationTranscript> = {
  ...watchedConversation,
  timeline: {
    ...watchedConversation.timeline,
    timeline: { ...watchedConversation.timeline.timeline, timelineEntries: remotePictureEntries },
  },
};

/** The answer in one sentence, its picture, then how to try it: its last line names the page. */
const tryEntries: TimelineEntry[] = [
  pictureEntries[0]!,
  {
    id: "reply-try",
    kind: "message",
    createdAt: "2026-11-20T09:14:00.000Z",
    message: {
      id: MessageId.make("reply-try"),
      role: "assistant",
      text: [
        "The status page now stacks its cards on a phone, the chart under them.",
        "",
        `![The status page on a phone](${shot("status-phone")})`,
        "",
        "**Try it:** [open the status page](https://status-design.example.test/status) on your phone. Nothing is cut off at 390 px.",
      ].join("\n"),
      turnId: null,
      createdAt: "2026-11-20T09:14:00.000Z",
      updatedAt: "2026-11-20T09:14:00.000Z",
      streaming: false,
    },
  },
];

/** The reader's own conversation: its Try it opens beside it. */
export const tryAnswerConversation: ComponentProps<typeof ConversationTranscript> = {
  timeline: {
    ...pictureAnswerConversation.timeline,
    timeline: {
      ...pictureAnswerConversation.timeline.timeline,
      timelineEntries: tryEntries,
      // A conversation's route key, `<environment>:<thread>`, as a scoped thread reads it.
      routeThreadKey: `${environmentId}:design-try`,
      watching: false,
    },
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
const project = {
  id: projectId,
  name: "Inventory - Nova",
  clientId: orgId,
  status: "ACTIVE" as const,
};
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
  open: null,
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
const opened = openCall("opened-draft", change.updatedAt, { service: "apppool-8" }, "completed", {
  service: "apppool-8",
  branch,
  pullRequest: change.number,
  pullRequestUrl: `https://hq.example.test/changes/${appId}/${change.number}`,
  created: true,
});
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

/** The turn's change HQ lists, and the person's words and the Mate's answer around its calls. */
interface DraftTurn {
  /** Navigation's record of it; none where it is no longer open. */
  readonly change: HqNavigationChange | null;
  readonly ask: ChatMessage;
  readonly answer: ChatMessage;
  /** The application's detail records of its changes, where the state reads them. */
  readonly detail?: ReadonlyArray<HqChange>;
}

function draftConversation(
  calls: ReadonlyArray<OrchestrationThreadActivity>,
  recovered: boolean,
  turn: DraftTurn = { change, ask, answer },
): EvidenceFixture<ComponentProps<typeof ConversationTranscript>> {
  const { threadKey, entries } = fixtureTimeline(
    thread,
    recovered ? [turn.ask, turn.answer] : [turn.ask],
    calls,
  );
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
            startedAt: turn.ask.createdAt,
            completedAt: recovered ? turn.answer.createdAt : calls.at(-1)!.createdAt,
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
          ...navigationApps(
            orgId,
            [
              {
                id: appId,
                name: activeOrganization.name,
                projectIds: [projectId],
                changes: recovered && turn.change !== null ? [turn.change] : [],
              },
            ],
            hqRevision,
          ),
          ...(turn.detail === undefined
            ? []
            : [
                baseline(`hq:${orgId}:hq-app-detail:${appId}`, [
                  {
                    family: "hqAppDetail",
                    id: `${appId}/changes`,
                    revision: hqRevision,
                    value: { kind: "changes", value: turn.detail, unread: 0 },
                  },
                ]),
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

export const limitedChangeConversation = draftConversation([overLimit], false);

/** #8 landed, and its landing carried #7, which this turn opened: HQ closed #7 with it. */
const holderLanded: HqChange = {
  ...automaticChangeRecords.merged,
  appId,
  number: 8,
  title: "Hide sold-out products",
  mateProjectId: projectId,
};
const carriedChange: HqChange = {
  ...automaticChangeRecords.merged,
  appId,
  number: 7,
  title: "Show stock counts",
  mateProjectId: projectId,
  state: "closed",
  mergedAt: null,
  closedAt: "2026-11-20T09:40:00.000Z",
  landedWith: 8,
  work: { key: "c:7", title: "Show stock counts", state: "ended", stands: null },
};
const carriedAsk: ChatMessage = {
  ...ask,
  id: MessageId.make("carried-ask"),
  text: "Show how many of each product are left in stock.",
};
const carriedAnswer: ChatMessage = {
  ...answer,
  id: MessageId.make("carried-answer"),
  text: "I opened #7, which shows the stock count beside each product.",
};
export const carriedChangeConversation = draftConversation(
  [
    openCall("opened-carried", carriedAsk.createdAt, { branch: "stock-counts" }, "completed", {
      branch: "stock-counts",
      pullRequest: carriedChange.number,
      pullRequestUrl: `https://hq.example.test/changes/${appId}/${carriedChange.number}`,
      created: true,
    }),
  ],
  true,
  { change: null, ask: carriedAsk, answer: carriedAnswer, detail: [carriedChange, holderLanded] },
);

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
  text: "Deploys are set up: every merge builds and goes to stage. I asked where the shop's code lives and for the payment key the checkout needs, and put the slow product search on the Board for later.",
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

// ── A task put from the conversation stands after the item it was put at ─────────────────────

const putTurn = TurnId.make("shop-photos");
const laterTurn = TurnId.make("shop-banner");
const putThread = { environmentId, threadId: ThreadId.make("shop-photos") };
const said = (
  id: string,
  role: ChatMessage["role"],
  turnId: TurnId,
  at: string,
  text: string,
): ChatMessage => ({
  id: MessageId.make(id),
  role,
  text,
  turnId,
  createdAt: at,
  updatedAt: at,
  streaming: false,
});
const putMessages = [
  said(
    "photos-ask",
    "user",
    putTurn,
    "2026-11-20T09:30:00.000Z",
    "Product photos load slowly on phones. What would help?",
  ),
  said(
    "photos-answer",
    "assistant",
    putTurn,
    "2026-11-20T09:33:00.000Z",
    "Serving smaller pictures to phones would help most. That is a change of its own, so it can wait for the Board.",
  ),
  said(
    "banner-ask",
    "user",
    laterTurn,
    "2026-11-20T09:40:00.000Z",
    "Meanwhile, change the sale banner to say 20 % off.",
  ),
  said(
    "banner-answer",
    "assistant",
    laterTurn,
    "2026-11-20T09:41:00.000Z",
    "The banner says 20 % off now, on the dev copy.",
  ),
];
// Put from the photos answer while the banner was being asked about: its put time falls after the
// banner ask, so a clock would stand it there; the item it was put at stands it under the answer.
const putTask: HqAppTask = {
  id: "61",
  title: "Serve smaller product photos to phones",
  label: "a conversation",
  url: null,
  state: "queued",
  mate: null,
  position: 1,
  requestedBy: null,
  createdAt: "2026-11-20T09:40:30.000Z",
  startedAt: null,
  endedAt: null,
  spentUsd: null,
  workedMs: null,
  detail: null,
  change: null,
  pullRequest: null,
  link: null,
  brief: "Resize each product photo for phones and serve the small one there.",
  taker: null,
  source: {
    kind: "conversation",
    putBy: user.id,
    mateProjectId: projectId,
    conversationId: putThread.threadId,
    itemId: "photos-answer",
    title: "Serve smaller product photos to phones",
  },
  ...hqFiled("61", "Serve smaller product photos to phones", "queued", null),
};

function putConversation(): EvidenceFixture<ComponentProps<typeof ConversationTranscript>> {
  const draft = draftConversation([], true);
  const { threadKey, entries: putEntries } = fixtureTimeline(putThread, putMessages, []);
  return {
    ...draft,
    props: {
      timeline: {
        ...draft.props.timeline,
        open: threadKey,
        timeline: {
          ...draft.props.timeline.timeline,
          routeThreadKey: threadKey,
          timelineEntries: putEntries,
          latestTurn: {
            turnId: laterTurn,
            state: "completed",
            startedAt: putMessages[2]!.createdAt,
            completedAt: putMessages[3]!.createdAt,
          },
        },
      },
    },
    evidence: {
      ...draft.evidence,
      account: {
        ...draft.evidence.account!,
        commits: [
          ...draft.evidence.account!.commits,
          baseline(`hq:${orgId}:app-tasks:${JSON.stringify([orgId, appId])}`, [
            {
              family: "hqAppTasks",
              id: JSON.stringify([orgId, appId]),
              revision: hqRevision,
              value: { tasks: [putTask] },
            },
          ]),
        ],
      },
    },
  };
}

export const putAtItemConversation = putConversation();
