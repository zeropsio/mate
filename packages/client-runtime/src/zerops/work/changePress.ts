/**
 * What a press of a change's act that HQ writes (Accept, Accept and merge, Merge, Ask its Mate,
 * Try again) can do now, and what came of the last one: one answer for every place that draws the
 * act (the change card, its folded row, its sheet), so a press is enabled exactly when it can be
 * sent and every press has one visible outcome.
 *
 * A press is pinned to the change's own HQ record (`changeReviewActions`), so it can be sent only
 * once that record is read and still offers it; until then the act stands disabled with its
 * reason, never a press that does something else (opens the sheet) or nothing. A record read again
 * (each time the change's list moves) holds nothing: the press names the revision it was made on,
 * and HQ refuses one the change moved under (`moved`).
 */

/** The change's own HQ record as the tab holds it (`hqChangeMetadata`). */
export type ChangePressRead =
  | { readonly kind: "reading" }
  | {
      readonly kind: "read";
      /** HQ stopped answering it. */
      readonly unavailable: boolean;
    }
  | { readonly kind: "gone" }
  | { readonly kind: "refused" | "unavailable"; readonly reason: string };

/** Why a press cannot be sent now. */
export type ChangePressHeld =
  /** The tab has no account connection to send it on yet. */
  | "connecting"
  /** HQ's link is lost: a write now is answered at once, unsent (`hqAwayAnswer`). */
  | "hq-away"
  /** The change's record is being read. */
  | "reading"
  /** HQ is not answering. */
  | "not-answering"
  /** HQ no longer has the change. */
  | "gone"
  /** HQ refused to read the change, or could not. */
  | "unreadable"
  /** HQ's record no longer offers the act: the change moved since the card was drawn. */
  | "not-offered";

export type ChangePressState =
  | { readonly kind: "ready" }
  /** A press of this change is on its way to HQ, or HQ's answer is being read back. */
  | { readonly kind: "on-its-way" }
  | { readonly kind: "held"; readonly cause: ChangePressHeld; readonly why: string };

/** What came of the last press, until the next one. */
export type ChangePressOutcome =
  /** HQ refused it, with its reason where it gave one. */
  | { readonly kind: "refused"; readonly reason: string | undefined }
  /** The change moved under the press: nothing was done. */
  | { readonly kind: "moved" }
  /** It never left this tab: HQ was out of reach, so nothing was sent. */
  | { readonly kind: "not-sent"; readonly reason: string | undefined }
  /** HQ did not confirm it: it may or may not have arrived. */
  | { readonly kind: "unanswered"; readonly reason: string | undefined };

export const CHANGE_PRESS_WORDS = {
  connecting: "Connecting to your account…",
  reading: "Reading it from HQ…",
  reconnecting: "Reconnecting to HQ…",
  notAnswering: "HQ is not answering right now. The press comes back when it does.",
  gone: "HQ no longer has this change.",
  unreadable: (reason: string) => `HQ could not read it: ${reason}`,
  notOffered: "This is no longer offered: it changed since. Its new state is on its way.",
  refused: (reason: string | undefined) =>
    reason === undefined ? "HQ refused the request." : `HQ refused the request: ${reason}`,
  notSent: (reason: string | undefined) =>
    reason === undefined ? "Not sent: HQ is out of reach." : `Not sent: ${reason}`,
  moved: "It changed since you saw it, so nothing was done.",
  unanswered: (reason: string | undefined) =>
    reason === undefined
      ? "HQ did not confirm the request."
      : `HQ did not confirm the request: ${reason}`,
} as const;

const READY: ChangePressState = { kind: "ready" };
const ON_ITS_WAY: ChangePressState = { kind: "on-its-way" };

const held = (cause: ChangePressHeld, why: string): ChangePressState => ({
  kind: "held",
  cause,
  why,
});

/**
 * What of a change's presses the tab has on their way: this surface's own (`sent`, by its press,
 * `askAgain` once HQ may not have received it), one made on another of the change's surfaces
 * (`elsewhere`), or a press asked again or its record read again after one (`settling`).
 */
export interface ChangePressesSent {
  readonly sent: { readonly press: string; readonly askAgain: boolean } | null;
  readonly elsewhere: boolean;
  readonly settling: boolean;
}

/**
 * Whether a press of `press` (one not named: any act but the one sent) waits on one already on its
 * way. A press HQ may not have received holds every act but its own: pressing that one again asks
 * HQ again, so it stands free.
 */
export function changePressUnderWay(sent: ChangePressesSent, press?: string): boolean {
  if (sent.elsewhere || sent.settling) return true;
  if (sent.sent === null) return false;
  return !sent.sent.askAgain || press !== sent.sent.press;
}

/**
 * Whether a press of one act can be sent now. `connected`: the tab can send on the account;
 * `hqAway`: the link to HQ is lost, so a write would be answered unsent; `underWay`: a press of
 * this change is on its way (`changePressUnderWay`); `offered`: the change's record holds a write
 * for the act.
 */
export function changePressState(
  read: ChangePressRead,
  {
    connected,
    hqAway = false,
    underWay,
    offered,
  }: {
    readonly connected: boolean;
    readonly hqAway?: boolean;
    readonly underWay: boolean;
    readonly offered: boolean;
  },
): ChangePressState {
  if (underWay) return ON_ITS_WAY;
  if (!connected) return held("connecting", CHANGE_PRESS_WORDS.connecting);
  if (hqAway) return held("hq-away", CHANGE_PRESS_WORDS.reconnecting);
  switch (read.kind) {
    case "reading":
      return held("reading", CHANGE_PRESS_WORDS.reading);
    case "gone":
      return held("gone", CHANGE_PRESS_WORDS.gone);
    case "refused":
    case "unavailable":
      return held("unreadable", CHANGE_PRESS_WORDS.unreadable(read.reason));
    case "read":
      if (read.unavailable) return held("not-answering", CHANGE_PRESS_WORDS.notAnswering);
      return offered ? READY : held("not-offered", CHANGE_PRESS_WORDS.notOffered);
  }
}

/** What a surface says of a press's outcome: its line, and whether it says something failed. */
export function changePressSaid(outcome: ChangePressOutcome): {
  readonly line: string;
  readonly failed: boolean;
} {
  switch (outcome.kind) {
    case "refused":
      return { line: CHANGE_PRESS_WORDS.refused(outcome.reason), failed: true };
    case "not-sent":
      return { line: CHANGE_PRESS_WORDS.notSent(outcome.reason), failed: true };
    case "unanswered":
      return { line: CHANGE_PRESS_WORDS.unanswered(outcome.reason), failed: true };
    case "moved":
      return { line: CHANGE_PRESS_WORDS.moved, failed: false };
  }
}
