/**
 * Every Board proposal still waiting on the person, as one row above the composer
 * (`boardAsksOpen`): the asking Mate's face, how many tasks wait to be put, their titles, and one
 * press that opens them together in a dialog, each its own card with its own presses (Put on board,
 * Edit, Not now). Props only: the conversation's watch (`BoardAskWatch`) reads them and holds the
 * dialog, so the dialog outlives the row when its last proposal is put.
 */
import type { ReactNode } from "react";

import { AskDock } from "../../ask/AskCard";
import { AskCardSighted } from "../../ask/askReveal";
import { Button } from "../../ui/button";
import { Dialog, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "../../ui/dialog";

/** One open proposal as the row counts it: a plan is as many tasks as it holds. */
export interface OpenBoardProposal {
  readonly requestId: string;
  readonly title: string;
  readonly tasks: number;
}

/** "1 task to put on the Board", "3 tasks to put on the Board". */
export function boardProposalsWords(proposals: ReadonlyArray<OpenBoardProposal>): string {
  const tasks = proposals.reduce((sum, proposal) => sum + proposal.tasks, 0);
  return `${String(tasks)} ${tasks === 1 ? "task" : "tasks"} to put on the Board`;
}

/** The row: how many, their titles, and the press that opens them. */
export function BoardProposalsRow({
  proposals,
  face,
  onOpen,
}: {
  readonly proposals: ReadonlyArray<OpenBoardProposal>;
  readonly face: ReactNode;
  readonly onOpen: () => void;
}) {
  const words = boardProposalsWords(proposals);
  return (
    <AskDock
      actions={
        <Button onClick={onOpen} size="sm" variant="secondary">
          Put on board…
        </Button>
      }
      detail={
        <span className="block truncate">
          {proposals.map((proposal) => proposal.title).join(" · ")}
        </span>
      }
      face={face}
      kind="board"
      label={words}
      state="waiting"
      title={words}
    />
  );
}

/**
 * The proposals together, each its own card: one put or put off turns into its told line where it
 * stands and stays until the dialog closes, so nothing in it moves as the person goes down it.
 */
export function BoardProposalsDialog({
  open,
  onOpenChange,
  cards,
}: {
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly cards: ReactNode;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      {/* The conversation's width: each card lays out as it does there. */}
      <DialogPopup
        className="max-w-3xl"
        // Focus starts on the first Put on board that may be pressed, never on a card's ···.
        initialFocus={() =>
          document.querySelector<HTMLElement>(
            "[data-board-proposals] [data-ask-main]:not(:disabled)",
          ) ?? true
        }
      >
        <DialogHeader>
          <DialogTitle>For the Board</DialogTitle>
        </DialogHeader>
        <DialogPanel>
          <div className="grid gap-3" data-board-proposals="">
            <AskCardSighted value={false}>{cards}</AskCardSighted>
          </div>
        </DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}

/**
 * The cards the dialog holds: those it held, then any proposal open now that it did not, in the
 * order asked.
 */
export function heldProposals(
  held: ReadonlyArray<string>,
  open: ReadonlyArray<OpenBoardProposal>,
): ReadonlyArray<string> {
  const known = new Set(held);
  const added = open.map(({ requestId }) => requestId).filter((id) => !known.has(id));
  return added.length === 0 ? held : [...held, ...added];
}
