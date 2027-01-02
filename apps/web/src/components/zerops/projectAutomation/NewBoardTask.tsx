/**
 * **New task**, the press at the Board's Backlog, where the task it puts lands: a dialog that is a
 * composer for the task — its title on a line of its own and its brief in the composer's editor (`BoardTaskFields`) — and *Put on board*,
 * which puts the task on the Board itself (source `board`, no conversation behind it). Offered to
 * whoever HQ says may put on that Board (`BoardOffers.put`). It is the composer's task as written put
 * from no conversation: the same check and write (`useManualTaskPut`), for any Mate, not urgent.
 *
 * A crew's *Give it a task* opens the same dialog written for the crew (`NewTaskFor`): its task is
 * the crew's Mate's alone, its press says it goes to the crew, and its put takes it for the crew.
 *
 * The draft is the composer's store's (`newTaskDraft.ts`), one for each application's Board and each
 * crew. It stays while the Backlog fills or empties, over a page left and over a reload. Each draft
 * has the card its put is recorded and sent under (`boardPutRequestId`), so a second press or a Try
 * again after a lost answer is the same put and HQ makes one task; where HQ says the card made its task before, the
 * draft stays under a new card, beside the way to that task. Its pictures (`useBriefPictures`) are
 * kept first at the put, each named in the brief where it stands. Esc or a press beside the dialog
 * closes it and keeps the draft, pictures too, for the next New task; Cancel drops it. The dialog stays open while HQ is
 * asked and until the Board read after HQ's answer holds the task (`appTaskPut` done): then it
 * closes, and the task stands in Backlog from HQ's own answer, never drawn ahead of it. HQ's refusal
 * is said in place, the draft kept to send again; where the answer was lost, the draft is kept as
 * it was sent, since its task may exist.
 */
import { BACKLOG_WORD } from "@t3tools/client-runtime/zerops/phaseWords";
import { CHANGE_PRESS_WORDS } from "@t3tools/client-runtime/zerops/work/changePress";
import { BOARD_BRIEF_MAX } from "@t3tools/shared/hqIntake";
import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import { PlusIcon } from "lucide-react";
import { useEffect, useEffectEvent, useRef, useState, type ReactNode } from "react";

import { useComposerDraftStore, useComposerThreadDraft } from "~/composerDraftStore";
import type { DraftId } from "~/composerDraftId";
import { picturesBlockReason } from "~/lib/composerPictures";
import { BRIEF_PICTURE_CHARACTERS, briefOfDraft, briefOverBy } from "~/zerops/boardBrief";
import {
  ANY_MATE_NORMAL,
  CHECKING_ACCESS,
  manualTaskPut,
  type ComposerTaskChoice,
} from "~/zerops/composerTask";
import {
  dropNewTask,
  newTaskDraftId,
  newTaskMadeBefore,
  sendNewTask,
  settleNewTask,
  useNewTaskDraft,
  writeNewTaskTitle,
  type SentNewTask,
} from "~/zerops/newTaskDraft";
import { useBoardOffers } from "~/zerops/useBoardTasks";
import { type ManualTaskDraft, useManualTaskPut } from "~/zerops/useComposerTask";
import { useOpenReview } from "~/zerops/review";

import { Button, InlineButton, type ButtonSize, type ButtonVariant } from "../../ui/button";
import { Dialog, DialogFooter, DialogPanel, DialogPopup } from "../../ui/dialog";
import { Failure } from "../../ui/failure";
import { Text } from "../../ui/text";
import { workingWords } from "../../settings/taskSourcesSettings.logic";
import { ComposerAttachFilesButton } from "../../chat/ComposerAttachFilesButton";
import { PUT_ON_BOARD } from "../board/BoardAskCard";
import { alreadyWords } from "../board/boardAsk.logic";
import { BoardTaskFields, useBriefPictures } from "../board/BoardTaskFields";

