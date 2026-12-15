/**
 * Where the conversation draws the cards that wait on the person: each row's cards as anchors, in
 * the rows' order. A Needs you row goes to the row that holds the card.
 */
import type { CrewRun } from "@t3tools/contracts";

import { vaultAskAnchor, vaultAskOf } from "../zerops/vault/vaultRequest.logic";
import type { OutcomeModel } from "./conversation.logic";
import { holdsItem, type MessagesTimelineRow } from "./MessagesTimeline.logic";

/**
 * Under One draft, the Drafts whose settled reply's head decides (`decidingHeads`), by the run's
 * outcome: the record row whose line draws that head holds each, and the answer drops its card.
 * Absent on a Step by step Mate, or while HQ is unread: every Draft stands on its card.
 */
export type DraftHeads = (outcome: OutcomeModel) => ReadonlyArray<number>;

/** A run's cards that its head does not hold: the ones its answer or result row still draws. */
function carded(outcome: OutcomeModel, heads: DraftHeads | undefined): ReadonlyArray<string> {
  const headed = heads === undefined ? [] : heads(outcome);
  return (outcome.cards ?? [])
    .filter((change) => !headed.includes(change.number))
    .map((change) => changeAnchor(change.number));
}

const CHANGE_ANCHOR = "change:";

/** A change's work card, as its turn's answer or result row holds it (`OutcomeModel.cards`). */
export function changeAnchor(number: number): string {
  return `${CHANGE_ANCHOR}#${String(number)}`;
}

/** The change a work card's anchor names (`changeAnchor`); `null` for any other card's. */
export function changeOfAnchor(anchor: string): { readonly number: number } | null {
  if (!anchor.startsWith(`${CHANGE_ANCHOR}#`)) return null;
  const number = Number(anchor.slice(CHANGE_ANCHOR.length + 1));
  return Number.isInteger(number) ? { number } : null;
}

/** A task's card in the conversation: its chapter, or the board ask that heads it here. */
export function taskCardId(taskId: string): string {
  return `task:${taskId}`;
}

/** A crew's run's own card in the conversation it reports to (`crewRunsIn`). */
export function crewRunCardId(runId: string): string {
  return `crew-run:${runId}`;
}

/** A task's card a fence drew in the conversation (`crew-ask`, `crew-run`), by the fence's key. */
export function crewTaskCardId(key: string): string {
  return `crew-task:${key}`;
}

/** Where a crew's task's card stands in the conversation its run reports to (`crewTaskCardOf`). */
export interface CrewTaskCardPlace {
  /** The conversation the run reports to (`CrewRun.from`). */
  readonly conversationId: string;
  /** The card, as a reveal finds it in its row (`SightedCard`). */
  readonly cardId: string;
  /** Whether a conversation row holds the card. */
  readonly holds: (row: MessagesTimelineRow) => boolean;
}

/**
 * Where a crew's run shows its task's card: in the conversation it reports to, the run's own row
 * where it has one (a run no card started: Give it a task, the Board's Take), else the card that
 * started it, in the item the run names (`run.from.item`); `null` for a run that names no
 * conversation, whose task is said in words.
 */
export function crewTaskCardOf(
  run: Pick<CrewRun, "id" | "ask" | "from">,
): CrewTaskCardPlace | null {
  const { from, ask } = run;
  if (from === undefined) return null;
  if (ask === undefined)
    return {
      conversationId: from.conversationId,
      cardId: crewRunCardId(run.id),
      holds: (row) => row.kind === "crew-run" && row.run.runId === run.id,
    };
  const { item } = from;
  return {
    conversationId: from.conversationId,
    cardId: crewTaskCardId(ask),
    holds: (row) => item !== undefined && holdsItem(row, item),
  };
}

/** The cards a row draws that may wait on the person, as anchors, in their order inside it. */
export function rowCardAnchors(
  row: MessagesTimelineRow,
  heads?: DraftHeads,
): ReadonlyArray<string> {
  switch (row.kind) {
    case "card":
      // A run's card: the cards its parts draw.
      return row.parts.flatMap((part) => rowCardAnchors(part, heads));
    case "vault-request":
    case "operation":
    case "proposal": {
      // A value asked for, or something proposed (a server to add): its card is the ask.
      const value = vaultAskOf(row.operation);
      if (value !== null) return [vaultAskAnchor(value)];
      return row.operation.proposal === undefined ? [] : [row.operation.proposal.id];
    }
    case "mirror-request":
      return [row.requestId];
    case "message":
      // A crew's card in a task's chapter is that task's card; a turn's answer draws the work
      // cards its run left under its words (`AnswerWork`).
      return [
        ...(row.taskCard === true && row.chapterTask !== undefined
          ? [taskCardId(row.chapterTask.taskId)]
          : []),
        ...(row.report === undefined ? [] : carded(row.report, heads)),
      ];
    case "outcome":
      // A run that said nothing: its result row draws them.
      return carded(row.outcome, heads);
    case "turn-work":
      // A turn still running: the cards of the Drafts it works on stand under it.
      return carded(row.outcome, heads);
    case "record":
      // Its settled line draws the reply's head (`NowLine`): the Drafts that head decides.
      return heads === undefined || row.outcome === null || row.status === null || row.live
        ? []
        : heads(row.outcome).map(changeAnchor);
    case "start-request":
      return [row.ask.requestId];
    case "task-ask":
      return row.taskId === null || row.crewCard === true ? [] : [taskCardId(row.taskId)];
    case "crew-run":
      return [crewRunCardId(row.run.runId)];
    case "board-request":
      return row.task === undefined || row.crewCard === true
        ? [row.requestId]
        : [row.requestId, taskCardId(row.task.taskId)];
    default:
      return [];
  }
}
