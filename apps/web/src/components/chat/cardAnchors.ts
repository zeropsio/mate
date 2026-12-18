/**
 * The conversation's card ids (`conversationCards.logic.ts`), apart so a press that opens a card
 * (`pressDraft`) loads without the conversation's list.
 */

/**
 * A change's work card, as its turn's answer or result row holds it (`OutcomeModel.cards`): by its
 * application and its number, so one application's #5 never stands for another's.
 */
export function changeAnchor(change: { readonly appId: string; readonly number: number }): string {
  return `change:${change.appId}#${String(change.number)}`;
}

/** A task's card in the conversation: its chapter, or the board ask that heads it here. */
export function taskCardId(taskId: string): string {
  return `task:${taskId}`;
}

/** A crew's run's own card in the conversation it reports to (`crewRunsIn`). */
export function crewRunCardId(runId: string): string {
  return `crew-run:${runId}`;
}
