/**
 * **New task**, the press at the Board's Backlog, where the task it puts lands: a dialog that is a composer for the task — its title on a
 * line of its own and its brief in the composer's editor (`BoardTaskFields`) — and *Put on board*,
 * which puts the task on the Board itself (source `board`, no conversation behind it). Offered to
 * everyone who sees the application (`BoardOffers.put`). It is the composer's task as written put
 * from no conversation: the same check and write (`useManualTaskPut`), for any Mate, not urgent.
 *
 * A crew's *Give it a task* opens the same dialog written for the crew (`NewTaskFor`): its task is
 * the crew's Mate's alone, its press says it goes to the crew, and its put takes it for the crew.
 *
 * The draft lives while its press is drawn and nowhere else: each draft has its own id, the card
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
import { useEffect, useEffectEvent, useRef, useState } from "react";

import { useComposerDraftStore, useComposerThreadDraft } from "~/composerDraftStore";
import { DraftId } from "~/composerDraftId";
import { picturesBlockReason } from "~/lib/composerPictures";
import { randomUUID } from "~/lib/utils";
import { BRIEF_PICTURE_CHARACTERS, briefOfDraft, briefOverBy } from "~/zerops/boardBrief";
import { ANY_MATE_NORMAL, manualTaskPut, type ComposerTaskChoice } from "~/zerops/composerTask";
import { useBoardOffers } from "~/zerops/useBoardTasks";
import { type ManualTaskDraft, useManualTaskPut } from "~/zerops/useComposerTask";

import { Button, type ButtonSize, type ButtonVariant } from "../../ui/button";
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
const draftPictures = (id: string): DraftId => DraftId.make(`board-task:${id}`);

/** A draft's pictures let go. */
const dropPictures = (id: string) =>
  useComposerDraftStore.getState().clearComposerContent(draftPictures(id));

/** A New task's press where it is written for a crew: it goes on the Board and to the crew. */
const giveTo = (crewName: string) => `Give to ${crewName}`;

/** Said to a screen reader once the Board holds the task a put made. */
const PUT_SAID = "Put on the Board.";

/**
 * Where New task stands, which sets how loud its press is: at its lane's head (`lane`), as the one
 * press of a Board with no task (`board`), of an empty Backlog's state (`backlog`), a plus on
 * the Backlog's fold in the work panel (`fold`), or at the foot of its filled well (`well`).
 */
export type NewTaskAt = "lane" | "board" | "backlog" | "fold" | "well";

const NEW_TASK_LOOK = {
  lane: { size: "xs", variant: "secondary" },
  board: { size: "md", variant: "primary" },
  backlog: { size: "md", variant: "inverting" },
  fold: { size: "icon-md", variant: "ghost-muted" },
  well: { size: "md", variant: "ghost-muted" },
} as const satisfies Record<NewTaskAt, { size: ButtonSize; variant: ButtonVariant }>;

/** New task's press as it looks where it stands; the design harness draws it without its dialog. */
export function NewTaskPress({
  at,
  onClick,
}: {
  readonly at: NewTaskAt;
  readonly onClick?: (() => void) | undefined;
}) {
  if (at === "fold")
    return (
      <Button aria-label="Add task to backlog" onClick={onClick} {...NEW_TASK_LOOK[at]}>
        <PlusIcon aria-hidden="true" />
      </Button>
    );
  return (
    <Button onClick={onClick} {...NEW_TASK_LOOK[at]}>
      <PlusIcon aria-hidden="true" />
      {at === "backlog" || at === "well" ? "Add task to backlog" : "New task"}
    </Button>
  );
}

/**
 * The Board's New task for application `appId`, standing `at` a place: keyed by the application
 * where it is drawn, so no draft follows the person to another one. Drawn while the person's access
 * is still read (HQ decides again at the press); nothing where the rules say they may not put.
 */
export function NewBoardTask({ appId, at }: { readonly appId: string; readonly at: NewTaskAt }) {
  const offers = useBoardOffers(appId);
  const [open, setOpen] = useState(false);
  const [said, setSaid] = useState("");
  if (offers?.put === false) return null;
  return (
    <>
      <NewTaskPress
        at={at}
        onClick={() => {
          setSaid("");
          setOpen(true);
        }}
      />
      <span aria-live="polite" className="sr-only">
        {said}
      </span>
      <NewBoardTaskDialog
        appId={appId}
        onOpenChange={setOpen}
        onPut={() => {
          setSaid(PUT_SAID);
        }}
        open={open}
      />
    </>
  );
}

/** Who a New task is written for, where it is not the Board at large: a crew. */
export interface NewTaskFor {
  /** The crew's Mate, the only one that may take it, by project id. */
  readonly mateProjectId: string;
  /** The crew's name, as its press says where the task goes. */
  readonly crewName: string;
  /**
   * The crew's take of it, HQ's in the put's own write, read at the press; absent for a Mate that
   * does not start a Take's crew itself: whoever opened the dialog gives the task once put.
   */
  readonly take?: (() => NonNullable<ManualTaskDraft["take"]>) | undefined;
}

