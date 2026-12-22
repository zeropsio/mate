/**
 * What a call needs of whatever hears and speaks for the Mate. The engine says what happens on the
 * line and asks the page's hands for everything it does; it never reaches the page, the message box
 * or the conversation itself.
 */
import type { VoiceCallTrace } from "@t3tools/contracts";

import type { CallLevels } from "./callFigure";

/** Why a call is over, or never began. */
export type CallEnding =
  | "pressed"
  | "said"
  /** Ended by its person before an order the Mate had taken up could leave. */
  | "not-left"
  | "microphone-blocked"
  | "microphone-missing"
  | "no-language"
  | "key-refused"
  | "key-not-allowed"
  | "no-credit"
  | "openai-busy"
  | "openai-failed"
  | "unreachable"
  | "not-restored"
  | "key-removed"
  | "moved"
  | "quiet"
  | "locked"
  | "longest";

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
  | { readonly sent: "unknown" };

export type StopAnswer =
  | { readonly stopped: true; readonly was: string }
  | { readonly stopped: false; readonly why: string };

export type GivenAnswer =
  | { readonly answered: true }
  | { readonly answered: false; readonly why: string };

export type LeftAnswer =
  | { readonly in_box: true; readonly note: string }
  | { readonly in_box: false; readonly why: string };

/** How the work stands now. */
export interface Here {
  readonly work: string;
  readonly doing: string | null;
  readonly last_remark: string | null;
  readonly last_result: string | null;
  /** What it asks; a choice carries the number it is answered by. */
  readonly question: { readonly text: string; readonly choices: ReadonlyArray<string> } | null;
  readonly needs_press: string | null;
  /** How many messages wait for their turn. */
  readonly waiting: number;
}

/** What the call may do in the conversation it belongs to. */
export interface CallHands {
  /**
   * Writes the words into the box, sends them, and answers when the Mate has them. `heldBack` is
   * asked as it begins and once more before the words leave: `null` where the message may go, else
   * what to answer instead, once the words are out of the box.
   */
  readonly send: (
    text: string,
    callId: string,
    heldBack: () => (() => Promise<SendAnswer>) | null,
  ) => Promise<SendAnswer>;
  readonly stop: (what: "last" | "work") => Promise<StopAnswer>;
  /** By the number of a choice, or in words. */
  readonly answer: (choice: number | null, text: string | null) => Promise<GivenAnswer>;
  /** Writes into the box and leaves it there. */
  readonly leave: (text: string) => Promise<LeftAnswer>;
  readonly here: () => Here;
  /** The person was told this question: an answer that comes is to it. */
  readonly told: (questionId: string) => void;
}

/** What happened in the work: `say` is to be told, `know` only known. */
export interface CallNews {
  readonly kind: "say" | "know";
  readonly text: string;
  /** Something said along the way: fresh or never told, and nothing beside the end of the work. */
  readonly passing?: true;
  /** The question it tells. */
  readonly asks?: string;
}

export interface CallEngine {
  /** How loud each voice is now. */
  readonly levels: () => CallLevels;
  readonly mute: (muted: boolean) => void;
  /** Called in a press: the browser lets the sound out. */
  readonly letSpeak: () => void;
  readonly tell: (news: CallNews) => void;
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
) => CallEngine;

/** A call in numbers, as its line counted it. */
export type CallCounts = Omit<VoiceCallTrace, "why">;
