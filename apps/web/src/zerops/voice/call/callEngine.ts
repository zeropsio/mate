/**
 * What a call needs of whatever hears and speaks for the Mate. The engine says what happens on the
 * line and asks the page's hands for everything it does; it never reaches the page, the message box
 * or the conversation itself.
 */
import type { CallLevels } from "./callFigure";

/** Why a call is over, or never began. */
export type CallEnding =
  | "pressed"
  | "said"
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
  | { readonly sent: false; readonly why: string }
  | { readonly sent: "unknown" };

export type StopAnswer =
  | { readonly stopped: true; readonly was: string }
  | { readonly stopped: false; readonly why: string };

export type GivenAnswer =
  | { readonly answered: true }
  | { readonly answered: false; readonly why: string };

/** How the work stands now. */
export interface Here {
  readonly work: string;
  readonly doing: string | null;
  readonly last_remark: string | null;
  readonly last_result: string | null;
  readonly question: { readonly text: string; readonly choices: ReadonlyArray<string> } | null;
  readonly needs_press: string | null;
  /** How many messages wait for their turn. */
  readonly waiting: number;
  readonly in_box: string | null;
}

/** What the call may do in the conversation it belongs to. */
export interface CallHands {
  /** Writes the words into the box, sends them, and answers when the Mate has them. */
  readonly send: (text: string, callId: string) => Promise<SendAnswer>;
  readonly stop: (what: "last" | "work") => Promise<StopAnswer>;
  readonly answer: (text: string) => Promise<GivenAnswer>;
  readonly here: () => Here;
}

/** What happened in the work: `say` is to be told, `know` only known. */
export interface CallNews {
  readonly kind: "say" | "know";
  readonly text: string;
  /** Something said along the way: fresh or never told, and nothing beside the end of the work. */
  readonly passing?: true;
}

export interface CallEngine {
  /** How loud each voice is now. */
  readonly levels: () => CallLevels;
  readonly mute: (muted: boolean) => void;
  /** Called in a press: the browser lets the sound out. */
  readonly letSpeak: () => void;
  readonly tell: (news: CallNews) => void;
  readonly end: () => void;
}

/** Begins a call, in the press itself; everything that happens on it comes through `on`. */
export type ConnectCall = (on: (event: CallEvent) => void, hands: CallHands) => CallEngine;