/**
 * The New task dialog over application `appId`, open while `open`. Its draft lives while this is
 * drawn: Esc or a press beside it closes it and keeps the draft; Cancel drops it. Once the Board
 * read after HQ's answer holds the task, it closes, a new draft waits, and `onPut` is told the
 * task's id. Written `for` a crew, the task is its Mate's alone, its press says it goes to the
 * crew, and the put takes it for the crew (`NewTaskFor.take`).
 */
export function NewBoardTaskDialog({
  appId,
  open,
  onOpenChange,
  onPut,
  for: forCrew,
}: {
  readonly appId: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  /** The task put and on the Board: its id, where HQ's answer named it. */
  readonly onPut: (taskId: string | null) => void;
  readonly for?: NewTaskFor | undefined;
}) {
  const [draft, setDraft] = useState<Draft>(() => freshDraft());
  // HQ's answer names the task before the Board read holds it: its id, for whoever opened it.
  const [putTask, setPutTask] = useState<{ readonly draft: string; readonly id: string } | null>(
    null,
  );
  const manual = useManualTaskPut(appId, draft.id);
  const { put } = manual;
  // A draft's pictures go with it — put, dropped, or the dialog left: none waits in the store.
  useEffect(() => () => dropPictures(draft.id), [draft.id]);
  const putDone = useEffectEvent((draftId: string) => {
    setDraft(freshDraft());
    onOpenChange(false);
    onPut(putTask?.draft === draftId ? putTask.id : null);
  });
  // Put, and the Board read after HQ's answer holds it: the dialog closes, a new draft waits.
  useEffect(() => {
    if (put.kind === "done") putDone(draft.id);
  }, [draft.id, put.kind]);
  const putting = put.kind === "working";
  // Esc or a press beside it: the draft waits for the next New task.
  const close = () => {
    if (!putting) onOpenChange(false);
  };
  const cancel = () => {
    if (putting) return;
    setDraft(freshDraft());
    onOpenChange(false);
  };
  const choice: ComposerTaskChoice =
    forCrew === undefined ? ANY_MATE_NORMAL : { forMate: forCrew.mateProjectId, urgent: false };
  return (
    <Dialog
      onOpenChange={(next) => {
        if (!next) close();
      }}
      open={open}
    >
      <NewBoardTaskView
        brief={draft.brief}
        givesTo={forCrew?.crewName}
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
                  choice,
                  ...(forCrew?.take === undefined ? {} : { take: forCrew.take() }),
                });
                if (checked.kind === "ready") {
                  const sentFrom = draft.id;
                  void manual
                    .send(
                      checked.request,
                      images.map((image) => image.file),
                    )
                    .then((task) => {
                      if (task !== null) setPutTask({ draft: sentFrom, id: task.id });
                    });
                }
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
  );
}

/**
 * The footer's quiet line, one line held at a phone's width: where the put stands, a brief too long
 * to keep (its pictures counted, and said so), HQ's refusal in HQ's words, a lost answer's way on,
 * a file that did not go in, or pictures still being fitted.
 */
function StatusLine({
  put,
  givesTo,
  over,
  pictures,
  refused,
  preparing,
}: {
  readonly put: TaskWriteAction;
  /** The crew it goes to once put, where it is written for one. */
  readonly givesTo: string | undefined;
  readonly over: number;
  /** How many pictures the brief holds. */
  readonly pictures: number;
  /** Why a file did not go in, or why the press did not put it; `null`: nothing was refused. */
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
      return (
        preparing ??
        (givesTo === undefined
          ? `It waits in ${BACKLOG_WORD} until someone takes it.`
          : `${givesTo} takes it once it's on the Board.`)
      );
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
  givesTo,
}: {
  readonly title: string;
  readonly brief: string;
  /** The crew it goes to once put (`NewTaskFor`): its press says so. */
  readonly givesTo?: string | undefined;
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
  // The composer's own check of a task as written (`manualTaskPut`): a press it is not ready for
  // says why on the quiet line, as the composer's press does.
  const check = manualTaskPut({
    title,
    brief: briefOfDraft(brief, images),
    over,
    choice: ANY_MATE_NORMAL,
  });
  const pressable = onPut !== undefined && preparing === null && !putting;
  const submit = () => {
    if (!pressable) return;
    if (check.kind === "blocked") return setRefused(check.reason);
    onPut();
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
            onTitle={(next) => {
              setRefused(null);
              onTitle(next);
            }}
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
                givesTo={givesTo}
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
          <Button disabled={!pressable} size="sm" type="submit" variant="primary">
            {givesTo === undefined ? PUT_ON_BOARD : giveTo(givesTo)}
          </Button>
        </DialogFooter>
      </form>
    </DialogPopup>
  );
}
