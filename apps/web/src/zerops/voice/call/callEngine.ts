/**
 * What a call needs of whatever hears and speaks for the Mate. The engine says what happens on the
 * line and asks the page's hands for everything it does; it never reaches the page, the message box
 * or the conversation itself.
 */
import type { VoiceCallTrace, VoiceLimit, VoiceRefusal } from "@t3tools/contracts";
import type { HqVoiceCallReport } from "@t3tools/shared/hqVoice";

import type { CallLevels } from "./callFigure";
import type { CallConversation } from "./callHands";

/** Why a call is over, or never began. */
export type CallEnding =
  | "pressed"
  | "said"
  /** Ended by its person before an order the Mate had taken up could leave. */
  | "not-left"
  | "microphone-blocked"
  | "microphone-missing"
  | "key-refused"
  | "key-not-allowed"
  /** Credit or a limit is spent, and OpenAI did not say which; beside it, the one it named. */
  | "no-credit"
  | "spent-credit"
  | "spent-key"
  | "spent-project"
  | "spent-organization"
  | "spent-assigned"
  | "openai-busy"
  | "openai-failed"
  | "unreachable"
  | "not-restored"
  | "key-removed"
  | "moved"
  | "quiet"
  | "locked"
  | "longest";

const ENDINGS: Record<VoiceRefusal, CallEnding> = {
  "no-key": "key-removed",
  "not-yours": "key-removed",
  "key-refused": "key-refused",
  "model-refused": "key-not-allowed",
  "no-credit": "no-credit",
  "too-busy": "openai-busy",
  "openai-failed": "openai-failed",
  moved: "moved",
  "key-removed": "key-removed",
  longest: "longest",
};

/** How a refusal ends a call, the same before it began and on it. */
export const endingOf = ({
  refusal,
  limit,
}: {
  readonly refusal: VoiceRefusal;
  readonly limit?: VoiceLimit | undefined;
}): CallEnding =>
  refusal === "no-credit" && limit !== undefined ? `spent-${limit}` : ENDINGS[refusal];

const PASSES: ReadonlySet<CallEnding> = new Set(["unreachable", "openai-busy", "openai-failed"]);

/** Whether a dropped call is called again after this refusal: it may pass by the next try. */
export const mayPass = (why: CallEnding): boolean => PASSES.has(why);

/** How a press of Share ended without a window: see `ShareRefusal` and, for `unseen`, liveCall.ts. */
export type SightMiss = "closed" | "refused" | "unable" | "unseen";
export type CallSight = "none" | "ready" | "asking" | "unanswered" | "opening" | "on" | SightMiss;

export type CallEvent =
  | { readonly kind: "connected" }
  /** The line dropped and is called again by itself; `connected` when it is back. */
  | { readonly kind: "dropped" }
  | { readonly kind: "ended"; readonly why: CallEnding }
  /** A voice can be heard now, yours or the Mate's: whoever draws it wakes. */
  | { readonly kind: "sound" }
  /** The browser keeps the Mate's voice back until a press. */
  | { readonly kind: "sound-held" }
  | { readonly kind: "you-speak" }
  | { readonly kind: "you-spoke" }
  /** The Mate thinks over what you said, or is through with it. */
  | { readonly kind: "thinks"; readonly on: boolean }
  /**
   * Whether the Mate can be shown a window: `ready` for a press, `asking` while the browser asks
   * for one, `unanswered` once it has asked for long and may still answer, `opening` until its first
   * frame has left and `on` from then on. `closed`: none was picked, `refused`: the computer keeps
   * its screen from the browser, `unable`: the browser shares none, `unseen`: no frame of it left.
   * Without the try none comes.
   */
  | { readonly kind: "sight"; readonly now: CallSight }
  /** One thing the Mate says: all its words so far. */
  | { readonly kind: "mate-says"; readonly id: string; readonly words: ReadonlyArray<string> }
  /** `cut`: you talked over it. */
  | { readonly kind: "mate-said"; readonly cut: boolean };

/** What became of a message; the words are for the head behind the voice. */
export type SendAnswer =
  | { readonly sent: true; readonly goes: string }
  /**
   * `he_said_since`: he went on speaking after the head was asked, and nothing left. `it_was`: the
   * message these words left in already.
   */
  | {
      readonly sent: false;
      readonly why: string;
      readonly he_said_since?: string;
      readonly it_was?: string;
    }
  | { readonly sent: "unknown" }
  /** It stands in the chat and goes by itself once it can. */
  | { readonly sent: "waits"; readonly note: string };

export type StopAnswer =
  | { readonly stopped: true; readonly was: string }
  | { readonly stopped: false; readonly why: string };

export type GivenAnswer =
  | { readonly answered: true }
  | { readonly answered: false; readonly why: string };

