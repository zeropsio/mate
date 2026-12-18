/**
 * The review dialog's own pure decisions (`ZeropsReviewDialog.tsx`): where it grows from and
 * which keys it keeps, apart from `ZeropsReview.logic.ts` so the always-mounted dialog loads
 * without the review's sheets. Pure: no clock.
 */
import type { ReviewPrimary } from "@t3tools/client-runtime/zerops";

/**
 * Where the review grows from: the point it was opened from, inside the review's own box —
 * the edge nearest the thing clicked when that is outside it, its centre when nothing was.
 * The review is laid out before it animates, so `popup` is its resting place.
 */
export function reviewOrigin(
  from: { readonly x: number; readonly y: number } | undefined,
  popup: {
    readonly left: number;
    readonly top: number;
    readonly width: number;
    readonly height: number;
  },
): { readonly x: number; readonly y: number } {
  if (from === undefined) return { x: popup.width / 2, y: popup.height / 2 };
  const clamp = (value: number, max: number) => Math.round(Math.min(Math.max(value, 0), max));
  return {
    x: clamp(from.x - popup.left, popup.width),
    y: clamp(from.y - popup.top, popup.height),
  };
}

/**
 * ⌘↵ (Ctrl+↵ off a Mac) presses the primary — only while it is safe to, and once: a key held
 * down repeats, and Merge would walk on into the release review it hands over to. Typed in a
 * field — the comment box — it is the field's, never the change's.
 */
export function pressesPrimary(
  event: {
    readonly key: string;
    readonly metaKey: boolean;
    readonly ctrlKey: boolean;
    readonly repeat: boolean;
    /** Pressed while the focus is in a field somebody types into. */
    readonly inField: boolean;
  },
  primary: Pick<ReviewPrimary, "safe" | "enabled"> | undefined,
): boolean {
  return (
    !event.repeat &&
    !event.inField &&
    event.key === "Enter" &&
    (event.metaKey || event.ctrlKey) &&
    primary !== undefined &&
    primary.safe &&
    primary.enabled
  );
}

/**
 * A key pressed in the review stays there: the conversation behind listens on the document — a
 * digit picks an answer, an arrow moves through them, a page key scrolls — and none of it is the
 * person's intent while the review has them. Escape alone goes on: it closes the review.
 */
export function keyStaysInReview(key: string): boolean {
  return key !== "Escape";
}

/** A field somebody types into: its keys are its own, ⌘↵ included. */
export function isField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return (
    target.isContentEditable ||
    target instanceof HTMLTextAreaElement ||
    target instanceof HTMLInputElement
  );
}