/** A New task's press where it is written for a crew: it goes on the Board and to the crew. */
const giveTo = (crewName: string) => `Give to ${crewName}`;

/** Said to a screen reader once the Board holds the task a put made. */
const PUT_SAID = "Put on the Board.";

/**
 * Where New task stands, which sets how loud its press is: at its lane's head (`lane`), as the one
 * press of a Board with no task (`board`), or of an empty Backlog's state (`backlog`).
 */
export type NewTaskAt = "lane" | "board" | "backlog";

const NEW_TASK_LOOK = {
  lane: { size: "xs", variant: "secondary" },
  board: { size: "md", variant: "primary" },
  backlog: { size: "md", variant: "inverting" },
} as const satisfies Record<NewTaskAt, { size: ButtonSize; variant: ButtonVariant }>;

/** New task's press as it looks where it stands; the design harness draws it without its dialog. */
export function NewTaskPress({
  at,
  onClick,
}: {
  readonly at: NewTaskAt;
  readonly onClick?: (() => void) | undefined;
}) {
  return (
    <Button onClick={onClick} {...NEW_TASK_LOOK[at]}>
      <PlusIcon aria-hidden="true" />
      {at === "backlog" ? "Add task to backlog" : "New task"}
    </Button>
  );
}

/** The Board's New task: its press at each of its places, and its dialog, drawn once. */
export interface NewBoardTask {
  readonly press: (at: NewTaskAt) => ReactNode;
  readonly dialog: ReactNode;
}

/**
 * The Board's New task for application `appId`, held over every place its press stands at: the
 * press moves as the Backlog fills and empties, while its one dialog stays. `dialog` is drawn where
 * nothing of the Backlog takes it away. Its press stands once HQ says they may put;
 * what they write stays while that is read again.
 */
function useNewBoardTask(appId: string | null): NewBoardTask {
  const mayPut = useBoardOffers(appId)?.put;
  // The application it is open over: another one's Board never opens with it.
  const [openOver, setOpenOver] = useState<string | null>(null);
  // Left open over one application, it is closed when they come back to it from another.
  if (openOver !== null && appId !== null && openOver !== appId) setOpenOver(null);
  const [said, setSaid] = useState("");
  return {
    press: (at) =>
      mayPut === true ? (
        <NewTaskPress
          at={at}
          onClick={() => {
            setSaid("");
            setOpenOver(appId);
          }}
        />
      ) : null,
    dialog:
      appId === null ? null : (
        <>
          <span aria-live="polite" className="sr-only">
            {said}
          </span>
          <NewBoardTaskDialog
            appId={appId}
            mayPut={mayPut}
            onOpenChange={(open) => setOpenOver(open ? appId : null)}
            onPut={() => {
              setSaid(PUT_SAID);
            }}
            open={openOver === appId}
          />
        </>
      ),
  };
}

/** The Board's New task of `appId` over everything drawn inside it (`useNewBoardTask`). */
export function NewBoardTaskOver({
  appId,
  children,
}: {
  readonly appId: string | null;
  readonly children: (newTask: NewBoardTask) => ReactNode;
}) {
  const newTask = useNewBoardTask(appId);
  return children(newTask);
}

/** Who a New task is written for, where it is not the Board at large: a crew. */
export interface NewTaskFor {
  /** The crew's Mate, the only one that may take it, by project id. */
  readonly mateProjectId: string;
  /** Its draft is the crew's own (`newTaskDraftId`). */
  readonly crewId: string;
  /** The crew's name, as its press says where the task goes. */
  readonly crewName: string;
  readonly take: () => NonNullable<ManualTaskDraft["take"]>;
}

/** The New task dialog of an application, or of a crew, over its draft (`DraftDialog`). */
export function NewBoardTaskDialog(props: Omit<Parameters<typeof DraftDialog>[0], "id">) {
  const id = newTaskDraftId(props.appId, props.for?.crewId);
  return <DraftDialog {...props} id={id} key={id} />;
}

