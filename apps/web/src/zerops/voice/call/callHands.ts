/**
 * What the call does in its conversation, each through what the page itself does it with: the
 * message box, the engine's take-back, the conversation's one Stop, the question's own answer. Every
 * answer says what really happened; the head tells it on.
 */
import type { ComposerSendOutcome } from "~/hooks/useComposerSendRequests";

import { BROWSER_CLOCK, type CallClock, pauseOn } from "./callClock";
import type { Here, CallHands, SendAnswer, StopAnswer } from "./callEngine";
import type { CallMessage } from "./call.logic";
import { clock, hereOf, type WorkMessage, type WorkNow, type WorkWait } from "./callWork";

/** The words stand in the box this long before they go: they are seen to come from there. */
const STANDS_MS = 700;
/** Nobody said by then what became of it. */
const UNKNOWN_AFTER_MS = 8000;
/** The conversation takes a moment to show what a message went into. */
const SHOWS_WITHIN_MS = 2000;
const LOOKS_MS = 80;

/** The conversation's message box, as the call may use it. */
export interface CallBox {
  /** What it holds now. */
  readonly read: () => string;
  readonly write: (text: string) => void;
  /** Sends what it holds, marked as the call's; `null`: it would not. */
  readonly send: (text: string, messageId: string) => Promise<ComposerSendOutcome> | null;
}

/** The conversation the call belongs to, as the page has it. */
export interface CallConversation {
  readonly now: () => WorkNow;
  /** Sends past the box, where the person has words of their own in it; false: it did not go. */
  readonly post: (text: string, messageId: string) => Promise<boolean>;
  readonly withdraw: (runId: string) => Promise<boolean>;
  /** The work and everything it started; false: it was not stopped. */
  readonly stop: () => Promise<boolean>;
  readonly answer: (
    question: Extract<WorkWait, { kind: "question" }>,
    value: string,
  ) => Promise<boolean>;
}

