import type { ComponentProps } from "react";

import { ComposerFoldedPromptRow } from "~/components/chat/ComposerFoldedPromptRow";
import { ComposerStandInDock } from "~/components/chat/ComposerStandIn";
import { ContextWindowMeter } from "~/components/chat/ContextWindowMeter";
import { tryAnswerConversation } from "./conversation.fixtures";

const ignore = () => undefined;
export const contextUsage = {
  updatedAt: "2026-11-20T09:14:00.000Z",
  usedTokens: 177_000,
  usedPercentage: 44.25,
  remainingTokens: 223_000,
  remainingPercentage: 55.75,
  meterWindow: 400_000,
  totalProcessedTokens: 2_340_000,
  autoCompactWindow: 400_000,
  maxTokens: 400_000,
  compactsAutomatically: true,
  autoCompactThreshold: null,
};

const plain = {
  usage: contextUsage,
  autoCompactSetting: "Settings → Providers → Claude",
  compaction: { hint: null, onCompact: ignore, unavailable: null },
  onStartFresh: ignore,
};
const suggestion = {
  ...plain,
  compaction: {
    ...plain.compaction,
    hint: { mateName: "Nova", onKeepFullHistory: ignore },
  },
};

function withContext(meter: ComponentProps<typeof ContextWindowMeter>) {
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
              contextMeter={<ContextWindowMeter {...meter} />}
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
  context: withContext(plain),
  "context-open": withContext({ ...plain, defaultOpen: true }),
  "context-hint": withContext(suggestion),
  "context-hint-open": withContext({ ...suggestion, defaultOpen: true }),
  "context-unavailable": withContext({
    ...suggestion,
    defaultOpen: true,
    compaction: { ...suggestion.compaction, unavailable: "Compacting is unavailable right now" },
  }),
};
