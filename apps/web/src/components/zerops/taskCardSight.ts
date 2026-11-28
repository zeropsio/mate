/**
 * Which task the bar over a conversation's column names (`MateTaskBar`): the timeline reads where
 * its task cards stand against the view as it reads each scroll (`taskBarCard`), and says the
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

/** A task card in the column: its key, and its top and bottom on the column's scroll. */
export interface TaskCardPlace {
  readonly key: string;
  readonly top: number;
  readonly bottom: number;
}

/**
 * The card whose task the bar names, for the view from `view.top` to `view.bottom` on the same
 * scroll: none while any task card is in view, even in part; otherwise the nearest card above the
 * view, the task whose stretch is being read; none where no card is above it. A card below the
 * view is never named: what is read there has not reached that task yet. `null`: no bar.
 */
export function taskBarCard(
  cards: ReadonlyArray<TaskCardPlace>,
  view: { readonly top: number; readonly bottom: number },
): string | null {
  let above: TaskCardPlace | null = null;
  for (const card of cards) {
    if (card.bottom > view.top && card.top < view.bottom) return null;
    if (card.bottom <= view.top && (above === null || card.top > above.top)) above = card;
  }
  return above?.key ?? null;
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