const UNKNOWN: SendAnswer = { sent: "unknown" };

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}|[.!?,"']/gu, "")
    .trim()
    .toLowerCase();

const wentWords = (message: WorkMessage | undefined, before: WorkNow, now: number): string => {
  if (message?.heldBy != null)
    return before.paused?.until != null
      ? `when the limit ends at ${clock(before.paused.until, now)}`
      : "after the running work";
  if (before.run?.on !== true) return "starts now";
  return message === undefined || message.card === before.run.card
    ? "into the running work"
    : "starts now";
};

export function callHands({
  box,
  conversation,
  shows,
  clock = BROWSER_CLOCK,
}: {
  readonly box: CallBox;
  /** `null` while the page has not read it. */
  readonly conversation: () => CallConversation | null;
  /** The call's message, as the call shows it. */
  readonly shows: (message: CallMessage) => void;
  readonly clock?: CallClock;
}): CallHands {
  const pause = pauseOn(clock);
  /** What the call wrote into the box last, while it may still stand there. */
  let written: string | null = null;
  /** The message that left last. */
  let last: string | null = null;

  const ready = async (): Promise<CallConversation | null> => {
    const until = clock.now() + SHOWS_WITHIN_MS;
    while (conversation() === null && clock.now() < until) await pause(LOOKS_MS);
    return conversation();
  };
  const ownInBox = () => written !== null && box.read().trim() === written.trim();

  const went = async (messageId: string, text: string, page: CallConversation, before: WorkNow) => {
    written = null;
    last = messageId;
    shows({ phase: "sent", text });
    const until = clock.now() + SHOWS_WITHIN_MS;
    const shown = () => page.now().messages.find(({ id }) => id === messageId);
    // A message is held or in a card once the engine placed it.
    while (clock.now() < until && !(shown()?.heldBy != null || shown()?.card != null))
      await pause(LOOKS_MS);
    return { sent: true, goes: wentWords(shown(), before, clock.now()) } as const;
  };

  const send = async (words: string, callId: string): Promise<SendAnswer> => {
    const text = words.trim();
    if (text === "") return { sent: false, why: "there are no words in it" };
    if (text.startsWith("/")) return { sent: false, why: "a command is typed, never spoken" };
    const page = await ready();
    if (page === null) return { sent: false, why: "the conversation is not read yet, try again" };
    const before = page.now();
    if (before.waits?.kind === "question")
      return {
        sent: false,
        why: `a question waits first, answer it with answer: ${before.waits.text}`,
      };
    if (before.waits?.kind === "questions")
      return { sent: false, why: "several questions wait first, on the screen" };
    const messageId = `call-${callId}`;

    const theirs = box.read().trim() !== "" && !ownInBox();
    if (theirs) {
      shows({ phase: "going", text });
      const gone = await Promise.race([
        page.post(text, messageId),
        pause(UNKNOWN_AFTER_MS).then(() => null),
      ]);
      if (gone === null) {
        last = messageId;
        return UNKNOWN;
      }
      return gone
        ? went(messageId, text, page, before)
        : { sent: false, why: "it could not be sent now" };
    }

    written = text;
    // Said first: the box tells of every change, this one included.
    shows({ phase: "written", text });
    box.write(text);
    await pause(STANDS_MS);
    if (!ownInBox()) {
      written = null;
      return { sent: false, why: "they changed it in the box, it is theirs to send" };
    }
    const going = box.send(text, messageId);
    if (going === null)
      return { sent: false, why: "the box does not send now; the words stay in it" };
    shows({ phase: "going", text });
    const outcome = await Promise.race([going, pause(UNKNOWN_AFTER_MS).then(() => null)]);
    if (outcome === null) {
      last = messageId;
      return UNKNOWN;
    }
    if (outcome.kind === "sent") return went(messageId, text, page, before);
    if (outcome.kind === "taken-over") {
      written = null;
      return { sent: false, why: "they changed it in the box, it is theirs to send" };
    }
    shows({ phase: "waits", text, why: outcome.why });
    return { sent: false, why: `${outcome.why} The words stay in the box.` };
  };

  const stopWork = async (page: CallConversation, was: string): Promise<StopAnswer> =>
    (await page.stop())
      ? { stopped: true, was }
      : { stopped: false, why: "it could not be stopped; Stop is in the message box" };

  const stop = async (what: "last" | "work"): Promise<StopAnswer> => {
    const page = await ready();
    if (page === null)
      return { stopped: false, why: "the conversation is not read yet, try again" };
    const now = page.now();
    if (what === "work")
      return now.run?.on === true
        ? stopWork(page, "stopped; what was already changed stays")
        : { stopped: false, why: "nothing runs" };
    if (ownInBox()) {
      written = null;
      box.write("");
      return { stopped: true, was: "nothing had left" };
    }
    if (last === null) return { stopped: false, why: "nothing has left on this call" };
    const message = now.messages.find(({ id }) => id === last);
    if (message === undefined) return { stopped: false, why: "it is not in the conversation" };
    if (message.heldBy !== null) {
      if (!(await page.withdraw(message.heldBy)))
        return { stopped: false, why: "the work has it already" };
      // The conversation gives the words of a message taken back to the box: these were the call's.
      await pause(LOOKS_MS);
      if (box.read().trim() === message.text.trim()) box.write("");
      last = null;
      return { stopped: true, was: "nothing had begun" };
    }
    if (now.run?.on === true && message.card === now.run.card)
      return now.openedBy === message.id
        ? stopWork(page, "stopped; what was already changed stays")
        : {
            stopped: false,
            why: "it is part of the running work: send a message that takes it back",
          };
    return { stopped: false, why: "it is already done" };
  };

  const answer: CallHands["answer"] = async (words) => {
    const page = await ready();
    const waits = page?.now().waits ?? null;
    if (page === null || waits === null) return { answered: false, why: "nothing is asked" };
    if (waits.kind === "questions")
      return { answered: false, why: "several questions, on the screen" };
    if (waits.kind === "press") return { answered: false, why: "this needs a press" };
    const chosen = waits.choices.find(({ label }) => plain(label) === plain(words));
    if (chosen === undefined && (!waits.allowText || words.trim() === ""))
      return {
        answered: false,
        why: `only one of these: ${waits.choices.map(({ label }) => label).join(" / ")}`,
      };
    return (await page.answer(waits, chosen?.value ?? words.trim()))
      ? { answered: true }
      : { answered: false, why: "it was not taken; the question stands on the screen" };
  };

  const here = (): Here => {
    const work = conversation()?.now();
    return work === undefined
      ? {
          work: "not read yet",
          doing: null,
          last_remark: null,
          last_result: null,
          question: null,
          needs_press: null,
          waiting: 0,
          in_box: null,
        }
      : hereOf(work, box.read(), clock.now());
  };

  return { send, stop, answer, here };
}
