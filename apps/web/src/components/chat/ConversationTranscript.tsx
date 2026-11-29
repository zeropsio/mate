import type { ComponentProps, ReactNode } from "react";
import { OpenMateProvider } from "../zerops/MateMessageRow";
import { ZeropsReadOnlyConversationFooter } from "../zerops/ZeropsReadOnlyConversationFooter";
import { KeptTimelines } from "./KeptTimelines";
import { ConversationWatchContext } from "./conversationWatch";

type WatcherFooter = Pick<
  ComponentProps<typeof ZeropsReadOnlyConversationFooter>,
  "environmentId" | "pendingApprovals" | "pendingUserInputs"
> & {
  readonly mateName: string | undefined;
  readonly ownerName: string | undefined;
};

export function ConversationTranscript({
  timeline,
  watcher,
  overlay,
}: {
  readonly timeline: ComponentProps<typeof KeptTimelines>;
  readonly watcher?: WatcherFooter | undefined;
  readonly overlay?: ReactNode;
}) {
  return (
    <>
      <ConversationWatchContext value={watcher !== undefined}>
        <div className="relative flex min-h-0 flex-1 flex-col">
          <OpenMateProvider>
            <KeptTimelines {...timeline} />
          </OpenMateProvider>
          {overlay}
        </div>
      </ConversationWatchContext>
      {watcher === undefined ? null : (
        <div
          className="shrink-0 ps-(--workspace-gutter-start) pe-(--workspace-gutter-end) pb-4 sm:pb-5"
          data-watcher-footer
        >
          <ZeropsReadOnlyConversationFooter
            environmentId={watcher.environmentId}
            pendingApprovals={watcher.pendingApprovals}
            pendingUserInputs={watcher.pendingUserInputs}
            readOnly={{
              notice:
                watcher.ownerName === undefined
                  ? "You can watch. Only a project operator can write."
                  : `${watcher.ownerName} is working with ${watcher.mateName ?? "this Mate"}. You can watch; only ${watcher.ownerName} can write.`,
              waitingLabel:
                watcher.ownerName === undefined
                  ? "Waiting for a project operator"
                  : `Waiting for ${watcher.ownerName}`,
            }}
          />
        </div>
      )}
    </>
  );
}
