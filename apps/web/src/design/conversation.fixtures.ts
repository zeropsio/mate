import { EnvironmentId, MessageId, TurnId, ZeropsUserId } from "@t3tools/contracts";
import { type ComponentProps } from "react";
import { type ConversationTranscript } from "~/components/chat/ConversationTranscript";
import { type TimelineEntry } from "~/session-logic";
import type { EvidenceFixture } from "./mount";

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

const turnId = TurnId.make("describe-change");
const orgId = "design-org";
const projectId = "design-nova";
const refusedAt = [
  "2026-11-20T09:13:00.000Z",
  "2026-11-20T09:13:29.000Z",
  "2026-11-20T09:13:58.000Z",
  "2026-11-20T09:14:27.000Z",
];
const refusals = refusedAt.map((createdAt, index): TimelineEntry => {
  const callId = `describe-${index}`;
  return {
    kind: "operation",
    id: callId,
    createdAt,
    operation: {
      key: `op:${callId}`,
      kind: "error",
      phase: "failed",
      anchorAt: createdAt,
      anchorActivityId: callId,
      turnId,
      subject: "Workflow",
      kicker: "Error",
      voice: "Workflow failed.",
      voiceSource: "mate",
      statusWord: "Failed",
      changeRefused: {
        class: "refused",
        error: "The Mate's state has no Preview build facts for this repository.",
        suggestion:
          "Wait for the Mate's link to HQ to provide the repository state, then try again.",
      },
      steps: [],
      links: [],
      callIds: [callId],
      hasResult: true,
    },
  };
});

export const refusedChangeConversation: EvidenceFixture<
  ComponentProps<typeof ConversationTranscript>
> = {
  kind: "evidence",
  props: {
    timeline: {
      ...watchedConversation.timeline,
      timeline: {
        ...watchedConversation.timeline.timeline,
        timelineEntries: [
          {
            id: "handover-ask",
            kind: "message",
            createdAt: "2026-11-20T09:12:00.000Z",
            message: {
              id: MessageId.make("handover-ask"),
              role: "user",
              text: "Can you open the change for review?",
              turnId,
              createdAt: "2026-11-20T09:12:00.000Z",
              updatedAt: "2026-11-20T09:12:00.000Z",
              streaming: false,
            },
          },
          ...refusals,
        ],
        latestTurn: {
          turnId,
          state: "completed",
          startedAt: "2026-11-20T09:12:00.000Z",
          completedAt: "2026-11-20T09:14:27.000Z",
        },
        asker: undefined,
        watching: false,
      },
    },
  },
  evidence: {
    viewer: {
      user: { id: ZeropsUserId.make("design-author"), email: "author@example.test" },
      activeOrganization: {
        id: orgId,
        name: "Inventory",
        membershipId: "design-author-membership",
        roleCode: "OWNER",
        canCreateProjects: true,
      },
    },
    account: { orgId, commits: [] },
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
            project: { id: projectId, name: "Nova", clientId: orgId, status: "ACTIVE" },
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
