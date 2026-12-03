/**
 * A direct put from the conversation composer or Working on. HQ queues the title and brief on
 * the application's Board. Each draft has its own id, so another press after a lost answer
 * refers to the same put. The caller follows the receipt until the Board holds the task.
 *
 * Pictures wait under the draft's id in the composer store and go with the brief. If HQ's answer
 * is lost, the draft stays as sent because its task may exist.
 */
import { BOARD_BRIEF_MAX } from "@t3tools/shared/hqIntake";
import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import { ArrowUpIcon } from "lucide-react";
import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";

import { DraftId, useComposerDraftStore, useComposerThreadDraft } from "~/composerDraftStore";
import { randomUUID } from "~/lib/utils";
import { BRIEF_PICTURE_CHARACTERS, taskPutOfDraft } from "~/zerops/boardBrief";
import { useBoardOffers } from "~/zerops/useBoardTasks";
import { useAppTaskPut, useBoardTaskWrites } from "~/zerops/useTaskSourceSettings";

import { Button } from "../../ui/button";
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
const draftPictures = (id: string): DraftId => DraftId.make(`board-task:${id}`);

/** A draft's pictures let go. */
const dropPictures = (id: string) =>
  useComposerDraftStore.getState().clearComposerContent(draftPictures(id));

/** Said to a screen reader once the Board holds the task a put made. */
const PUT_SAID = "Put on the Board.";

/** Owns a direct put until the form's application-scoped caller clears the draft. */
export function useBoardTaskDraft(appId: string) {
  const writes = useBoardTaskWrites(appId);
  const [draft, setDraft] = useState<Draft>(() => freshDraft());
  const put = useAppTaskPut(appId, draft.id);
  useEffect(() => () => dropPictures(draft.id), [draft.id]);
  return {
    reset: () => setDraft(freshDraft()),
    form: {
      title: draft.title,
      brief: draft.brief,
      pictures: draftPictures(draft.id),
      put,
      onTitle: (title: string) => setDraft((now) => ({ ...now, title })),
      onBrief: (brief: string) => setDraft((now) => ({ ...now, brief })),
      onPut:
        writes === null
          ? undefined
          : (request: { readonly title: string; readonly brief: string }, pictures: Blob[]) => {
              void writes.put(draft.id, request, pictures);
            },
    },
  };
}

/** Working on owns whether its form is open. */
export function useNewBoardTask(appId: string, defaultOpen = false) {
  const offers = useBoardOffers(appId);
  const [open, setOpen] = useState(defaultOpen);
  const [said, setSaid] = useState("");
  const { form, reset } = useBoardTaskDraft(appId);
  const { put } = form;
  if (put.kind === "done") {
    reset();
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
    form: {
      ...form,
      onCancel: () => {
        if (putting) return;
        reset();
        setOpen(false);
      },
    },
  };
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
  inline,
}: {
  readonly put: TaskWriteAction;
  readonly over: number;
  /** How many pictures the brief holds. */
  readonly pictures: number;
  /** Why a file pasted, dropped or picked did not go in; `null`: none was refused. */
  readonly refused: string | null;
  /** Why it cannot be put while its pictures are fitted; `null`: they are ready. */
  readonly preparing: string | null;
  readonly inline: boolean;
}) {
  switch (put.kind) {
    case "working":
      return workingWords("task-put");
    case "failed":
      return <Failure cause={put.words} role="alert" size="line" />;
    case "unresolved":
      return (
        <Failure
          cause={
            inline ? "HQ may have it. Try again or cancel." : "HQ may have it. Send again to check."
          }
          role="alert"
          size="line"
        />
      );
    case "idle":
    case "done":
      if (refused !== null) return <Failure cause={refused} role="alert" size="line" />;
      if (over > 0)
        return (
          <Text render={<span />} variant="error">
            {`${over.toLocaleString("en")} characters past the ${BOARD_BRIEF_MAX.toLocaleString("en")} a brief holds${pictures === 0 ? "." : `, each picture counted as ${String(BRIEF_PICTURE_CHARACTERS)}.`}`}
          </Text>
        );
      return preparing ?? (inline ? "It waits under Not started until someone takes it." : null);
  }
}

