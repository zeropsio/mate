import type { ReactElement } from "react";

import { ComposerFoldedPromptRow } from "~/components/chat/ComposerFoldedPromptRow";
import { ComposerStandInDock } from "~/components/chat/ComposerStandIn";
import { ContextWindowMeter, useResumeCompactionHint } from "~/components/chat/ContextWindowMeter";
import { tryAnswerConversation } from "./conversation.fixtures";

const ignore = () => undefined;
const contextUsage = {
  updatedAt: "2026-11-20T09:14:00.000Z",
  usedTokens: 290_000,
  usedPercentage: 72.5,
  remainingTokens: 110_000,
  remainingPercentage: 27.5,
  meterWindow: 400_000,
  totalProcessedTokens: 2_340_000,
  autoCompactWindow: 400_000,
  maxTokens: 400_000,
  compactsAutomatically: true,
  autoCompactThreshold: 367_000,
};

export const returningToConversation = {
  mateName: "Nova",
  threadId: "inventory",
  usage: contextUsage,
  provider: "claudeAgent",
  now: "2026-11-20T10:24:00.000Z",
  phase: "ready",
  sending: false,
  pendingUserInputs: 0,
  detailLoading: false,
  readAlong: false,
} as const;

const plain = {
  usage: contextUsage,
  onOpenAutoCompactSetting: ignore,
  compactsBetweenTurns: true,
  compaction: { hint: null, onCompact: ignore, unavailable: null },
  onStartFresh: ignore,
};
const seen = {
  ...plain,
  compaction: {
    ...plain.compaction,
    hint: {
      mateName: returningToConversation.mateName,
      usedTokens: contextUsage.usedTokens,
      showDot: false,
      onOpened: ignore,
    },
  },
};

function ReturningContext() {
  const hint = useResumeCompactionHint(returningToConversation);
  return <ContextWindowMeter {...plain} compaction={{ ...plain.compaction, hint }} />;
}

function withContext(meter: ReactElement) {
  return {
    kind: "route",
    route: { path: "/conversation", entry: "/conversation" },
    props: {
      ...tryAnswerConversation,
      overlay: (
        <ComposerStandInDock>
          <div className="@container">
            <ComposerFoldedPromptRow
              words=""
              placeholder="Ask Nova anything…"
              availability={null}
              onExpand={ignore}
              tasksBadge={null}
              stashBadge={null}
              dictation={null}
              contextMeter={meter}
              sendDisabled
              onSend={ignore}
            />
          </div>
        </ComposerStandInDock>
      ),
    },
  } as const;
}

export const contextStates = {
  context: withContext(<ContextWindowMeter {...plain} />),
  "context-open": withContext(<ContextWindowMeter {...plain} defaultOpen />),
  "context-hint": withContext(<ReturningContext />),
  "context-hint-open": withContext(<ContextWindowMeter {...seen} defaultOpen />),
  "context-hint-seen": withContext(<ContextWindowMeter {...seen} />),
  "context-unavailable": withContext(
    <ContextWindowMeter
      {...seen}
      defaultOpen
      compaction={{ ...seen.compaction, unavailable: "Compacting is unavailable right now" }}
    />,
  ),
};
