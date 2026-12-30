/**
 * A call as its surfaces read it: what happened on it (`callAfter`), what the Mate's face does
 * (`callPose`) and what stands beside it (`voiceCallLine`).
 */
import type { VoiceLimit } from "@t3tools/contracts";

import { voiceSpentWords, type VoiceWords } from "../voice.logic";
import type { CallEnding, CallEvent, CallSight, SightMiss } from "./callEngine";
import type { CallPose } from "./callFigure";

/** The message agreed on the call. */
export interface CallMessage {
  /**
   * `written` in the box; `going`: it leaves; `sent`: the Mate has it; `waits`: it could not go, and
   * `why`.
   */
  readonly phase: "written" | "going" | "sent" | "waits";
  readonly text: string;
  readonly why?: string;
}

/** The Mate's work on this conversation. */
export type CallWork = "none" | "works" | "asks";

export interface CallSaid {
  readonly id: string;
  readonly words: ReadonlyArray<string>;
  readonly cut: boolean;
  /** Said a moment ago: it stands grey, in whole sentences. */
  readonly quiet: boolean;
  /** You spoke after it: it goes once it is quiet. */
  readonly passed: boolean;
}

export interface Call {
  readonly link: "connecting" | "live" | "dropped" | "ended";
  readonly ending: CallEnding | null;
  /** It connects longer than a moment. */
  readonly slow: boolean;
  readonly greeted: boolean;
  readonly muted: boolean;
  /** You talk while you are muted. */
  readonly mutedTalk: boolean;
  readonly soundHeld: boolean;
  readonly sight: CallSight;
  readonly turn: "you" | "mate" | null;
  /** The Mate thinks over what was said. */
  readonly thinking: boolean;
  readonly said: CallSaid | null;
  readonly message: CallMessage | null;
  readonly work: CallWork;
  /** Nobody has spoken for a while. */
  readonly resting: boolean;
  /** The face plays one moment through. */
  readonly moment: "cut" | "done" | null;
}

export const NEW_CALL: Call = {
  link: "connecting",
  ending: null,
  slow: false,
  greeted: false,
  muted: false,
  mutedTalk: false,
  soundHeld: false,
  sight: "none",
  turn: null,
  thinking: false,
  said: null,
  message: null,
  work: "none",
  resting: false,
  moment: null,
};

/** What passes by itself on a call; `callSession.ts` keeps the time. */
export type CallLapse =
  | { readonly kind: "slow" }
  | { readonly kind: "said-quiet"; readonly id: string }
  | { readonly kind: "rests" }
  | { readonly kind: "moment-over" };

/** What the person, their box or the conversation did. */
export type CallAct =
  | { readonly kind: "mute"; readonly muted: boolean }
  | { readonly kind: "message"; readonly message: CallMessage | null }
  | { readonly kind: "sound-out" }
  | { readonly kind: "work"; readonly work: CallWork };

/** Why a press of Share showed nothing, and what helps. */
const MISSED: Record<SightMiss, (mateName: string) => string> = {
  closed: () => "No window was shared. Press Share to pick one.",
  refused: () => "Allow screen recording in your computer’s settings.",
  unable: () => "This browser can’t share a window. Try Chrome.",
  unseen: (mateName) => `${mateName} can’t see the window. Press Share again.`,
};
const missedOf = (sight: CallSight): SightMiss | null =>
  sight in MISSED ? (sight as SightMiss) : null;

const speaks = (call: Call): Call => ({ ...call, greeted: true, slow: false, resting: false });

const quietSaid = (said: CallSaid | null): CallSaid | null =>
  said === null || said.passed ? null : { ...said, quiet: true };

