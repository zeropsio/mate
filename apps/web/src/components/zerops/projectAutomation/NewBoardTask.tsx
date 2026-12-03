/**
 * **New task** on the Board and in Working on: the task's title and brief (`BoardTaskFields`)
 * and *Put on board*, which puts it on the application's Board (source `board`, no conversation
 * behind it). Offered to everyone who sees the application (`BoardOffers.put`).
 *
 * The draft lives while the application's surface is mounted. Each draft has its own id, the card
 * its put is recorded and sent under (`boardPutRequestId`), so a second press or a Try again after
 * a lost answer is the same put and HQ makes one task. Its pictures wait in the composer's draft
 * store under that id (`useBriefPictures`), kept first at the put, each named in the brief where
 * it stands. Esc or a press beside the dialog closes it and keeps the draft, pictures too, for the
 * next New task. Cancel drops it. The form closes after the Board read following HQ's answer
 * holds the task (`appTaskPut` done). The form shows HQ's refusal and keeps the draft for retry.
 * If HQ's answer was lost, the draft stays as sent because its task may exist.
 */
import { BOARD_BRIEF_MAX } from "@t3tools/shared/hqIntake";
import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import { PlusIcon } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { DraftId, useComposerDraftStore, useComposerThreadDraft } from "~/composerDraftStore";
import { picturesBlockReason } from "~/lib/composerPictures";
import { randomUUID } from "~/lib/utils";
import { BRIEF_PICTURE_CHARACTERS, briefOfDraft, briefOverBy } from "~/zerops/boardBrief";
import { useBoardOffers } from "~/zerops/useBoardTasks";
import { useAppTaskPut, useBoardTaskWrites } from "~/zerops/useTaskSourceSettings";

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

/** Owns the draft and put for both forms. Its caller keys the surface by application. */
export function useNewBoardTask(appId: string, defaultOpen = false) {
  const offers = useBoardOffers(appId);
  const writes = useBoardTaskWrites(appId);
  const [open, setOpen] = useState(defaultOpen);
  const [draft, setDraft] = useState<Draft>(() => freshDraft());
  const [said, setSaid] = useState("");
  const put = useAppTaskPut(appId, draft.id);
  // A draft's pictures go with it, including when the person leaves the surface.
  useEffect(() => () => dropPictures(draft.id), [draft.id]);
  // The Board read holds the put. Close the form and start the next draft with a fresh identity.
  if (put.kind === "done") {
    setDraft(freshDraft());
    setOpen(false);
    setSaid(PUT_SAID);
  }
  const putting = put.kind === "working";
  return {
    offered: offers?.put !== false,
    open,
    said,
    show: () => {
      setSaid("");
      setOpen(true);
    },
    dismiss: () => {
      if (!putting) setOpen(false);
    },
    form: {
      title: draft.title,
      brief: draft.brief,
      pictures: draftPictures(draft.id),
      put,
      onTitle: (title: string) => setDraft((now) => ({ ...now, title })),
      onBrief: (brief: string) => setDraft((now) => ({ ...now, brief })),
      onCancel: () => {
        if (putting) return;
        setDraft(freshDraft());
        setOpen(false);
      },
      onPut:
        writes === null
          ? undefined
          : () => {
              const images =
                useComposerDraftStore.getState().getComposerDraft(draftPictures(draft.id))
                  ?.images ?? [];
              void writes.put(
                draft.id,
                { title: draft.title.trim(), brief: briefOfDraft(draft.brief, images) },
                images.map((image) => image.file),
              );
            },
    },
  };
}

export function NewBoardTask({ appId }: { readonly appId: string }) {
  const task = useNewBoardTask(appId);
  if (!task.offered) return null;
  return (
    <>
      <Button onClick={task.show} size="sm" variant="secondary">
        <PlusIcon aria-hidden="true" />
        New task
      </Button>
      <span aria-live="polite" className="sr-only">
        {task.said}
      </span>
      <Dialog
        onOpenChange={(next) => {
          if (!next) task.dismiss();
        }}
        open={task.open}
      >
        <NewBoardTaskView {...task.form} />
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
  hint,
}: {
  readonly put: TaskWriteAction;
  readonly over: number;
  /** How many pictures the brief holds. */
  readonly pictures: number;
  /** Why a file pasted, dropped or picked did not go in; `null`: none was refused. */
  readonly refused: string | null;
  /** Why it cannot be put while its pictures are fitted; `null`: they are ready. */
  readonly preparing: string | null;
  readonly hint: string;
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
      return preparing ?? hint;
  }
}

/**
 * The same composer and submission rules in the Board's dialog and Working on's foot.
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
  inline = false,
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
  readonly inline?: boolean;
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
  const ready =
    onPut !== undefined &&
    title.trim() !== "" &&
    briefOfDraft(brief, images) !== "" &&
    over === 0 &&
    preparing === null;
  const submit = () => {
    if (ready && !putting) onPut?.();
  };
  const pickerRef = useRef<HTMLInputElement>(null);
  const fields = (
    <BoardTaskFields
      autoFocus
      brief={brief}
      disabled={putting || sent}
      onBrief={onBrief}
      onSubmit={submit}
      onTitle={onTitle}
      pictures={briefPictures}
      room={inline ? "panel" : "dialog"}
      title={title}
    />
  );
  const attach = (
    <ComposerAttachFilesButton
      disabled={putting || sent}
      pictures
      onFiles={(files) => {
        setRefused(null);
        briefPictures.add(files);
      }}
      pickerRef={pickerRef}
    />
  );
  const status = (
    <Text
      className="min-h-5 min-w-0 flex-1"
      render={<p />}
      truncate={!inline}
      variant="description"
    >
      <StatusLine
        hint={
          inline
            ? "It waits under Not started until someone takes it."
            : "It waits in Queued until someone takes it."
        }
        over={over}
        pictures={images.length}
        preparing={preparing}
        put={put}
        refused={refused}
      />
    </Text>
  );
  const actions = (
    <>
      <Button disabled={putting} onClick={onCancel} size="sm" type="button" variant="ghost">
        Cancel
      </Button>
      <Button disabled={!ready || putting} size="sm" type="submit" variant="primary">
        {PUT_ON_BOARD}
      </Button>
    </>
  );
  const form = (
    <form
      aria-label={inline ? "New task" : undefined}
      className={inline ? "space-y-2 px-4 py-3" : "contents"}
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      {inline ? (
        <>
          {fields}
          {status}
          <div className="flex items-center gap-2">
            {attach}
            <div className="ms-auto flex items-center gap-2">{actions}</div>
          </div>
        </>
      ) : (
        <>
          <DialogPanel>{fields}</DialogPanel>
          <DialogFooter>
            <div className="flex min-w-0 flex-1 items-center gap-1.5 max-sm:order-last">
              {attach}
              {status}
            </div>
            {actions}
          </DialogFooter>
        </>
      )}
    </form>
  );
  return inline ? (
    form
  ) : (
    <DialogPopup
      aria-label="New task"
      className="max-w-170"
      data-zerops-surface="board-new-task"
      placement="center"
      showCloseButton={false}
    >
      {form}
    </DialogPopup>
  );
}
