/**
 * What a press of a change's act that HQ writes (Accept, Accept and merge, Merge, Ask its Mate,
 * Try again) can do now, and what came of the last one: one answer for every place that draws the
 * act (the change card, its folded row, its sheet), so a press is enabled exactly when it can be
 * sent and every press has one visible outcome.
 *
 * A press is pinned to the change's own HQ record (`changeReviewActions`), so it is sent only once
 * that record is read and still offers it. That record is the change as the application's detail
 * lists it, its review read or not (`changePressRecord`, data/projections/hqChangeMetadata). A press is never dead: one drawn from the change's Work
 * while that record is read, or lags behind Work, can be pressed and goes once the record is read
 * again (`changePressAwaited`); one held for another reason is drawn held and, pressed, says why;
 * only a press already on its way stands disabled. A record read again (each time the change's
 * list moves) holds nothing: the press names the revision it was made on, and HQ refuses one the
 * change moved under (`moved`).
 */

/** The change's own HQ record as the tab holds it (`hqChangeMetadata`). */
export type ChangePressRead =
  | { readonly kind: "reading" }
  | {
      readonly kind: "read";
      /** Read again just now: what it holds may be from before. */
      readonly refreshing: boolean;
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
  | "not-offered"
  /** HQ has compared the change with a main that moved for longer than a press waits. */
  | "judging";

export type ChangePressState =
  | { readonly kind: "ready" }
  /**
   * Drawn from the change's Work while HQ's record of it is read, or lags behind Work: it can be
   * pressed, shows on its way at once, and goes once the record is read again
   * (`changePressAwaited`).
   */
  | { readonly kind: "awaits-record" }
  /** A press of this change is on its way to HQ, or HQ's answer is being read back. */
  | { readonly kind: "on-its-way" }
  | { readonly kind: "held"; readonly cause: ChangePressHeld; readonly why: string };

/** What came of the last press, until the next one. */
export type ChangePressOutcome =
  | { readonly kind: "checking" | "answer"; readonly line: string }
  /** HQ refused it, with its reason where it gave one. */
  | { readonly kind: "refused"; readonly reason: string | undefined }
  /** The change moved under the press: nothing was done. */
  | { readonly kind: "moved" }
  /** It never reached HQ (out of reach, or not answering): nothing was done, and it may be pressed again. */
  | { readonly kind: "not-sent" }
  /** HQ did not confirm it: it may or may not have arrived. */
  | { readonly kind: "unanswered"; readonly reason: string | undefined }
  /** It could not be sent: why its press stands held (`ChangePressState`). */
  | Extract<ChangePressState, { readonly kind: "held" }>;

/**
 * Whether the last press's outcome is still said. A held press's why stands while its hold does,
 * so "Reconnecting…" never outlives the reconnection; one HQ no longer offers, or still compares
 * with main, says so until the record offers that act again (`offered`).
 */
export function changePressOutcomeStands(
  outcome: ChangePressOutcome,
  hold: ChangePressState,
  offered: boolean,
): boolean {
  if (outcome.kind !== "held") return true;
  if (outcome.cause === "not-offered" || outcome.cause === "judging") return !offered;
  return hold.kind === "held";
}

/**
 * Whether the change's record, read after a press whose answer was lost, says where it stands: the
 * record is read and no longer offers that act, so HQ took the press or the change moved on. The
 * record then speaks for itself, and "it may not have gone through" beside it would be untrue.
 */
export function changePressResolved(read: ChangePressRead, offered: boolean): boolean {
  if (read.kind === "gone") return true;
  return read.kind === "read" && !read.refreshing && !read.unavailable && !offered;
}

export const draftMoved = (code?: string) =>
  code === "revision_moved" || code === "draft_not_ready";

export const CHANGE_PRESS_WORDS = {
  checking: "Mate is checking what happened.",
  connecting: "Connecting to your account…",
  reading: "Reading it…",
  reconnecting: "Reconnecting…",
  notAnswering: "No answer. Try again in a moment.",
  gone: "This change is gone.",
  unreadable: (reason: string) => `Couldn't read it: ${reason}`,
  notOffered: "This is no longer offered: it changed since. Its new state is on its way.",
  judging: "It's still being compared with the merged code. Try again in a moment.",
  refused: "It wasn't done.",
  noReason: "No reason was given.",
  notSent: "It didn't go through.",
  pressAgain: "Nothing changed. Press it again.",
  moved: "It changed since you saw it, so nothing was done.",
  unanswered: "It may not have gone through.",
  readAgain: "Read it again to see where it stands.",
} as const;

const READY: ChangePressState = { kind: "ready" };
const AWAITS_RECORD: ChangePressState = { kind: "awaits-record" };
const ON_ITS_WAY: ChangePressState = { kind: "on-its-way" };

const held = (cause: ChangePressHeld, why: string): ChangePressState => ({
  kind: "held",
  cause,
  why,
});

/**
 * What of a change's presses the tab has on their way: this surface's own (`sent`, by its press,
 * `askAgain` once HQ may not have received it), one made on another of the change's surfaces
 * (`elsewhere`), or a press asked again, one waiting for its record (`awaits-record`), or the
 * record read again after a press (`settling`).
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
 * for the act; `drawnByWork`: the surface draws the press from the change's Work, which the record
 * can lag behind, so a record still read or not offering it yet awaits the record.
 */
export function changePressState(
  read: ChangePressRead,
  {
    connected,
    hqAway = false,
    underWay,
    offered,
    drawnByWork = false,
  }: {
    readonly connected: boolean;
    readonly hqAway?: boolean;
    readonly underWay: boolean;
    readonly offered: boolean;
    readonly drawnByWork?: boolean;
  },
): ChangePressState {
  if (underWay) return ON_ITS_WAY;
  if (!connected) return held("connecting", CHANGE_PRESS_WORDS.connecting);
  if (hqAway) return held("hq-away", CHANGE_PRESS_WORDS.reconnecting);
  switch (read.kind) {
    case "reading":
      return drawnByWork ? AWAITS_RECORD : held("reading", CHANGE_PRESS_WORDS.reading);
    case "gone":
      return held("gone", CHANGE_PRESS_WORDS.gone);
    case "refused":
    case "unavailable":
      return held("unreadable", CHANGE_PRESS_WORDS.unreadable(read.reason));
    case "read":
      if (read.unavailable) return held("not-answering", CHANGE_PRESS_WORDS.notAnswering);
      if (offered) return READY;
      return drawnByWork ? AWAITS_RECORD : held("not-offered", CHANGE_PRESS_WORDS.notOffered);
  }
}

/** Where a press made on a record still read (`awaits-record`) stands as that record moves. */
export type ChangePressAwaited =
  | { readonly kind: "wait" }
  | { readonly kind: "send" }
  | Extract<ChangePressState, { readonly kind: "held" }>;

/**
 * Where HQ's comparison of the change with main stands, by the record's next move (`wait-core`).
 * Each time main moves HQ offers no Accept or Merge until it has compared the change again, about
 * a second; `overdue`, it has for longer than a press waits.
 */
export type ChangeJudging = "judged" | "judging" | "overdue";

const WAIT: ChangePressAwaited = { kind: "wait" };
const SEND: ChangePressAwaited = { kind: "send" };

/**
 * A press that awaits the record: sent the moment the record is read, settled and offers it;
 * once a read of it asked after the press has ended (`asked`, the data layer's `ReadAfresh`),
 * sent where that read offers it and held with its cause where it does not. Only a change HQ
 * still compares with main (`judging`) is waited for past it, until that is overdue.
 */
export function changePressAwaited(
  read: ChangePressRead,
  {
    offered,
    asked,
    judging,
  }: {
    readonly offered: boolean;
    readonly asked: "answered" | "refused" | "unanswered" | undefined;
    readonly judging: ChangeJudging;
  },
): ChangePressAwaited {
  if (asked === undefined)
    return read.kind === "read" && !read.refreshing && !read.unavailable && offered ? SEND : WAIT;
  switch (read.kind) {
    case "gone":
      return heldAwaited("gone", CHANGE_PRESS_WORDS.gone);
    case "refused":
    case "unavailable":
      return heldAwaited("unreadable", CHANGE_PRESS_WORDS.unreadable(read.reason));
    case "reading":
      return heldAwaited("not-answering", CHANGE_PRESS_WORDS.notAnswering);
    case "read":
      if (asked === "unanswered" || read.unavailable)
        return heldAwaited("not-answering", CHANGE_PRESS_WORDS.notAnswering);
      if (offered) return SEND;
      if (judging === "judging") return WAIT;
      return judging === "overdue"
        ? heldAwaited("judging", CHANGE_PRESS_WORDS.judging)
        : heldAwaited("not-offered", CHANGE_PRESS_WORDS.notOffered);
  }
}

const heldAwaited = (cause: ChangePressHeld, why: string): ChangePressAwaited => ({
  kind: "held",
  cause,
  why,
});

/**
 * A press that came to nothing, as every surface says it: what happened, then why or what to do.
 * None for an outcome that is no failure (moved under it, or held).
 */
export function changePressFailure(
  outcome: ChangePressOutcome,
): { readonly what: string; readonly reason: string } | undefined {
  switch (outcome.kind) {
    case "refused":
      return {
        what: CHANGE_PRESS_WORDS.refused,
        reason: outcome.reason ?? CHANGE_PRESS_WORDS.noReason,
      };
    case "not-sent":
      return { what: CHANGE_PRESS_WORDS.notSent, reason: CHANGE_PRESS_WORDS.pressAgain };
    case "unanswered":
      return {
        what: CHANGE_PRESS_WORDS.unanswered,
        reason: outcome.reason ?? CHANGE_PRESS_WORDS.readAgain,
      };
    case "answer":
      return { what: outcome.line, reason: "" };
    case "checking":
    case "moved":
    case "held":
      return undefined;
  }
}

/** Whether a row HQ asks the reader by draws its press: until the change is read, and while HQ offers it. */
export const changePressShown = (
  offers: ReadonlyArray<{ readonly press: string }> | undefined,
  press: string,
): boolean => offers === undefined || offers.some((offer) => offer.press === press);

/** What a surface says of a press's outcome: its line, and whether it says something failed. */
export function changePressSaid(outcome: ChangePressOutcome): {
  readonly line: string;
  readonly failed: boolean;
} {
  switch (outcome.kind) {
    case "checking":
    case "answer":
      return { line: outcome.line, failed: outcome.kind === "answer" };
    case "moved":
      return { line: CHANGE_PRESS_WORDS.moved, failed: false };
    case "held":
      return { line: outcome.why, failed: false };
  }
  const failure = changePressFailure(outcome);
  return { line: `${failure?.what ?? ""} ${failure?.reason ?? ""}`.trim(), failed: true };
}

/**
 * What a Merge's own attempt came to where it ended short of merged (`actState`): moved under it,
 * never received (HQ out of reach or not answering, so the press is offered again), refused in
 * HQ's words, or unconfirmed; none while it works or once it merged.
 */
export function mergeAttemptOutcome(
  act:
    | { readonly stage: "working" | "done" }
    | {
        readonly stage: "failed";
        readonly code: string | null;
        readonly reason: string | null;
        readonly unsent?: true;
      }
    | { readonly stage: "unconfirmed"; readonly next: string | null },
): ChangePressOutcome | undefined {
  switch (act.stage) {
    case "failed":
      if (act.code === "revision_moved") return { kind: "moved" };
      if (act.unsent === true) return { kind: "not-sent" };
      return { kind: "refused", reason: act.reason ?? undefined };
    case "unconfirmed":
      return { kind: "unanswered", reason: act.next ?? undefined };
    case "working":
    case "done":
      return undefined;
  }
}
