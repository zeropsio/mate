/**
 * Where the conversation draws the cards that wait on the person: each row's cards as anchors, in
 * the rows' order. A Needs you row goes to the row that holds the card.
 */
import { vaultAskAnchor, vaultAskOf } from "../zerops/vault/vaultRequest.logic";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";

const CHANGE_ANCHOR = "change:";

/** A change's work card, as its turn's answer or result row holds it (`OutcomeModel.cards`). */
export function changeAnchor(repository: string, number: number): string {
  return `${CHANGE_ANCHOR}${repository}#${String(number)}`;
}

/** The change a work card's anchor names (`changeAnchor`); `null` for any other card's. */
export function changeOfAnchor(
  anchor: string,
): { readonly repo: string; readonly number: number } | null {
  if (!anchor.startsWith(CHANGE_ANCHOR)) return null;
  const hash = anchor.lastIndexOf("#");
  const number = Number(anchor.slice(hash + 1));
  return hash <= CHANGE_ANCHOR.length || !Number.isInteger(number)
    ? null
    : { repo: anchor.slice(CHANGE_ANCHOR.length, hash), number };
}

/** A task's card in the conversation: its chapter, or the board ask that heads it here. */
export function taskCardId(taskId: string): string {
  return `task:${taskId}`;
}

/** A crew's run's own card in the conversation it reports to (`crewRunsIn`). */
export function crewRunCardId(runId: string): string {
  return `crew-run:${runId}`;
}

/** The cards a row draws that may wait on the person, as anchors, in their order inside it. */
export function rowCardAnchors(row: MessagesTimelineRow): ReadonlyArray<string> {
  switch (row.kind) {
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
      // A turn's answer draws the work cards its run left under its words (`AnswerWork`).
      return (row.report?.cards ?? []).map((change) =>
        changeAnchor(change.repository, change.number),
      );
    case "outcome":
      // A run that said nothing: its result row draws them.
      return (row.outcome.cards ?? []).map((change) =>
        changeAnchor(change.repository, change.number),
      );
    case "start-request":
      return [row.ask.requestId];
    case "task-ask":
      return row.taskId === null ? [] : [taskCardId(row.taskId)];
    case "crew-run":
      return [crewRunCardId(row.run.runId)];
    case "board-request":
      return row.task === undefined
        ? [row.requestId]
        : [row.requestId, taskCardId(row.task.taskId)];
    default:
      return [];
  }
}