/**
 * The New task dialog over application `appId`, open while `open`, writing draft `id`: Esc or a
 * press beside it closes it and keeps the draft; Cancel drops it. Once the Board read after HQ's
 * answer holds the task, the dialog closes and what was sent leaves the draft; where the dialog is
 * gone before that, the draft is settled all the same.
 */
function DraftDialog({
  id,
  appId,
  mayPut,
  open,
  onOpenChange,
  onPut,
  for: forCrew,
}: {
  readonly id: DraftId;
  readonly appId: string;
  /**
   * HQ says the reader may put; `undefined` while that is read. Until they may, the draft stays and
   * its press waits, saying why.
   */
  readonly mayPut: boolean | undefined;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly onPut?: () => void;
  readonly for?: NewTaskFor | undefined;
}) {
  const openReview = useOpenReview();
  const { title, brief, card, made } = useNewTaskDraft(id);
  const manual = useManualTaskPut(appId, card);
  const { put } = manual;
  // What HQ made a task of, until the Board read after its answer holds it.
  const [landed, setLanded] = useState<SentNewTask | null>(null);
  const putDone = useEffectEvent((sent: SentNewTask) => {
    settleNewTask(id, sent);
    setLanded(null);
    onOpenChange(false);
    onPut?.();
  });
  // Put, and the Board holds it (or the draft is another by now): the dialog closes.
  useEffect(() => {
    if (landed !== null && (put.kind === "done" || card !== landed.card)) putDone(landed);
  }, [card, landed, put.kind]);
  const gone = useRef(false);
  const leaves = useEffectEvent(() => {
    if (landed !== null) settleNewTask(id, landed);
  });
  useEffect(() => {
    gone.current = false;
    return () => {
      gone.current = true;
      leaves();
    };
  }, []);
  const putting = put.kind === "working";
  // Esc or a press beside it: the draft waits for the next New task.
  const close = () => {
    if (!putting) onOpenChange(false);
  };
  const cancel = () => {
    if (putting) return;
    dropNewTask(id);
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
        brief={brief}
        givesTo={forCrew?.crewName}
        onBrief={(next) => useComposerDraftStore.getState().setPrompt(id, next)}
        onCancel={cancel}
        onPut={
          manual.ready && mayPut === true
            ? () => {
                const images = useComposerDraftStore.getState().getComposerDraft(id)?.images ?? [];
                const checked = manual.check({
                  title,
                  draft: brief,
                  pictures: images,
                  choice,
                  waits: picturesBlockReason(images),
                  besidePictures: 0,
                  ...(forCrew === undefined ? {} : { take: forCrew.take() }),
                });
                const sent = checked.kind === "ready" ? sendNewTask(id) : null;
                if (checked.kind !== "ready" || sent === null) return;
                void manual
                  .send(
                    checked.request,
                    images.map((image) => image.file),
                  )
                  .then((answer) => {
                    if (answer === null) return;
                    if (!answer.made) newTaskMadeBefore(id, sent, { appId, taskId: answer.taskId });
                    else if (gone.current) settleNewTask(id, sent);
                    else setLanded(sent);
                  });
              }
            : undefined
        }
        pictures={id}
        onTitle={(next) => writeNewTaskTitle(id, next)}
        onOpenMade={
          made === undefined
            ? undefined
            : () => {
                onOpenChange(false);
                openReview({ kind: "task", groupId: made.appId, taskId: made.taskId });
              }
        }
        put={put}
        title={title}
        waits={putWaits(mayPut)}
      />
    </Dialog>
  );
}

