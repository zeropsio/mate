import type { sendAway } from "@t3tools/client-runtime/zerops/composer/footerActions";
import { memo } from "react";
import { ComposerPrimaryActions } from "./ComposerPrimaryActions";
import { ContextWindowMeter, ContextWindowMeterPlaceholder } from "./ContextWindowMeter";
import { contextWindowActions } from "./ContextWindowMeter.logic";
import type { ContextWindowSnapshot } from "../../lib/contextWindow";

export const ComposerFooterPrimaryActions = memo(function ComposerFooterPrimaryActions(props: {
  compact: boolean;
  activeContextWindow: ContextWindowSnapshot | null;
  contextDefaultOpen?: boolean;
  autoCompactSetting: string | null;
  reserveContextWindowMeter: boolean;
  activeThreadModelDisplayName: string | null;
  isPreparingWorktree: boolean;
  pendingAction: {
    questionIndex: number;
    isLastQuestion: boolean;
    canAdvance: boolean;
    isResponding: boolean;
    isComplete: boolean;
  } | null;
  isRunning: boolean;
  showPlanFollowUpPrompt: boolean;
  promptHasText: boolean;
  isSendBusy: boolean;
  sendDisabledReason: string | null;
  sendHint: string | null;
  isConnecting: boolean;
  away: ReturnType<typeof sendAway>;
  unavailableAgentName: string | null;
  hasSendableContent: boolean;
  preserveComposerFocusOnPointerDown?: boolean;
  backgroundWork?: { readonly stopping: boolean; readonly onStop: () => void } | null;
  /** A person's Stop is in force (`conversationStop`): the Stop says so. */
  stopping?: boolean;
  onPreviousPendingQuestion: () => void;
  onInterrupt: () => void;
  onImplementPlanInNewThread: () => void;
  onCompactContext?: (() => void) | undefined;
  onStartFresh?: (() => void) | undefined;
  compactDisabled: boolean;
  compactDisabledReason: string | null;
}) {
  const contextActions = contextWindowActions({
    usage: props.activeContextWindow,
    onCompact: props.onCompactContext,
    onStartFresh: props.onStartFresh,
  });
  return (
    <>
      {contextActions ? (
        <ContextWindowMeter
          compact={props.compact}
          defaultOpen={props.contextDefaultOpen}
          usage={props.activeContextWindow}
          autoCompactSetting={props.autoCompactSetting}
          modelDisplayName={props.activeThreadModelDisplayName}
          {...contextActions}
          compactDisabled={props.compactDisabled}
          compactDisabledReason={props.compactDisabledReason}
        />
      ) : props.reserveContextWindowMeter ? (
        <ContextWindowMeterPlaceholder />
      ) : null}
      {props.isPreparingWorktree ? (
        <span className="text-secondary-label text-caption">Preparing worktree...</span>
      ) : null}
      <ComposerPrimaryActions
        compact={props.compact}
        pendingAction={props.pendingAction}
        isRunning={props.isRunning}
        showPlanFollowUpPrompt={props.showPlanFollowUpPrompt}
        promptHasText={props.promptHasText}
        isSendBusy={props.isSendBusy}
        sendDisabledReason={props.sendDisabledReason}
        sendHint={props.sendHint}
        isConnecting={props.isConnecting}
        away={props.away}
        unavailableAgentName={props.unavailableAgentName}
        isPreparingWorktree={props.isPreparingWorktree}
        hasSendableContent={props.hasSendableContent}
        preserveComposerFocusOnPointerDown={props.preserveComposerFocusOnPointerDown ?? false}
        backgroundWork={props.backgroundWork ?? null}
        stopping={props.stopping ?? false}
        onPreviousPendingQuestion={props.onPreviousPendingQuestion}
        onInterrupt={props.onInterrupt}
        onImplementPlanInNewThread={props.onImplementPlanInNewThread}
      />
    </>
  );
});