function afterEvent(call: Call, event: CallEvent): Call {
  switch (event.kind) {
    case "connected":
      return { ...call, link: "live", slow: false };
    case "dropped":
      return {
        ...call,
        link: "dropped",
        said: quietSaid(call.said),
        sight: call.sight === "on" ? "opening" : call.sight,
        turn: null,
        thinking: false,
        moment: null,
      };
    case "ended":
      return { ...NEW_CALL, link: "ended", ending: event.why };
    case "sound-held":
      return { ...call, soundHeld: true };
    case "you-speak":
      if (call.muted) return { ...call, mutedTalk: true };
      return {
        ...speaks(call),
        // Read by now, why no window was shared gives the lane back to the Mate's words.
        sight: missedOf(call.sight) === null ? call.sight : "ready",
        turn: "you",
        said: call.said === null || call.said.quiet ? null : { ...call.said, passed: true },
      };
    case "you-spoke":
      return call.turn === "you" ? { ...call, turn: null } : call;
    case "thinks":
      return { ...call, thinking: event.on };
    case "mate-says":
      return {
        ...speaks(call),
        turn: "mate",
        said: { id: event.id, words: event.words, cut: false, quiet: false, passed: false },
      };
    case "mate-said":
      return {
        ...call,
        turn: call.turn === "mate" ? null : call.turn,
        said: call.said === null ? null : { ...call.said, cut: event.cut },
        moment: event.cut ? "cut" : call.moment,
      };
    case "sight":
      return { ...call, sight: event.now };
    case "sound":
      return call;
  }
}

/** A call once `change` has happened on it. One that ended stays ended. */
export function callAfter(call: Call, change: CallEvent | CallLapse | CallAct): Call {
  if (call.link === "ended") return call;
  switch (change.kind) {
    case "slow":
      return { ...call, slow: true };
    case "said-quiet":
      if (call.said?.id !== change.id) return call;
      return { ...call, said: quietSaid(call.said) };
    case "rests":
      return { ...call, resting: true };
    case "moment-over":
      return { ...call, moment: null };
    case "mute":
      return {
        ...call,
        muted: change.muted,
        mutedTalk: false,
        turn: call.turn === "you" ? null : call.turn,
      };
    case "message":
      return { ...call, message: change.message, resting: false };
    case "sound-out":
      return { ...call, soundHeld: false };
    case "work":
      return {
        ...call,
        work: change.work,
        moment: call.work === "works" && change.work === "none" ? "done" : call.moment,
        resting: false,
      };
    default:
      return afterEvent(call, change);
  }
}

/** What the Mate's face does now. */
export function callPose(call: Call): CallPose {
  if (call.link === "ended") return "gone";
  if (call.link === "connecting") return "trying";
  if (call.link === "dropped") return "lost";
  if (call.moment !== null) return call.moment;
  if (call.turn === "mate") return "speaking";
  if (call.turn === "you") return "hearing";
  if (call.message?.phase === "written" || call.message?.phase === "going") return "sending";
  if (call.thinking) return "thinking";
  if (call.work === "asks") return "asking";
  if (call.work === "works") return "working";
  return call.resting ? "resting" : "listening";
}

/** The one press that helps, beside a line. */
export type CallPress = "again" | "call-again" | "settings" | "let-speak";

export const CALL_PRESS_WORDS: Record<CallPress, string> = {
  again: "Try again",
  "call-again": "Call again",
  settings: "Voice settings",
  "let-speak": "Let it speak",
};

export interface CallSentence {
  readonly words: VoiceWords;
  readonly press: CallPress | null;
  /** Something did not work, and is said as every failure is. */
  readonly failed: boolean;
  /** Chrome darkens the page while it asks for a window: these words are read through that. */
  readonly veiled?: boolean;
}

export type CallLine =
  | { readonly kind: "words"; readonly said: CallSaid; readonly status: string }
  | ({ readonly kind: "line" } & CallSentence);

const KEY_ENDINGS: ReadonlySet<CallEnding> = new Set([
  "key-refused",
  "key-not-allowed",
  "no-credit",
  "spent-credit",
  "spent-key",
  "spent-project",
  "spent-organization",
  "spent-assigned",
]);

/**
 * Whose line stands over the box: the call's own, or the standing one of voice. A call that ended on
 * its key says so by itself until HQ says it too: then the standing line does, with its way out.
 */
export const lineAtBox = (
  call: Pick<Call, "link" | "ending"> | null,
  troubled: boolean,
): "call" | "standing" => {
  if (call === null) return "standing";
  const onItsKey = call.link === "ended" && call.ending !== null && KEY_ENDINGS.has(call.ending);
  return onItsKey && troubled ? "standing" : "call";
};