/** Why the reader cannot put a task now: their right to is read, or is not theirs; `null`: they can. */
function putWaits(mayPut: boolean | undefined): string | null {
  if (mayPut === true) return null;
  return mayPut === false ? "Only developers here can put tasks." : CHECKING_ACCESS;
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
  waits,
  onOpenMade,
}: {
  readonly put: TaskWriteAction;
  /** Opens the task its card made before this press; absent: this press may make it. */
  readonly onOpenMade: (() => void) | undefined;
  /** The crew it goes to once put, where it is written for one. */
  readonly givesTo: string | undefined;
  readonly over: number;
  /** How many pictures the brief holds. */
  readonly pictures: number;
  /** Why a file did not go in, or why the press did not put it; `null`: nothing was refused. */
  readonly refused: string | null;
  /** Why it cannot be put while its pictures are fitted; `null`: they are ready. */
  readonly preparing: string | null;
  /** Why the reader cannot put it now (`putWaits`); `null`: they can. */
  readonly waits: string | null;
}) {
  switch (put.kind) {
    case "working":
      return put.checking === true ? CHANGE_PRESS_WORDS.checking : workingWords("task-put");
    case "failed":
      return waits ?? <Failure cause={put.words} role="alert" size="line" />;
    case "unresolved":
      return (
        <Failure
          cause={`It may have gone through. ${waits ?? "Try again or cancel."}`}
          role="alert"
          size="line"
        />
      );
    case "idle":
    case "done":
      if (onOpenMade !== undefined)
        return (
          <span role="status">
            {alreadyWords("task", true)} <InlineButton onClick={onOpenMade}>Open task</InlineButton>
          </span>
        );
      if (waits !== null) return waits;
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
  onOpenMade,
  waits = null,
}: {
  readonly title: string;
  readonly brief: string;
  /** The crew it goes to once put (`NewTaskFor`): its press says so. */
  readonly givesTo?: string | undefined;
  /** The draft its pictures wait in (`newTaskDraftId`). */
  readonly pictures: DraftId;
  /** Where its put stands (`appTaskPut`). */
  readonly put: TaskWriteAction;
  /** Opens the task the draft's card made before its last press; the draft stays, a new task once its words change. */
  readonly onOpenMade?: (() => void) | undefined;
  /** Why the reader cannot put it now (`putWaits`), said on the quiet line. */
  readonly waits?: string | null | undefined;
  /** Drops the draft and closes. */
  readonly onCancel: () => void;
  readonly onTitle: (title: string) => void;
  readonly onBrief: (brief: string) => void;
  /** Puts it; absent while no HQ or application is known, or HQ has not said the reader may. */
  readonly onPut: (() => void) | undefined;
}) {
  const putting = put.kind === "working";
  // The answer was lost: its task may exist under this draft's id, so the draft is what was sent.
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
  // A picture still being read counts as one preparing: it is not in the draft yet.
  const preparing = briefPictures.composer.blockReason;
  const over = briefOverBy(brief, images);
  // The composer's own check of a task as written (`manualTaskPut`): a press it is not ready for
  // says why on the quiet line, as the composer's press does.
  const check = manualTaskPut({
    title,
    brief: briefOfDraft(brief, images),
    over,
    choice: ANY_MATE_NORMAL,
    waits: preparing,
  });
  const pressable =
    onPut !== undefined && preparing === null && !putting && onOpenMade === undefined;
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
                onOpenMade={onOpenMade}
                over={over}
                pictures={images.length}
                preparing={preparing}
                put={put}
                refused={refused}
                waits={waits}
              />
            </Text>
          </div>
          <Button
            disabled={putting}
            onClick={() => {
              // A picture still being read goes with the draft it was for.
              briefPictures.composer.forget();
              onCancel();
            }}
            size="sm"
            variant="ghost"
          >
            Cancel
          </Button>
          {onOpenMade === undefined ? (
            <Button disabled={!pressable} size="sm" type="submit" variant="primary">
              {givesTo === undefined ? PUT_ON_BOARD : giveTo(givesTo)}
            </Button>
          ) : null}
        </DialogFooter>
      </form>
    </DialogPopup>
  );
}
