/**
 * The decisions behind taking a person to an ask's card (`askReveal.ts`): which asks the
 * conversation still waits on, and what a reveal does next while the card's row may stand in
 * turns the conversation has not read yet.
 */
import {
  BOARD_ASK_ACTIVITY_KIND,
  MIRROR_ASK_ACTIVITY_KIND,
  ORIGIN_ASK_ACTIVITY_KIND,
  START_ASK_ACTIVITY_KIND,
} from "@t3tools/client-runtime/data";
import type { OrchestrationThreadActivity } from "@t3tools/contracts";

/** The asks whose card stands in the conversation under the run that asked, by engine request. */
const CARDED_ASKS: ReadonlySet<string> = new Set([
  BOARD_ASK_ACTIVITY_KIND,
  MIRROR_ASK_ACTIVITY_KIND,
  ORIGIN_ASK_ACTIVITY_KIND,
  START_ASK_ACTIVITY_KIND,
]);

/**
 * The engine requests the conversation still waits on whose card stands in the conversation, one
 * a line, oldest first: every open one, however far back it was asked. As a string, so a change
 * elsewhere in the thread reads the same.
 */
export function openCardedAsksKey(
  activities: ReadonlyArray<OrchestrationThreadActivity> | undefined,
): string {
  return (activities ?? [])
    .flatMap((activity) => {
      if (!CARDED_ASKS.has(activity.kind)) return [];
      const payload = activity.payload as {
        readonly requestId?: unknown;
        readonly state?: unknown;
      };
      return payload.state === "open" && typeof payload.requestId === "string"
        ? [payload.requestId]
        : [];
    })
    .join("\n");
}

/** What a reveal does next. */
export type RevealStep =
  /** The row is there: scroll to it, ring its card and focus its first control. */
  | { readonly kind: "show"; readonly index: number }
  /** Ask the conversation for its next earlier turns. */
  | { readonly kind: "read-earlier" }
  /** Earlier turns are on their way. */
  | { readonly kind: "wait" }
  /** All of the conversation is read and no row holds the card: it is gone. */
  | { readonly kind: "gone" }
  /** The earlier turns asked for did not come. */
  | { readonly kind: "unread" };

/**
 * The next step of a reveal: the row once it holds the card; else the conversation's earlier turns,
 * a page at a time, each asked for once — a page that came back with the turns beginning where they
 * did before was not read; with no earlier turns left, the card is in none of them.
 */
export function revealStep(input: {
  /** The row that holds the card; -1 where none of the rows read does. */
  readonly index: number;
  /** Earlier turns the conversation has not read: where the read ones begin, and whether a read is
   * on its way; `null` once every turn is read. */
  readonly earlier: { readonly from: string; readonly loading: boolean } | null;
  /** The read this reveal asked for: where the read turns began then, and whether it was seen on
   * its way since; `null` before it asked. */
  readonly asked: { readonly from: string; readonly seenLoading: boolean } | null;
}): RevealStep {
  if (input.index >= 0) return { kind: "show", index: input.index };
  if (input.earlier === null) return { kind: "gone" };
  if (input.earlier.loading) return { kind: "wait" };
  if (input.asked === null || input.asked.from !== input.earlier.from)
    return { kind: "read-earlier" };
  return input.asked.seenLoading ? { kind: "unread" } : { kind: "wait" };
}
