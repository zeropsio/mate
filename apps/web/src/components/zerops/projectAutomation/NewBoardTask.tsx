/**
 * **New task**, the Board's head press: a dialog that is a composer for the task — its title on a
 * line of its own and its brief in the composer's editor (`BoardTaskFields`) — and *Put on board*,
 * which puts the task on the Board itself (source `board`, no conversation behind it). Offered to
 * everyone who sees the application (`BoardOffers.put`). It is the composer's task as written put
 * from no conversation: the same check and write (`useManualTaskPut`), for any Mate, not urgent.
 *
 * The draft lives while the Board is drawn and nowhere else: each draft has its own id, the card
 * its put is recorded and sent under (`boardPutRequestId`), so a second press or a Try again after
 * a lost answer is the same put and HQ makes one task. Its pictures wait in the composer's draft
 * store under that id (`useBriefPictures`), kept first at the put, each named in the brief where
 * it stands. Esc or a press beside the dialog closes it and keeps the draft, pictures too, for the
 * next New task; Cancel drops it. The dialog stays open while HQ is
 * asked and until the Board read after HQ's answer holds the task (`appTaskPut` done): then it
 * closes, and the task stands in Backlog from HQ's own answer, never drawn ahead of it. HQ's refusal
 * is said in place, the draft kept to send again; where HQ's answer was lost, the draft is kept as
 * it was sent, since its task may exist.
 */
