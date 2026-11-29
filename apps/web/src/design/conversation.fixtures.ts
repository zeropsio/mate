import { EnvironmentId, MessageId } from "@t3tools/contracts";
import { type ComponentProps } from "react";
import { type ConversationTranscript } from "~/components/chat/ConversationTranscript";
import { type TimelineEntry } from "~/session-logic";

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
