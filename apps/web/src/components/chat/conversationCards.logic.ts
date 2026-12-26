/**
 * Where the conversation draws the cards that wait on the person: each row's cards as anchors, in
 * the rows' order. A Needs you row goes to the row that holds the card.
 */
import type { CrewRun, OrchestrationThreadActivity } from "@t3tools/contracts";

import { engineVaultAskFor, vaultAskOf } from "../zerops/vault/vaultRequest.logic";
import type { OutcomeModel } from "./conversation.logic";
import type { DrawnWork } from "./drawnWork";
import { holdsItem } from "./timelineRows/attached.logic";
import type { MessagesTimelineRow } from "./timelineRows/row";
import { changeAnchor, crewRunCardId, taskCardId } from "./cardAnchors";

export { changeAnchor, crewRunCardId, taskCardId };

/** A run's work cards its answer or result row draws, as anchors. */
function carded(outcome: OutcomeModel, drawn: DrawnWork | undefined): ReadonlyArray<string> {
  return drawn === undefined ? [] : drawn(outcome).cards.map(changeAnchor);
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

/**
 * The cards a row draws that may wait on the person, as anchors, in their order inside it. A value's
 * card is its engine record's (`asks`, the conversation's records): a call without one, as one that
 * repeats an open ask, draws a plain line and no card.
 */
export function rowCardAnchors(
  row: MessagesTimelineRow,
  drawn?: DrawnWork,
  asks?: ReadonlyArray<OrchestrationThreadActivity>,
): ReadonlyArray<string> {
  switch (row.kind) {
    case "card":
      // A run's card: the cards its parts draw.
      return row.parts.flatMap((part) => rowCardAnchors(part, drawn, asks));
    case "vault-request":
    case "operation":
    case "proposal": {
      // A value asked for, or something proposed (a server to add): its card is the ask.
      const value = vaultAskOf(row.operation);
      if (value !== null) {
        const record = engineVaultAskFor(asks, value);
        return record === null ? [] : [record.requestId];
      }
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
        ...(row.report === undefined ? [] : carded(row.report, drawn)),
      ];
    case "outcome":
      // A run that said nothing: its result row draws them.
      return carded(row.outcome, drawn);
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