import { BACKLOG_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { BOARD_BRIEF_MAX } from "@t3tools/shared/hqIntake";
import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import { PlusIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { useComposerDraftStore, useComposerThreadDraft } from "~/composerDraftStore";
import { DraftId } from "~/composerDraftId";
import { picturesBlockReason } from "~/lib/composerPictures";
import { randomUUID } from "~/lib/utils";
import { BRIEF_PICTURE_CHARACTERS, briefOfDraft, briefOverBy } from "~/zerops/boardBrief";
import { ANY_MATE_NORMAL, manualTaskPut } from "~/zerops/composerTask";
import { useBoardOffers } from "~/zerops/useBoardTasks";
import { useManualTaskPut } from "~/zerops/useComposerTask";

import { Button } from "../../ui/button";
import { Dialog, DialogFooter, DialogPanel, DialogPopup } from "../../ui/dialog";
import { Failure } from "../../ui/failure";
import { Text } from "../../ui/text";
import { workingWords } from "../../settings/taskSourcesSettings.logic";
import { ComposerAttachFilesButton } from "../../chat/ComposerAttachFilesButton";
import { PUT_ON_BOARD } from "../board/BoardAskCard";
import { BoardTaskFields, useBriefPictures } from "../board/BoardTaskFields";

interface Draft {
  /** The card its put is recorded and sent under: one per draft. */
  readonly id: string;
  readonly title: string;
  readonly brief: string;
}

const freshDraft = (): Draft => ({ id: randomUUID(), title: "", brief: "" });

/** Where a draft's pictures wait in the composer's draft store: under the draft's own id. */
export const draftPictures = (id: string): DraftId => DraftId.make(`board-task:${id}`);

/** A draft's pictures let go. */
const dropPictures = (id: string) =>
  useComposerDraftStore.getState().clearComposerContent(draftPictures(id));

/** Said to a screen reader once the Board holds the task a put made. */
const PUT_SAID = "Put on the Board.";

/**
 * The Board's New task for application `appId`: keyed by it where it is drawn, so no draft follows
 * the person to another application. Drawn while the person's access is still read (HQ decides
 * again at the press); nothing where the rules say they may not put.
 */
export function NewBoardTask({ appId }: { readonly appId: string }) {
  const offers = useBoardOffers(appId);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => freshDraft());
  const [said, setSaid] = useState("");
  const manual = useManualTaskPut(appId, draft.id);
  const { put } = manual;
  // A draft's pictures go with it — put, dropped, or the Board left: none waits in the store.
  useEffect(() => () => dropPictures(draft.id), [draft.id]);
  // Put, and the Board read after HQ's answer holds it: the dialog closes, a new draft waits.
  if (put.kind === "done") {
    setDraft(freshDraft());
    setOpen(false);
    setSaid(PUT_SAID);
  }
  if (offers?.put === false) return null;
  const putting = put.kind === "working";
  // Esc or a press beside it: the draft waits for the next New task.
  const close = () => {
    if (!putting) setOpen(false);
  };
  const cancel = () => {
    if (putting) return;
    setDraft(freshDraft());
    setOpen(false);
  };
  return (
    <>
      <Button
        onClick={() => {
          setSaid("");
          setOpen(true);
        }}
        size="sm"
        variant="secondary"
      >
        <PlusIcon aria-hidden="true" />
        New task
      </Button>
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
      <Dialog
        onOpenChange={(next) => {
          if (!next) close();
        }}
        open={open}
      >
        <NewBoardTaskView
          brief={draft.brief}
          onBrief={(brief) => {
            setDraft((now) => ({ ...now, brief }));
          }}
          onCancel={cancel}
          onPut={
            manual.ready
              ? () => {
                  const images =
                    useComposerDraftStore.getState().getComposerDraft(draftPictures(draft.id))
                      ?.images ?? [];
                  const checked = manual.check({
                    title: draft.title,
                    draft: draft.brief,
                    pictures: images,
                    choice: ANY_MATE_NORMAL,
                  });
                  if (checked.kind === "ready")
                    void manual.send(
                      checked.request,
                      images.map((image) => image.file),
                    );
                }
              : undefined
          }
          pictures={draftPictures(draft.id)}
          onTitle={(title) => {
            setDraft((now) => ({ ...now, title }));
          }}
          put={put}
          title={draft.title}
        />
      </Dialog>
    </>
  );
}

/**
 * The footer's quiet line, one line held at a phone's width: where the put stands, a brief too long
 * to keep (its pictures counted, and said so), HQ's refusal in HQ's words, a lost answer's way on,
 * a file that did not go in, or pictures still being fitted.
 */
function StatusLine({
  put,
  over,
  pictures,
  refused,
  preparing,
}: {
  readonly put: TaskWriteAction;
  readonly over: number;
  /** How many pictures the brief holds. */
  readonly pictures: number;
  /** Why a file pasted, dropped or picked did not go in; `null`: none was refused. */
  readonly refused: string | null;
  /** Why it cannot be put while its pictures are fitted; `null`: they are ready. */
  readonly preparing: string | null;
}) {
  switch (put.kind) {
    case "working":
      return workingWords("task-put");
    case "failed":
      return <Failure cause={put.words} role="alert" size="line" />;
    case "unresolved":
      return <Failure cause="HQ may have it. Try again or cancel." role="alert" size="line" />;
    case "idle":
    case "done":
      if (refused !== null) return <Failure cause={refused} role="alert" size="line" />;
      if (over > 0)
        return (
          <Text render={<span />} variant="error">
            {`${over.toLocaleString("en")} characters past the ${BOARD_BRIEF_MAX.toLocaleString("en")} a brief holds${pictures === 0 ? "." : `, each picture counted as ${String(BRIEF_PICTURE_CHARACTERS)}.`}`}
          </Text>
        );
      return preparing ?? `It waits in ${BACKLOG_WORD} until someone takes it.`;
  }
}

/**
 * The dialog, inside its `Dialog`, drawn from what it is handed: the title, the brief, and its
 * presses. A composer's width on a desk, the whole width at a phone's.
 */
export function NewBoardTaskView({
  title,
  brief,
  put,
  onCancel,
  onTitle,
  onBrief,
  onPut,
  pictures,
}: {
  readonly title: string;
  readonly brief: string;
  /** Where its pictures wait in the composer's draft store (`draftPictures`). */
  readonly pictures: DraftId;
  /** Where its put stands (`appTaskPut`). */
  readonly put: TaskWriteAction;
  /** Drops the draft and closes. */
  readonly onCancel: () => void;
  readonly onTitle: (title: string) => void;
  readonly onBrief: (brief: string) => void;
  /** Puts it; absent while no HQ or application is known. */
  readonly onPut: (() => void) | undefined;
}) {
  const putting = put.kind === "working";
  // HQ's answer was lost: its task may exist under this draft's id, so the draft is what was sent.
  const sent = put.kind === "unresolved";
  const [refused, setRefused] = useState<string | null>(null);
  const briefPictures = useBriefPictures({
    draft: pictures,
    brief,
    onBrief: (next) => {
      setRefused(null);
      onBrief(next);
    },
    onError: setRefused,
  });
  const { images } = useComposerThreadDraft(pictures);
  const preparing = picturesBlockReason(images);
  const over = briefOverBy(brief, images);
  // The composer's own check of a task as written (`manualTaskPut`): the press waits on the same.
  const ready =
    onPut !== undefined &&
    preparing === null &&
    manualTaskPut({ title, brief: briefOfDraft(brief, images), over, choice: ANY_MATE_NORMAL })
      .kind === "ready";
  const submit = () => {
    if (ready && !putting) onPut?.();
  };
  const pickerRef = useRef<HTMLInputElement>(null);
  return (
    <DialogPopup
      aria-label="New task"
      className="max-w-170"
      data-zerops-surface="board-new-task"
      placement="center"
      showCloseButton={false}
    >
      <form
        className="contents"
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <DialogPanel>
          <BoardTaskFields
            autoFocus
            brief={brief}
            disabled={putting || sent}
            onBrief={onBrief}
            onSubmit={submit}
            onTitle={onTitle}
            pictures={briefPictures}
            room="dialog"
            title={title}
          />
        </DialogPanel>
        <DialogFooter>
          {/* The attach press beside the quiet line, one row at every width: pictures where
              nothing is pasted or dropped, as the composer's own press attaches them. One line's
              room, held: neither a press nor a refusal moves what is beside it. */}
          <div className="flex min-w-0 flex-1 items-center gap-1.5 max-sm:order-last">
            <ComposerAttachFilesButton
              disabled={putting || sent}
              pictures
              onFiles={(files) => {
                setRefused(null);
                briefPictures.add(files);
              }}
              pickerRef={pickerRef}
            />
            <Text className="min-h-5 min-w-0 flex-1" render={<p />} truncate variant="description">
              <StatusLine
                over={over}
                pictures={images.length}
                preparing={preparing}
                put={put}
                refused={refused}
              />
            </Text>
          </div>
          <Button disabled={putting} onClick={onCancel} size="sm" variant="ghost">
            Cancel
          </Button>
          <Button disabled={!ready || putting} size="sm" type="submit" variant="primary">
            {PUT_ON_BOARD}
          </Button>
        </DialogFooter>
      </form>
    </DialogPopup>
  );
}