/** Why a call is over; `null` where the person ended it, and nothing is left to say. */
export function endingLine(
  ending: CallEnding,
  { mateName, app = false }: { readonly mateName: string; readonly app?: boolean },
): CallSentence | null {
  const over = (text: string, press: CallPress | null = "call-again") => ({
    words: { text },
    press,
    failed: false,
  });
  const failed = (text: string, press: CallPress) => ({ words: { text }, press, failed: true });
  const spent = (limit?: VoiceLimit) => ({
    words: voiceSpentWords(limit),
    press: "call-again" as const,
    failed: true,
  });
  switch (ending) {
    case "pressed":
    case "said":
      return null;
    case "not-left":
      return failed("Your last request didn’t leave.", "call-again");
    case "microphone-blocked":
      return failed(
        app
          ? "Allow the microphone for Mate in Settings."
          : "Allow the microphone for this page in your browser.",
        "again",
      );
    case "microphone-missing":
      return failed("No microphone was found.", "again");
    case "key-refused":
      return failed("OpenAI refused the key.", "settings");
    case "key-not-allowed":
      return failed("The key may not use OpenAI’s voice model.", "settings");
    case "no-credit":
      return spent();
    case "spent-credit":
      return spent("credit");
    case "spent-key":
      return spent("key");
    case "spent-project":
      return spent("project");
    case "spent-organization":
      return spent("organization");
    case "spent-assigned":
      return spent("assigned");
    case "openai-busy":
      return failed("OpenAI is too busy right now.", "call-again");
    case "openai-failed":
      return failed("OpenAI couldn’t go on with this call.", "call-again");
    case "unreachable":
      return failed(`${mateName} can’t be reached right now.`, "call-again");
    case "not-restored":
      return failed(`The connection didn’t come back. ${mateName}’s work goes on.`, "call-again");
    case "key-removed":
      return over("The key was removed, so the call ended.", "settings");
    case "moved":
      return over("This call moved to another window or device.", null);
    case "quiet":
      return over("Nobody spoke for a while, so the call ended.");
    case "locked":
      return over("The call ended when your phone locked.");
    case "longest":
      return over("OpenAI ends a call after two hours.");
  }
}

/** What stands beside the face: what needs you first, then the Mate's own words. */
export function voiceCallLine(
  call: Call,
  who: { readonly mateName: string; readonly app?: boolean },
): CallLine | null {
  const { mateName } = who;
  const line = (text: string, press: CallPress | null = null): CallLine => ({
    kind: "line",
    words: { text },
    press,
    failed: false,
  });
  const veiled = (text: string): CallLine => ({
    kind: "line",
    words: { text },
    press: null,
    failed: false,
    veiled: true,
  });
  if (call.link === "ended") {
    const ending = call.ending === null ? null : endingLine(call.ending, who);
    return ending === null ? null : { kind: "line", ...ending };
  }
  if (call.link === "dropped") return line("The line dropped. Calling back…");
  if (call.link === "connecting") return call.slow ? line(`Calling ${mateName}…`) : null;
  if (call.soundHeld) return line("No sound yet.", "let-speak");
  const unanswered = "No window yet. Picked one? Quit and reopen the browser.";
  if (call.mutedTalk) {
    const muted = "You’re muted.";
    return call.sight === "unanswered" ? veiled(`${muted} ${unanswered}`) : line(muted);
  }
  if (call.turn !== "mate" && call.message?.phase === "waits" && call.message.why !== undefined)
    return line(call.message.why);
  if (call.sight === "asking") return veiled(`${mateName} is waiting for the window you pick.`);
  const shareWarning = call.sight === "unanswered" ? unanswered : "";
  if (shareWarning && (call.said === null || call.said.quiet)) return veiled(shareWarning);
  const missed = missedOf(call.sight);
  if (call.turn !== "mate" && missed !== null) return line(MISSED[missed](mateName));
  if (call.said !== null) return { kind: "words", said: call.said, status: shareWarning };
  return call.greeted ? null : line(`${mateName} is listening. Say what you want done.`);
}

/** As many of the last whole sentences as two lines hold. */
export function wholeSentences(words: ReadonlyArray<string>, room: number): ReadonlyArray<string> {
  let from = 0;
  for (let index = words.length - 1; index >= 0; index -= 1) {
    if (words.slice(index).join(" ").length > room) break;
    if (index === 0 || /[.?!…]$/.test(words[index - 1]!)) from = index;
  }
  return words.slice(from);
}
