/**
 * Which task the bar over a conversation's column names (`MateTaskBar`): the timeline reads which
 * chapter the top of the view stands in as it reads each scroll (`taskBarCard`), and says the
 * answer here, by the conversation; the bar draws it while that task is live. The tab's own and
 * never kept.
 */
import { useSyncExternalStore } from "react";

import type { MateTaskSource } from "@t3tools/contracts";

/** The card of a task in a conversation, by its conversation and the task it opened its turn with. */
export function taskCardKey(input: {
  readonly environmentId: string;
  readonly conversationId: string;
  readonly taskId: string | null;
  readonly source: MateTaskSource;
}): string {
  return [input.environmentId, input.conversationId, input.taskId ?? input.source.title].join("\n");
}

/** A row of the column as the bar reads it: the chapter it stands in (its task card's key; `null`:
 * none, `rowChapters`), and whether it is that card. */
export interface TaskBarRow {
  readonly chapter: string | null;
  readonly head: boolean;
}

/**
 * How far under the view's top the bar reads what the person reads beside it: right under the
 * capsule (its 8 px from the top, its 32 px, and 8 px of air). What stands above that line is
 * faded under the header.
 */
export const TASK_BAR_READ_LINE = 48;

/**
 * The card whose task the bar names, for the line `readLine` on the column's scroll (the view's
 * top and `TASK_BAR_READ_LINE`), each row's top on it given by `topOf` (rising with the index;
 * `null`: not known): the chapter of the row the line stands in, while that row is not the
 * chapter's own card (its card stands above it, out of view). None over a row of no chapter, none
 * while the card itself stands on the line, and none where the rows' places are not known.
 * `null`: no bar.
 */
export function taskBarCard(
  rows: ReadonlyArray<TaskBarRow>,
  topOf: (index: number) => number | null,
  readLine: number,
): string | null {
  // The last row starting at or above the line: the one it stands in.
  let low = 0;
  let high = rows.length - 1;
  let at = -1;
  while (low <= high) {
    const middle = (low + high) >> 1;
    const top = topOf(middle);
    if (top === null) return null;
    if (top <= readLine) {
      at = middle;
      low = middle + 1;
    } else high = middle - 1;
  }
  const row = rows[at];
  return row === undefined || row.head ? null : row.chapter;
}

/** The bar's card, by its conversation (`taskBarScope`). */
const named = new Map<string, string>();
const listeners = new Set<() => void>();
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};

/** A conversation's scope here: the environment and the conversation it is in. */
export function taskBarScope(environmentId: string, conversationId: string): string {
  return `${environmentId}\n${conversationId}`;
}

/** The timeline says which card the bar of the conversation `scope` names now; `null`: none. */
export function setTaskBarCard(scope: string, key: string | null): void {
  if ((named.get(scope) ?? null) === key) return;
  if (key === null) named.delete(scope);
  else named.set(scope, key);
  for (const listener of listeners) listener();
}

/** The card the bar of the conversation `scope` names, as its timeline last said; `null`: none. */
export function useTaskBarCard(scope: string): string | null {
  return useSyncExternalStore(
    subscribe,
    () => named.get(scope) ?? null,
    () => null,
  );
}
