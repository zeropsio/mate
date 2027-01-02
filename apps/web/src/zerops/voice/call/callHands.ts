/**
 * What the call does in its conversation, each through what the page itself does it with: the
 * message box, the conversation's one Stop, the question's own answer. Every answer says what really
 * happened; the head tells it on. What the person has in the box is never touched.
 */
import type { ComposerSendOutcome } from "~/hooks/useComposerSendRequests";

import { INLINE_FILE_PLACEHOLDER, INLINE_PICTURE_PLACEHOLDER } from "~/lib/composerPictures";

import { BROWSER_CLOCK, type CallClock, pauseOn } from "./callClock";
import type { CallHands, CallNews, Here, SendAnswer, StopAnswer } from "./callEngine";
import type { CallMessage } from "./call.logic";
import type { CallPanel } from "./callStand";
import {
  clock as hourOf,
  hereOf,
  lastRun,
  numbered,
  type WorkMessage,
  type WorkNow,
  type WorkWait,
} from "./callWork";

/** The words stand in the box this long before they go: they are seen to come from there. */
const STANDS_MS = 700;
/** Nobody said by then what became of it. */
const UNKNOWN_AFTER_MS = 8000;
/** The conversation takes a moment to show what a message went into. */
const SHOWS_WITHIN_MS = 2000;
const LOOKS_MS = 80;
/** A Stop is asked first and happens after: its end is waited for this long. */
const STOPS_WITHIN_MS = 3000;

/** The conversation's message box, as the call may use it. */
export interface CallBox {
  /** What it holds now. */
  readonly read: () => string;
  readonly write: (text: string) => void;
  /** Puts words after whatever it holds and stores it at once; sends nothing. */
  readonly keep: (text: string) => void;
  /** It holds something else than a message to the Mate now, a task for the Board: hands off. */
  readonly taken: () => boolean;
  /** Nothing but words stands in it: no picture, no file, nothing quoted. */
  readonly bare: () => boolean;
  /** Sends what it holds, marked as the call's; `null`: it would not. */
  readonly send: (text: string, messageId: string) => Promise<ComposerSendOutcome> | null;
  /**
   * Sends past what the person has in it, as a message of its conversation that goes once it can and
   * stands in the chat until then; `id`: the one it goes under.
   */
  readonly sendPast: (
    text: string,
    messageId: string,
  ) => { readonly id: string; readonly outcome: Promise<ComposerSendOutcome> };
  /** A message of the call with these words stands in the chat, refused. */
  readonly holds: (text: string) => boolean;
  /** This message still waits in the chat. */
  readonly waits: (messageId: string) => boolean;
  /** One ahead of it was refused: it goes only once its person sends or cancels that one. */
  readonly stuck: (messageId: string) => boolean;
  /** Its own Stop, whole: what waited comes back into it; false: nothing was stopped. */
  readonly stop: () => Promise<boolean>;
  /** The question's own answer; false: it was not taken. */
  readonly answer: (
    question: Extract<WorkWait, { kind: "question" }>,
    value: string,
  ) => Promise<boolean>;
}

/** The conversation the call belongs to, as the page has it. */
export interface CallConversation {
  readonly now: () => WorkNow;
  /** Since when the page has had no word of it; `null`: it is as the Mate has it. */
  readonly unseenSince: () => number | null;
}

const LINE_GONE: SendAnswer = { sent: false, why: "the line is gone" };
const UNKNOWN: SendAnswer = { sent: "unknown" };
const WAITS: SendAnswer = {
  sent: "waits",
  note: "it stands in the chat and goes by itself once it can; do not send it again",
};
const WAITS_STUCK: SendAnswer = {
  sent: "waits",
  note: "it stands in the chat behind a message that was refused, and goes only once they send or cancel that one there; tell them, and do not send it again",
};
/** Where the words are that did not go. */
const IN_BOX = "The words stay in the box.";
const IN_CHAT = "It stands in the chat as a message; they can send it again there.";