export interface BoardTaskInputHandle {
  readonly focus: (cursor?: number) => void;
  readonly addFiles: (files: ReadonlyArray<File>) => Promise<void>;
}

/** Task fields and Send, shared with the inline form in Working on. */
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
  inputRef,
  autoFocus = true,
}: {
  readonly title: string;
  readonly brief: string;
  /** Where its pictures wait in the composer's draft store (`draftPictures`). */
  readonly pictures: DraftId;
  /** Where its put stands (`appTaskPut`). */
  readonly put: TaskWriteAction;
  /** Drops the draft and closes. */
  readonly onCancel?: () => void;
  readonly onTitle: (title: string) => void;
  readonly onBrief: (brief: string) => void;
  /** Puts it; absent while no HQ or application is known. */
  readonly onPut:
    | ((request: { readonly title: string; readonly brief: string }, pictures: Blob[]) => void)
    | undefined;
  readonly inline?: boolean;
  readonly inputRef?: Ref<BoardTaskInputHandle>;
  readonly autoFocus?: boolean;
}) {
  const putting = put.kind === "working";
  // HQ's answer was lost: its task may exist under this draft's id, so the draft is what was sent.
  const sent = put.kind === "unresolved";
  const locked = putting || sent;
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
  const { request, over, preparing } = taskPutOfDraft(title, brief, images);
  const ready = onPut !== undefined && request !== null && !putting && put.kind !== "done";
  const submit = () => {
    if (!ready) return;
    const current = useComposerDraftStore.getState().getComposerDraft(pictures)?.images ?? [];
    const { request } = taskPutOfDraft(title, brief, current);
    if (request !== null)
      onPut?.(
        request,
        current.map((image) => image.file),
      );
  };
  const pickerRef = useRef<HTMLInputElement>(null);
  const addFiles = async (files: ReadonlyArray<File>) => {
    if (locked) return;
    setRefused(null);
    await briefPictures.add(files);
  };
  useImperativeHandle(inputRef, () => ({
    addFiles,
    focus: (cursor) => {
      if (cursor === undefined) briefPictures.editorRef.current?.focusAtEnd();
      else briefPictures.editorRef.current?.focusAt(cursor);
    },
  }));
  const status = (
    <Text className="min-w-0 flex-1" render={<p />} variant="description">
      <StatusLine
        inline={inline}
        over={over}
        pictures={images.length}
        preparing={preparing}
        put={put}
        refused={refused}
      />
    </Text>
  );
  return (
    <form
      aria-label={inline ? "New task" : "Task"}
      className="space-y-2 px-4 py-3"
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <BoardTaskFields
        autoFocus={autoFocus}
        brief={brief}
        disabled={locked}
        onBrief={onBrief}
        onDropFiles={inline ? (files) => void addFiles(files) : undefined}
        onSubmit={submit}
        onTitle={onTitle}
        pictures={briefPictures}
        room="panel"
        title={title}
      />
      {inline ? status : null}
      <div className="flex items-center gap-2">
        <ComposerAttachFilesButton
          disabled={locked}
          pictures
          onFiles={(files) => void addFiles(files)}
          pickerRef={pickerRef}
        />
        {inline ? null : status}
        <div className="ms-auto flex items-center gap-2">
          {inline ? (
            <>
              <Button disabled={putting} onClick={onCancel} size="sm" type="button" variant="ghost">
                Cancel
              </Button>
              <Button disabled={!ready} size="sm" type="submit" variant="primary">
                {PUT_ON_BOARD}
              </Button>
            </>
          ) : (
            <Button
              aria-label="Send task"
              disabled={!ready}
              shape="round"
              size="icon-md"
              type="submit"
              variant="send"
            >
              <ArrowUpIcon aria-hidden="true" />
            </Button>
          )}
        </div>
      </div>
    </form>
  );
}
