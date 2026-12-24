/**
 * What the person opened in a conversation's rows — a group of a crew's card unfolded, a message
 * shown whole, a bubble of a run's work — kept for as long as the conversation is kept: a row the
 * list draws again, scrolled back to or come back to, stands as they left it, at the height the
 * list knows for it. Held in the row's own state, a fold scrolled far away and back was shut again
 * and the row another height (2026-12-24). Let go with its runs' folds (`forgetRunFolds`).
 */
import { createContext, use, useState } from "react";

import { TimelineRowCtx } from "./timelineContext";

/** The row of the conversation something stands in, by its id (`TimelineRowRoot`). */
export const TimelineRowKeyCtx = createContext<string | null>(null);

const kept = new Map<string, Map<string, unknown>>();

/** Forgets what was opened in a conversation the pane let go of. */
export function forgetKeptOpens(conversation: string): void {
  kept.delete(conversation);
}

/** Where a part of a row is kept: its conversation and row, or nowhere outside a conversation. */
function useKeptAt(part: string): { readonly conversation: string; readonly key: string } | null {
  const conversation = use(TimelineRowCtx)?.routeThreadKey ?? null;
  const row = use(TimelineRowKeyCtx);
  return conversation === null || row === null ? null : { conversation, key: `${row}#${part}` };
}

/**
 * A part of a row the person opens and shuts (`part`, one name per part of the row), as they left
 * it in this conversation, else `initial`. Outside a conversation's rows, the part's own state.
 */
export function useKeptOpen<T extends boolean | null = boolean>(
  part: string,
  initial: NoInfer<T>,
): [T, (open: T) => void] {
  const at = useKeptAt(part);
  const [open, setOpen] = useState<T>(() =>
    at !== null && kept.get(at.conversation)?.has(at.key) === true
      ? (kept.get(at.conversation)?.get(at.key) as T)
      : initial,
  );
  return [
    open,
    (next) => {
      if (at !== null) {
        const opens = kept.get(at.conversation) ?? new Map<string, unknown>();
        opens.set(at.key, next);
        kept.set(at.conversation, opens);
      }
      setOpen(next);
    },
  ];
}

/**
 * What a row keeps of its parts' opens in one place of its own (a run's chat, whose lines carry
 * theirs from its live slot to its history): the same one each time the row is drawn in this
 * conversation, else made for this draw.
 */
export function useKeptPlace<T>(part: string, make: () => T): T {
  const at = useKeptAt(part);
  const [own] = useState(() => {
    if (at === null) return make();
    const opens = kept.get(at.conversation) ?? new Map<string, unknown>();
    kept.set(at.conversation, opens);
    if (!opens.has(at.key)) opens.set(at.key, make());
    return opens.get(at.key) as T;
  });
  return own;
}
