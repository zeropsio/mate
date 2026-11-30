import {
  EnvironmentId,
  EventId,
  MessageId,
  ThreadId,
  TurnId,
  ZeropsUserId,
  type OrchestrationThreadActivity,
} from "@t3tools/contracts";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { type ComponentProps } from "react";
import { type ConversationTranscript } from "~/components/chat/ConversationTranscript";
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

const turnId = TurnId.make("open-inventory-draft");
const orgId = "design-org";
const appId = "inventory";
const projectId = "design-nova";
const serviceId = "design-service";
const mateKey = `${projectId}:${serviceId}`;
const thread = { environmentId, threadId: ThreadId.make("inventory-draft") };
const user = { id: ZeropsUserId.make("design-author"), email: "author@example.test" };
const activeOrganization = {
  id: orgId,
  name: "Inventory",
  membershipId: "design-author-membership",
  roleCode: "OWNER",
  canCreateProjects: true,
};
const project = { id: projectId, name: "Inventory - Nova", clientId: orgId, status: "ACTIVE" };
const change: HqNavigationChange = {
  number: 8,
  title: "Hide sold-out products",
  repo: "storefront",
  mateProjectId: projectId,
  updatedAt: "2026-11-20T09:14:27.000Z",
  state: "open",
  hasHead: true,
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
const opened = openCall("opened-draft", change.updatedAt, { service: "apppool-8" }, "completed", {
  service: "apppool-8",
  branch,
  pullRequest: change.number,
  pullRequestUrl: `https://hq.example.test/changes/${appId}/${change.repo}/${change.number}`,
  created: true,
});
const ask: ChatMessage = {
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

function draftConversation(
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

export const refusedChangeConversation = draftConversation([...refusals, opened], true);
export const unresolvedChangeConversation = draftConversation(refusals, false);
export const limitedChangeConversation = draftConversation([overLimit], false);
