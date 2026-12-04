/**
 * Saying something on a change uses the account's `change-comment` operation. Its refusal is
 * shown under the box, and a lost answer keeps the person's words in the draft.
 */
import type { OperationProgress, Operations } from "@t3tools/client-runtime/data";
import { HQ_WRITE_UNCERTAIN } from "@t3tools/client-runtime/zerops/hq";

type CommentIntent = Extract<
  Parameters<Operations["submit"]>[0],
  { readonly kind: "change-comment" }
>;

/** What the person is told of a comment HQ did not take; `null` once HQ took it. */
function commentRefusal(progress: OperationProgress): string | null {
  switch (progress.stage) {
    case "refused":
      return progress.reason;
    case "unsent":
      return progress.reason ?? "HQ could not be reached.";
    case "uncertain":
      return HQ_WRITE_UNCERTAIN;
    default:
      return null;
  }
}

type Said =
  | { readonly kind: "accepted"; readonly requestId: string }
  /** Its answer lost: HQ's conversation may still show it, which then ends it (`landedAfterLoss`). */
  | { readonly kind: "uncertain"; readonly requestId: string; readonly reason: string }
  | { readonly kind: "refused"; readonly reason: string };

export async function sayOnChange(
  submit: (
    intent: CommentIntent,
  ) => Promise<{ readonly requestId: string; readonly progress: OperationProgress }>,
  intent: CommentIntent,
): Promise<Said> {
  const { requestId, progress } = await submit(intent);
  const refusal = commentRefusal(progress);
  if (refusal === null) return { kind: "accepted", requestId };
  return progress.stage === "uncertain"
    ? { kind: "uncertain", requestId, reason: refusal }
    : { kind: "refused", reason: refusal };
}

/** Whether a comment whose answer was lost turned out to be HQ's: its conversation shows it. */
export function landedAfterLoss(progress: OperationProgress): boolean {
  return progress.stage === "done" || progress.stage === "reflected";
}

/**
 * The sends of this tab: one per change, person and words, so a second press of the same words —
 * also in a review closed and opened again — joins the first.
 */
export function makeCommentSends() {
  const sends = new Map<string, Promise<Said>>();
  return (key: string, run: () => Promise<Said>) => {
    const held = sends.get(key);
    if (held !== undefined) return held;
    const said = run().finally(() => {
      sends.delete(key);
    });
    sends.set(key, said);
    return said;
  };
}
