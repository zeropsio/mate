/**
 * **New task**, the Board's head press: a dialog that is a composer for the task — its title on a
 * line of its own and its brief in the composer's editor (`BoardTaskFields`) — and *Put on board*,
 * which puts the task on the Board itself (source `board`, no conversation behind it). Offered to
 * everyone who sees the application (`BoardOffers.put`).
 *
 * The draft lives while the Board is drawn and nowhere else: each draft has its own id, the card
 * its put is recorded and sent under (`boardPutRequestId`), so a second press or a Try again after
 * a lost answer is the same put and HQ makes one task. Esc or a press beside the dialog closes it
 * and keeps the draft for the next New task; Cancel drops it. The dialog stays open while HQ is
 * asked and until the Board read after HQ's answer holds the task (`appTaskPut` done): then it
 * closes, and the task stands in Queued from HQ's own answer, never drawn ahead of it. HQ's refusal
 * is said in place, the draft kept to send again; where HQ's answer was lost, the draft is kept as
 * it was sent, since its task may exist.
 */
import { BOARD_BRIEF_MAX } from "@t3tools/shared/hqIntake";
import type { TaskWriteAction } from "@t3tools/client-runtime/data";
import { PlusIcon } from "lucide-react";
import { useState } from "react";

import { randomUUID } from "~/lib/utils";
import { useBoardOffers } from "~/zerops/useBoardTasks";
import { useAppTaskPut, useBoardTaskWrites } from "~/zerops/useTaskSourceSettings";

import { Button } from "../../ui/button";
import { Dialog, DialogFooter, DialogPanel, DialogPopup } from "../../ui/dialog";
import { Failure } from "../../ui/failure";
import { Text } from "../../ui/text";
import { workingWords } from "../../settings/taskSourcesSettings.logic";
import { PUT_ON_BOARD } from "../board/BoardAskCard";
import { BoardTaskFields, briefOverBy } from "../board/BoardTaskFields";

interface Draft {
  /** The card its put is recorded and sent under: one per draft. */
  readonly id: string;
  readonly title: string;
  readonly brief: string;
}

const freshDraft = (): Draft => ({ id: randomUUID(), title: "", brief: "" });

/** Said to a screen reader once the Board holds the task a put made. */
const PUT_SAID = "Put on the Board.";

/**
 * The Board's New task for application `appId`: keyed by it where it is drawn, so no draft follows
 * the person to another application. Drawn while the person's access is still read (HQ decides
 * again at the press); nothing where the rules say they may not put.
 */
export function NewBoardTask({ appId }: { readonly appId: string }) {
  const offers = useBoardOffers(appId);
  const writes = useBoardTaskWrites(appId);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft>(() => freshDraft());
  const [said, setSaid] = useState("");
  const put = useAppTaskPut(appId, draft.id);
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
            writes === null
              ? undefined
              : () => {
                  void writes.put(draft.id, {
                    title: draft.title.trim(),
                    brief: draft.brief.trim(),
                  });
                }
          }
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
 * to keep, HQ's refusal in HQ's words, or a lost answer's way on.
 */
function StatusLine({ put, over }: { readonly put: TaskWriteAction; readonly over: number }) {
  switch (put.kind) {
    case "working":
      return workingWords("task-put");
    case "failed":
      return <Failure cause={put.words} role="alert" size="line" />;
    case "unresolved":
      return <Failure cause="HQ may have it. Try again or cancel." role="alert" size="line" />;
    case "idle":
    case "done":
      return over > 0 ? (
        <Text render={<span />} variant="error">
          {`${over.toLocaleString("en")} characters past the ${BOARD_BRIEF_MAX.toLocaleString("en")} a brief holds.`}
        </Text>
      ) : (
        "It waits in Queued until someone takes it."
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
}: {
  readonly title: string;
  readonly brief: string;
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
  const over = briefOverBy(brief);
  const ready = onPut !== undefined && title.trim() !== "" && brief.trim() !== "" && over === 0;
  const submit = () => {
    if (ready && !putting) onPut?.();
  };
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
            room="dialog"
            title={title}
          />
        </DialogPanel>
        <DialogFooter>
          {/* One line's room, held: neither a press nor a refusal moves what is beside it. */}
          <Text
            className="min-h-5 min-w-0 flex-1 self-center max-sm:order-last"
            render={<p />}
            truncate
            variant="description"
          >
            <StatusLine over={over} put={put} />
          </Text>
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
