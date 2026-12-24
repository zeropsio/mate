import type { ComponentProps, ReactNode } from "react";
import { cn } from "~/lib/utils";
import { ZeropsReadOnlyConversationFooter } from "../zerops/ZeropsReadOnlyConversationFooter";
import { ComposerBannerStack, type ComposerBannerStackItem } from "./ComposerBannerStack";
import { KeptTimelines } from "./KeptTimelines";
import { ConversationWatchContext } from "./conversationWatch";

type WatcherFooter = Pick<
  ComponentProps<typeof ZeropsReadOnlyConversationFooter>,
  "environmentId" | "pendingApprovals" | "pendingUserInputs"
> & {
  /** Whose Mate it is; undefined where nobody is named. */
  readonly ownerName: string | undefined;
  /** What stands above the owner's composer about the Mate itself, its verb included. */
  readonly banners?: ReadonlyArray<ComposerBannerStackItem> | undefined;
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
      {/* A watcher's footer stands under the list, never over it, so the list's foot has no
          composer to thin out beside (`conversation-scroll-fade`): without a floating composer to
          measure, the fade would fall back to its default height over the last messages. */}
      {/* A list kept out of sight may be wider than the open one (`KeptTimelines`): it is clipped
          here, never scrolled to. */}
      <div
        className={cn(
          "relative flex min-h-0 flex-1 flex-col overflow-x-clip",
          watcher !== undefined && "[--composer-fade:0px] [--composer-foot:0px]",
        )}
      >
        <KeptTimelines {...timeline} />
        <ConversationWatchContext value={watcher !== undefined}>{overlay}</ConversationWatchContext>
      </div>
      {watcher === undefined ? null : (
        <div
          className="shrink-0 ps-(--workspace-gutter-start) pe-(--workspace-gutter-end) pb-4 sm:pb-5"
          data-watcher-footer
        >
          {/* The composer's own box (`ComposerStandIn`'s shell): its strip and the watching line
              stand in it as one's own composer's do, never bare on the page under the timeline. */}
          <div
            className={cn(
              "chat-composer-glass-shell relative mx-auto w-full max-w-3xl",
              (watcher.banners?.length ?? 0) > 0 && "chat-composer-glass-shell-attached",
            )}
            data-slot="composer-shell"
          >
            <ComposerBannerStack className="relative z-0" items={watcher.banners ?? []} />
            <div className="chat-composer-glass-host relative z-10 w-full">
              <ZeropsReadOnlyConversationFooter
                environmentId={watcher.environmentId}
                pendingApprovals={watcher.pendingApprovals}
                pendingUserInputs={watcher.pendingUserInputs}
                readOnly={{
                  notice:
                    watcher.ownerName === undefined
                      ? "Only a project operator can write."
                      : `${watcher.ownerName}'s Mate. Only ${watcher.ownerName} can write.`,
                  waitingLabel:
                    watcher.ownerName === undefined
                      ? "Waiting for a project operator"
                      : `Waiting for ${watcher.ownerName}`,
                }}
              />
            </div>
          </div>
        </div>
      )}
    </>
  );
}