/** How the work stands now. */
export interface Here {
  readonly work: string;
  readonly last_remark: string | null;
  /** How long ago it was said. */
  readonly last_remark_said: string | null;
  readonly last_result: string | null;
  /** What it asks; a choice carries the number it is answered by. */
  readonly question: {
    readonly text: string;
    readonly choices: ReadonlyArray<string>;
    readonly work_goes_on_meanwhile?: true;
  } | null;
  readonly needs_press: string | null;
  /** How many messages wait for their turn. */
  readonly waiting: number;
  /** What stands around the call: their screen, the changes, the places. */
  readonly around?: string;
}

/** A version they may have meant instead. */
export interface ShownOther {
  readonly number: number;
  readonly title: string;
  readonly where: string;
}

/** What stands beside the conversation now, or why nothing opened. */
export type ShowAnswer =
  | {
      readonly shown: true;
      readonly now: string;
      readonly note?: string;
      readonly others?: ReadonlyArray<ShownOther>;
    }
  | { readonly shown: false; readonly why: string; readonly others?: ReadonlyArray<ShownOther> };

/** What the call may do in the conversation it belongs to. */
export interface CallHands {
  /**
   * Sends the words, out of the box where it stands empty, and answers when the Mate has them.
   * `heldBack` is asked as it begins and once more before the words leave: `null` where the message
   * may go, else what to answer instead, once the words are out of the box; `let-lie` where the
   * line is gone: nothing more leaves, and what stands in the box stays.
   */
  readonly send: (
    text: string,
    callId: string,
    heldBack: () => (() => Promise<SendAnswer>) | "let-lie" | null,
  ) => Promise<SendAnswer>;
  /** The work that runs now, by its card. */
  readonly running: () => string | null;
  /**
   * Stops the running work. `meant`: the one that ran as they said so; another one that began since
   * is not stopped.
   */
  readonly stop: (meant: string | null) => Promise<StopAnswer>;
  /**
   * By the number of a choice, or in words. `heard`: the question they had heard as they spoke; to
   * another one a number alone is no answer.
   */
  readonly answer: (
    choice: number | null,
    text: string | null,
    heard: string | null,
  ) => Promise<GivenAnswer>;
  readonly here: () => Here;
  /** Opens a page or a version beside the conversation, or closes what stands there. */
  readonly show: (what: string, which: string | null) => ShowAnswer;
  /** The voice was given this question to ask. */
  readonly told: (questionId: string) => void;
  /** Leaves remarks that no order took in the message box, to be sent or thrown away there. */
  readonly keep: (remarks: string) => void;
  /** The question the voice or the head was given last. */
  readonly asked: () => { readonly id: string; readonly text: string } | null;
}

/** What happened in the work: `say` is to be told, `know` only known. */
export interface CallNews {
  readonly kind: "say" | "know";
  readonly text: string;
  /** What in it is quoted: where the whole is too long for one text, this gives way. */
  readonly quote?: string;
  /** Of the quote its end matters: a question stands there, with what may be chosen. */
  readonly quoteEnd?: true;
  /** Something said along the way: fresh or never told, and nothing beside the end of the work. */
  readonly passing?: true;
  /** A work ended: what it said along the way is no more to be told. */
  readonly over?: true;
  /** What the work does now: it takes the place of the one before it. */
  readonly step?: true;
  /** All that stands around the call now: it takes the place of the one before, and never ages. */
  readonly picture?: true;
  /** With a picture: what is true of each change now; waiting news of one that is so no more is let be. */
  readonly still?: ReadonlyArray<{ readonly of: string; readonly are: ReadonlyArray<string> }>;
  /** What became of a change made here: newer news of the same one takes its place. */
  readonly change?: { readonly of: string; readonly is: string };
  /** The question it tells. */
  readonly asks?: string;
  /** What the work waits on that it tells of. */
  readonly waits?: string;
  /** What the work waits on no more: news of it that was not said yet is not said. */
  readonly settled?: string;
}

export interface CallEngine {
  /** How loud each voice is now. */
  readonly levels: () => CallLevels;
  readonly mute: (muted: boolean) => void;
  /** Called in a press: the browser lets the sound out. */
  readonly letSpeak: () => void;
  readonly tell: (news: CallNews) => void;
  /** Called in a press: the browser asks which window, or the shared one is let go. */
  readonly share: (on: boolean) => void;
  /** What is under way finishes in silence; resolves to whether an order of theirs was lost. */
  readonly end: (why: CallEnding) => Promise<boolean>;
}

/**
 * Begins a call, in the press itself; everything that happens on it comes through `on`. A call in
 * Czech is told what happens in Czech, every other in English.
 */
export type ConnectCall = (
  on: (event: CallEvent) => void,
  hands: CallHands,
  czech: boolean,
  /** The conversation it is begun in; `null` while the page has not read it. */
  conversation: () => CallConversation | null,
) => CallEngine;

/** A call in numbers, as its line counted it. */
export type CallCounts = Omit<VoiceCallTrace, "why">;

/** What a call costs, so far. */
export type CallFigures = Omit<HqVoiceCallReport, "trace">;
