/**
 * One Stop for a Mate's conversation, whichever control sends it — the menu row's ■, the
 * composer's ■, the keybinding — and what every surface says of it: "Stopping…" from the press,
 * before the Mate answers, and on every device once the Mate's row says a Stop is in force;
 * then one outcome: a turn it stopped says so on its own head, work a turn left that it stopped
 * says "Stopped — nothing more will change.", a turn that finished on its own first says
 * "Couldn't stop"; and the Stop given back, with why, when the Mate refused it (S21-02: three
 * presses on two controls, and still no telling whether the app was being changed).
 *
 * @module zerops/conversationStop.logic
 */
/** A press of a conversation's Stop on this page: the turn it was pressed under, and its answer. */
export interface StopPress {
  readonly turnId: string | null;
  /** Why the Mate refused it; null while it is taken or still on its way. */
  readonly refused: string | null;
  /** Pressed once its turn was over: it stops the work the turn left running, never the turn. */
  readonly turnOver?: boolean;
  /**
   * The Mate answered that the turn it was pressed under had ended (`run-ended`): nothing was
   * stopped. Said while a later turn works, which this Stop never touched.
   */
  readonly ended?: true;
}

type ConversationStop =
  | { readonly kind: "none" }
  | { readonly kind: "stopping" }
  | { readonly kind: "stopped" }
  /** The turn it was pressed under finished on its own before the Stop reached it. */
  | { readonly kind: "missed" }
  | { readonly kind: "refused"; readonly reason: string };

export const STOPPING_WORDS = "Stopping…";
export const STOPPED_WORDS = "Stopped — nothing more will change.";
export const MISSED_WORDS = "Couldn't stop: it had already finished.";
export const LATER_TURN_WORDS =
  "Not stopped: the turn you stopped had ended, and a newer one is working. Press Stop to stop it.";

const NONE: ConversationStop = { kind: "none" };
const STOPPING: ConversationStop = { kind: "stopping" };
const STOPPED: ConversationStop = { kind: "stopped" };
const MISSED: ConversationStop = { kind: "missed" };

/**
 * Whether a press of the Stop speaks for this turn: only under the turn it was pressed under. A
 * later turn's wait on its helpers is its own, with its own Stop.
 */
const pressedUnder = (press: StopPress | null, turnId: string | null): boolean =>
  press !== null && press.turnId === turnId;

/**
 * What a conversation's Stop says now. The Mate's word that a person's Stop is in force reads as
 * stopping wherever it was pressed; a press here reads as stopping until nothing runs. Then it
 * says one outcome: a turn it stopped, nothing more (its head says "stopped by you"); the work a
 * turn left, stopped; a turn that ended otherwise (its agent finished first), missed — never
 * "Stopped" under an answer that went on to its end. A press under an earlier turn says nothing of
 * a later one: that turn is its own.
 */
export function conversationStop(input: {
  readonly press: StopPress | null;
  /** The Mate's row says a person's Stop is in force. */
  readonly stopping: boolean;
  /** Something of the conversation still runs: a turn, or work a turn left. */
  readonly working: boolean;
  /** The conversation's latest turn. */
  readonly turnId: string | null;
  /** The latest turn ended interrupted (a Stop), not finished or broken off. */
  readonly turnStopped: boolean;
}): ConversationStop {
  if (input.stopping && input.working) return STOPPING;
  // Refused for a turn that had ended while a later one began: said over the later turn's work.
  if (input.press?.ended === true && input.press.turnId !== input.turnId)
    return input.working ? { kind: "refused", reason: LATER_TURN_WORDS } : NONE;
  if (!pressedUnder(input.press, input.turnId)) return NONE;
  const press = input.press!;
  if (press.refused !== null) return { kind: "refused", reason: press.refused };
  if (input.working) return STOPPING;
  if (press.turnOver === true) return STOPPED;
  return input.turnStopped ? NONE : MISSED;
}

/**
 * The Mate's refusals that are no refusal of a Stop: another control or device asked first, or
 * what it would stop had already ended (`run-ended`, kept on the press as `ended`). The record
 * says what runs.
 */
const NOT_REFUSED: ReadonlySet<string> = new Set([
  "stop-already-asked",
  "run-not-running",
  "run-ended",
]);

/**
 * Why a Stop failed, in the person's words, from the engine's refusal code (`engineRefusalCode`)
 * and the failure; null when its failure leaves nothing to say.
 */
export function stopRefusal(code: string | null, failure: unknown): string | null {
  if (code !== null && NOT_REFUSED.has(code)) return null;
  if (typeof failure !== "object" || failure === null) return "The Mate could not be stopped.";
  const { message } = failure as { readonly message?: unknown };
  return typeof message === "string" && message.trim() !== ""
    ? message
    : "The Mate could not be stopped.";
}

/**
 * A Mate's activity with this tab's press of its Stop laid over it: stopping from the press, before
 * the Mate's row says so.
 */
export function withStopPress<
  A extends {
    readonly kind: string;
    readonly turnId?: string | undefined;
    readonly stopping?: true | undefined;
  },
>(activity: A | undefined, press: StopPress | null): A | undefined {
  if (activity === undefined || press === null || activity.stopping === true) return activity;
  const stop = conversationStop({
    press,
    stopping: false,
    working: activity.kind === "working",
    turnId: activity.turnId ?? null,
    turnStopped: false,
  });
  return stop.kind === "stopping" ? { ...activity, stopping: true } : activity;
}