const SETTLED = {
  cs: {
    left: "To zadání nakonec odešlo.",
    not: (why: string) => `To zadání nakonec neodešlo. ${why} Řekni mu to jednou větou.`,
  },
  en: {
    left: "That request did leave after all.",
    not: (why: string) => `That request did not leave after all. ${why} Tell them in one sentence.`,
  },
};

/** An order on its way. */
interface Going {
  readonly id: string;
  readonly text: string;
  /** The work as it left. */
  readonly before: WorkNow;
}

const PLACES = new RegExp(`[${INLINE_FILE_PLACEHOLDER}${INLINE_PICTURE_PLACEHOLDER}\\s]`, "gu");
/** Only what a voice never says goes: a sentence's own stops, and quotes around the whole. */
const spoken = (text: string) =>
  text
    .normalize("NFC")
    .replace(PLACES, " ")
    .trim()
    .replace(/^["'„“‚‘](.*)["'“”‘’]([.!?,…]*)$/su, "$1$2")
    .replace(/[.!?,…]+(?=\s|$)/gu, "")
    .replace(/\s+/gu, " ")
    .trim()
    .toLowerCase();

/** Two texts that say the same to the letter and the number, whatever pictures stand among them. */
export const sameWords = (one: string, other: string) => spoken(one) === spoken(other);

const wentWords = (message: WorkMessage | undefined, before: WorkNow, now: number): string => {
  if (message?.heldBy != null)
    return before.paused?.until != null
      ? `when the limit ends at ${hourOf(before.paused.until, now)}`
      : "after the running work";
  if (message?.card == null) return "it left; what it goes into is not shown yet";
  const run = lastRun(before);
  return run?.on === true && message.card === run.card ? "into the running work" : "starts now";
};

export function callHands({
  box,
  conversation,
  panel,
  shows,
  tell,
  czech,
  around,
  clock = BROWSER_CLOCK,
}: {
  readonly box: CallBox;
  /** `null` while the page has not read it. */
  readonly conversation: () => CallConversation | null;
  readonly panel: Pick<CallPanel, "show">;
  /** The call's message, as the call shows it. */
  readonly shows: (message: CallMessage | null) => void;
  /** Tells what came out only after a hand had answered. */
  readonly tell: (news: CallNews) => void;
  readonly czech: boolean;
  /** What stands around the call, as the head is asked with it. */
  readonly around?: () => string | null;
  readonly clock?: CallClock;
}): CallHands {
  const pause = pauseOn(clock);
  /** The words the call wrote into the empty box, until they leave it. */
  let written: string | null = null;
  /** The question the voice or the head was given last. */
  let asked: string | null = null;
  /** Orders nobody said yet what became of, by their words. */
  const unsettled = new Map<string, string>();

  const ready = async (): Promise<CallConversation | null> => {
    const until = clock.now() + SHOWS_WITHIN_MS;
    while (conversation() === null && clock.now() < until) await pause(LOOKS_MS);
    return conversation();
  };
  const until = async (ms: number, holds: () => boolean): Promise<boolean> => {
    const end = clock.now() + ms;
    while (!holds() && clock.now() < end) await pause(LOOKS_MS);
    return holds();
  };
  /** The box holds these words and nothing else. */
  const stands = (text: string) => box.bare() && box.read().trim() === text;

  const went = async ({ id, text, before }: Going, page: CallConversation) => {
    if (written === text) written = null;
    shows({ phase: "sent", text });
    const shown = () => page.now().messages.find((message) => message.id === id);
    // A message is held or in a card once the engine placed it.
    await until(SHOWS_WITHIN_MS, () => shown()?.heldBy != null || shown()?.card != null);
    return { sent: true, goes: wentWords(shown(), before, clock.now()) } as const;
  };

  /** It did not go: why, and where its words are. */
  const stayed = (
    { text }: Going,
    { why }: Extract<ComposerSendOutcome, { kind: "waits" }>,
  ): string => {
    const inBox = box.read().includes(text);
    // Out of the box, the chat shows it with its reason.
    shows(inBox ? { phase: "waits", text, why } : null);
    return `${why} ${inBox ? IN_BOX : box.holds(text) ? IN_CHAT : "It stands nowhere: ask them to say it once more."}`;
  };

  /** How an order stands that nobody said yet what became of. */
  const standing = (id: string): SendAnswer =>
    !box.waits(id) ? UNKNOWN : box.stuck(id) ? WAITS_STUCK : WAITS;

  /** What became of it, or how it stands by now and the word of it told once it comes. */
  const becomes = async (
    going: Promise<ComposerSendOutcome>,
    message: Going,
    page: CallConversation,
  ): Promise<SendAnswer> => {
    const outcome = await Promise.race([going, pause(UNKNOWN_AFTER_MS).then(() => null)]);
    if (outcome === null) {
      unsettled.set(message.text, message.id);
      void going.then((late) => {
        unsettled.delete(message.text);
        const words = SETTLED[czech ? "cs" : "en"];
        // They took it over on the screen, and know of it.
        if (late.kind === "taken-over") return;
        if (late.kind === "waits")
          return tell({ kind: "say", text: words.not(stayed(message, late)) });
        if (written === message.text) written = null;
        shows({ phase: "sent", text: message.text });
        tell({ kind: "know", text: words.left });
      });
      if (box.waits(message.id)) shows(null);
      return standing(message.id);
    }
    if (outcome.kind === "sent") return went(message, page);
    if (outcome.kind === "waits") return { sent: false, why: stayed(message, outcome) };
    written = null;
    return { sent: false, why: "they took it over on the screen, it is theirs" };
  };

  const send: CallHands["send"] = async (words, callId, heldBack) => {
    const text = words.trim();
    if (text === "") return { sent: false, why: "there are no words in it" };
    if (text.startsWith("/")) return { sent: false, why: "a command is typed, never spoken" };
    const page = await ready();
    if (page === null) return { sent: false, why: "the conversation is not read yet, try again" };
    const before = page.now();
    const { waits } = before;
    if (waits?.kind === "question" && !waits.optional) {
      asked = waits.id;
      return {
        sent: false,
        why: `a question waits first, answer it with answer: ${numbered(waits)}`,
      };
    }
    if (waits?.kind === "questions" && !waits.optional)
      return { sent: false, why: "several questions wait first, on the screen" };
    // It may have left: said again it would be there twice.
    const open = [...unsettled].find(([words]) => sameWords(words, text));
    if (open !== undefined) return standing(open[1]);
    const instead = heldBack();
    if (instead === "let-lie") return LINE_GONE;
    if (instead !== null) return instead();
    const going: Going = { id: `call-${callId}`, text, before };

    const past = () => {
      shows({ phase: "going", text });
      const { id, outcome } = box.sendPast(text, going.id);
      return becomes(outcome, { ...going, id }, page);
    };
    // The call's own words that could not go, asked for again: they go, never a copy beside them.
    const again = written !== null && stands(written) && sameWords(written, text) ? written : null;
    // While a question is open the box takes its answer: an order never goes through it.
    const answers = waits !== null && waits.kind !== "press";
    if (answers || box.taken() || box.holds(text) || (again === null && !stands(""))) return past();

    const mine = again ?? text;
    if (again === null) {
      written = mine;
      // Said first: the box tells of every change, this one included.
      shows({ phase: "written", text: mine });
      box.write(mine);
    }
    await pause(STANDS_MS);
    if (!stands(mine)) {
      written = null;
      return { sent: false, why: "they changed it in the box, it is theirs to send" };
    }
    const outOfBox = () => {
      written = null;
      box.write("");
    };
    const meanwhile = heldBack();
    if (meanwhile === "let-lie") return LINE_GONE;
    if (meanwhile !== null) {
      // What stood there before it was asked for again stays there.
      if (again === null) {
        outOfBox();
        shows(null);
      }
      return meanwhile();
    }
    if (box.taken()) {
      outOfBox();
      return past();
    }
    const left = box.send(mine, going.id);
    if (left === null)
      return { sent: false, why: "the box does not send now; the words stay in it" };
    shows({ phase: "going", text: mine });
    return becomes(left, { ...going, text: mine }, page);
  };

  /** A Stop taken: what really happened by the time it is told. */
  const stopped = async (over: () => boolean): Promise<StopAnswer> => ({
    stopped: true,
    was: (await until(STOPS_WITHIN_MS, over))
      ? "stopped; what was already changed stays"
      : "stopping, it takes a moment",
  });
  const NOT_STOPPED: StopAnswer = {
    stopped: false,
    why: "it could not be stopped; Stop is in the message box",
  };

  const running = () => {
    const work = conversation()?.now();
    const run = work === undefined ? null : lastRun(work);
    return run?.on === true ? run.card : null;
  };

  const stop: CallHands["stop"] = async (meant) => {
    const page = await ready();
    if (page === null)
      return { stopped: false, why: "the conversation is not read yet, try again" };
    /** Its latest run tells: one a restart cut goes on as the next. */
    const goesOn = (of: string) => page.now().runs.findLast(({ card }) => card === of)?.on === true;
    const card = meant !== null && goesOn(meant) ? meant : running();
    if (card === null) return { stopped: false, why: "nothing runs" };
    if (meant !== null && card !== meant)
      return {
        stopped: false,
        why: "the work they meant has ended and another one runs now; ask them whether to stop that one",
      };
    return (await box.stop()) ? stopped(() => !goesOn(card)) : NOT_STOPPED;
  };

  const answer: CallHands["answer"] = async (choice, text, heard) => {
    const page = await ready();
    const waits = page?.now().waits ?? null;
    if (page === null || waits === null) return { answered: false, why: "nothing is asked" };
    if (waits.kind === "questions")
      return { answered: false, why: "several questions, on the screen" };
    if (waits.kind === "press") return { answered: false, why: "this needs a press" };
    const words = text?.trim() ?? "";
    // The head has not seen it, or gives a number from a question they heard before it.
    if (heard !== waits.id && (asked !== waits.id || words === "")) {
      asked = waits.id;
      return {
        answered: false,
        why: `this question waits now, and they have not heard it from you: ${numbered(waits)}. Only when their words answer it, give those words as text; else ask them`,
      };
    }
    const said = waits.choices.filter(({ label }) => sameWords(label, words));
    const chosen = choice === null ? said[0] : waits.choices[choice - 1];
    // Two that read alike, or a number beside words of another one: only they know which.
    const unsure =
      choice === null
        ? said.length > 1
        : chosen !== undefined && words !== "" && !said.includes(chosen);
    if (unsure)
      return {
        answered: false,
        why: `ask them which one they mean, then give its number alone: ${numbered(waits)}`,
      };
    if (chosen === undefined && (choice !== null || !waits.allowText || words === ""))
      return {
        answered: false,
        why:
          waits.choices.length === 0 ? "no words in it" : `only one of these: ${numbered(waits)}`,
      };
    return (await box.answer(waits, chosen?.value ?? words))
      ? { answered: true }
      : { answered: false, why: "it was not taken; the question stands on the screen" };
  };

  const here = (): Here => {
    const page = conversation();
    const work = page?.now();
    if (work?.waits?.kind === "question") asked = work.waits.id;
    const told = around?.() ?? null;
    const stands = told === null ? {} : { around: told };
    return page === null || work === undefined
      ? {
          ...stands,
          work: "not read yet",
          last_remark: null,
          last_remark_said: null,
          last_result: null,
          question: null,
          needs_press: null,
          waiting: 0,
        }
      : { ...hereOf(work, clock.now(), page.unseenSince()), ...stands };
  };

  return {
    send,
    stop,
    answer,
    here,
    show: panel.show,
    running,
    told: (questionId) => {
      asked = questionId;
    },
    keep: box.keep,
    asked: () => {
      if (asked === null) return null;
      const waits = conversation()?.now().waits;
      return waits?.kind === "question" && waits.id === asked ? waits : null;
    },
  };
}
