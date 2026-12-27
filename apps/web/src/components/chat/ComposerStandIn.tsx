/**
 * Where the composer stands while its conversation opens, before who writes there is known: the
 * composer's dock as `ChatView` draws it, holding the composer's room (`ComposerRoomHeld`), so the
 * conversation's own footer takes its place in the same frame, in the same place.
 */
import { useState, type ReactNode } from "react";

import { cn } from "~/lib/utils";
import {
  COMPOSER_ATTACHMENT_RUNS_CLASS_NAME,
  COMPOSER_ATTACHMENT_SLOT_CLASS_NAME,
  COMPOSER_PROMPT_TYPE_CLASS_NAME,
} from "./composerTypography";
import { useComposerRoom } from "../useComposerOverlayInsets";
import { heldDraftRuns } from "./ComposerRoom.logic";

/**
 * Where the composer stands while its conversation opens, drawn as `ChatView` draws the composer's
 * dock: the room it holds takes the conversation's place in the same frame.
 */
export function ComposerStandInDock({
  children,
  held = false,
  question,
}: {
  readonly children: ReactNode;
  /** The room held unseen (`ComposerRoomHeld`). */
  readonly held?: boolean;
  /** What stands over the box of a Mate nothing was asked yet: both mid-page, as its draft draws them. */
  readonly question?: ReactNode;
}) {
  const [dock, setDock] = useState<HTMLDivElement | null>(null);
  useComposerRoom(question === undefined ? dock : null);
  return (
    <div
      className={cn(
        "pointer-events-none absolute",
        question === undefined
          ? "inset-x-0 bottom-0 z-20 pt-6 sm:pt-7"
          : "inset-0 z-20 flex items-center pt-draft-lead",
      )}
      data-composer-stand-in=""
      ref={setDock}
    >
      <div className="w-full ps-(--workspace-gutter-start) pe-(--workspace-gutter-end)">
        <div className="pointer-events-auto relative z-10">
          {question === undefined ? null : (
            <div className="absolute inset-x-0 bottom-full pb-9">{question}</div>
          )}
          <div className="relative">
            <div
              data-room-held={held ? "" : undefined}
              data-slot="composer-shell"
              className="chat-composer-glass-shell relative mx-auto w-full max-w-3xl transition-opacity duration-200 ease-out-strong data-room-held:invisible"
            >
              <div className="chat-composer-glass-host relative z-10 w-full">
                <div className="relative z-10">{children}</div>
              </div>
            </div>
            <div
              aria-hidden
              className="h-[calc(env(safe-area-inset-bottom)+1rem)] in-data-keyboard:h-2! sm:h-[calc(env(safe-area-inset-bottom)+1.25rem)]"
            />
          </div>
        </div>
      </div>
    </div>
  );
}

/**
 * The composer's room while who writes in the conversation is not known
 * (`conversationFooter`): the card at the composer's size with nothing in it — no field, no
 * caret, no buttons — its shell unseen (`data-room-held`), so whichever comes, the
 * composer or someone else's strip, takes its place without the page moving or anything taken
 * back.
 */
export function ComposerRoomHeld({
  draft = "",
  open = false,
}: {
  readonly draft?: string;
  /** Unfolded at a phone's width too, as a new conversation's composer comes. */
  readonly open?: boolean;
}) {
  return (
    <div aria-hidden className="mx-auto w-full min-w-0 max-w-3xl" data-composer-room-held="">
      <div className="relative">
        <div className="group relative z-10 p-px">
          {/* At a phone's width the composer comes folded to one line: its room is that line's,
              where the open composer's room stood 98 px taller and the conversation dropped by
              that as the composer came. */}
          <div
            className={cn(
              "flex items-center justify-between gap-2 px-3 py-2 sm:hidden",
              open && "hidden",
            )}
          >
            <span className={cn("min-w-0 flex-1 truncate", COMPOSER_PROMPT_TYPE_CLASS_NAME)}>
              &nbsp;
            </span>
            <span className="size-8 shrink-0" />
          </div>
          <div
            className={cn("relative px-3 pt-3.5 pb-2 sm:px-4 sm:pt-4", !open && "max-sm:hidden")}
          >
            <div className={COMPOSER_PROMPT_TYPE_CLASS_NAME}>
              {/* The draft laid out as the editor will lay it out (`heldDraftRuns`), unseen. */}
              <div
                className={cn(
                  "block max-h-50 max-sm:max-h-66 min-h-17.5 w-full overflow-hidden whitespace-pre-wrap wrap-break-word leading-relaxed",
                  COMPOSER_ATTACHMENT_RUNS_CLASS_NAME,
                )}
              >
                {heldDraftRuns(draft).map((run, at) =>
                  run.kind === "text" ? (
                    // oxlint-disable-next-line react/no-array-index-key -- runs have no identity
                    <span key={at}>{run.text}</span>
                  ) : (
                    // oxlint-disable-next-line react/no-array-index-key -- runs have no identity
                    <span
                      className={COMPOSER_ATTACHMENT_SLOT_CLASS_NAME}
                      data-attachment-slot=""
                      key={at}
                    >
                      <span
                        className={run.kind === "picture" ? "block h-20 w-20" : "block h-20 w-42"}
                      />
                    </span>
                  ),
                )}
              </div>
            </div>
          </div>
          <div
            className={cn(
              "flex min-w-0 flex-nowrap items-center justify-end gap-2 pt-1.5 pe-3 pb-3 ps-3.5",
              !open && "max-sm:hidden",
            )}
          >
            <span className="size-9 shrink-0 sm:size-8" />
          </div>
        </div>
      </div>
    </div>
  );
}
