/**
 * What the call does in its conversation, each through what the page itself does it with: the
 * message box, the engine's take-back, the conversation's one Stop, the question's own answer. Every
 * answer says what really happened; the head tells it on.
 */
import type { ComposerSendOutcome } from "~/hooks/useComposerSendRequests";

import { INLINE_FILE_PLACEHOLDER, INLINE_PICTURE_PLACEHOLDER } from "~/lib/composerPictures";

import { BROWSER_CLOCK, type CallClock, pauseOn } from "./callClock";
import type { CallHands, CallNews, Here, SendAnswer, StopAnswer } from "./callEngine";
import type { CallMessage } from "./call.logic";
import {
  clock as hourOf,
  hereOf,
  lastRun,
  numbered,
  type WorkMessage,
  type WorkNow,
  type WorkRun,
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
  /** Sends what it holds, marked as the call's; `null`: it would not. */
  readonly send: (text: string, messageId: string) => Promise<ComposerSendOutcome> | null;
  /** Its own Stop, whole: what waited comes back into it; false: nothing was stopped. */
  readonly stop: () => Promise<boolean>;
}

/** The conversation the call belongs to, as the page has it. */
export interface CallConversation {
  readonly now: () => WorkNow;
  /** Sends past the box, where the person has words of their own in it; false: it did not go. */
  readonly post: (text: string, messageId: string) => Promise<boolean>;
  readonly withdraw: (runId: string) => Promise<boolean>;
  /** One run alone; false: it was not stopped. */
  readonly stopWork: (run: string) => Promise<boolean>;
  readonly answer: (
    question: Extract<WorkWait, { kind: "question" }>,
    value: string,
  ) => Promise<boolean>;
}

const UNKNOWN: SendAnswer = { sent: "unknown" };

const SETTLED = {
  cs: {
    left: "To zadání nakonec odešlo.",
    not: "To zadání nakonec neodešlo. Řekni mu to jednou větou, ať to zopakuje.",
  },
  en: {
    left: "That request did leave after all.",
    not: "That request did not leave after all. Tell them in one sentence and ask them to say it once more.",
  },
};

/** A message that left, and what tells the work it began from the work it went into. */
interface Gone {
  readonly id: string;
  readonly text: string;
  /** The work as it left. */
  readonly before: WorkNow;
  /** The run it waited for its turn in. */
  readonly held: string | null;
}

/** Why an order did not leave that they called off themselves. */
export const TAKEN_BACK = "he took it back";

const PLACES = new RegExp(`[${INLINE_FILE_PLACEHOLDER}${INLINE_PICTURE_PLACEHOLDER}\\s]`, "gu");
/** Only pictures and files stand there, or nothing: they go along with the call's words. */
const wordless = (held: string) => held.replace(PLACES, "") === "";
/** The words under what the box holds. */
const under = (held: string, text: string) =>
  held.trim() === "" ? text : `${held.trimEnd()}\n${text}`;

/** The run a message began: the one it waited in, or the first of its card since it left. */
const runBegunBy = (
  { before, held }: Gone,
  { id, card }: WorkMessage,
  { runs }: WorkNow,
): WorkRun | undefined => {
  const known = new Set(before.runs.map((run) => run.id));
  let run = runs.find((each) =>
    held !== null
      ? each.id === held
      : each.card === card &&
        !known.has(each.id) &&
        (each.openedBy === id || lastRun(before)?.on !== true),
  );
  // A restart cut it, or it went with the messages after it: the work goes on as that run.
  for (let steps = 0; run?.goesOnAs != null && steps < runs.length; steps += 1) {
    const { goesOnAs } = run;
    run = runs.find((each) => each.id === goesOnAs) ?? { ...run, goesOnAs: null };
  }
  return run;
};

const plain = (text: string) =>
  text
    .normalize("NFD")
    .replace(/\p{M}|[.!?,"']/gu, "")
    .trim()
    .toLowerCase();

const wentWords = (message: WorkMessage | undefined, before: WorkNow, now: number): string => {
  if (message?.heldBy != null)
    return before.paused?.until != null
      ? `when the limit ends at ${hourOf(before.paused.until, now)}`
      : "after the running work";
  const run = lastRun(before);
  if (run?.on !== true) return "starts now";
  return message === undefined || message.card === run.card
    ? "into the running work"
    : "starts now";
};

export function callHands({
  box,
  conversation,
  shows,
  tell,
  czech,
  clock = BROWSER_CLOCK,
}: {
  readonly box: CallBox;
  /** `null` while the page has not read it. */
  readonly conversation: () => CallConversation | null;
  /** The call's message, as the call shows it. */
  readonly shows: (message: CallMessage | null) => void;
  /** Tells what came out only after a hand had answered. */
  readonly tell: (news: CallNews) => void;
  readonly czech: boolean;
  readonly clock?: CallClock;
}): CallHands {
  const pause = pauseOn(clock);
  /** What the call wrote into the box to send, while it may still stand there. */
  let written: { readonly whole: string; readonly before: string } | null = null;
  /** What it wrote there for its person to send. */
  let left: { readonly whole: string; readonly before: string; readonly text: string } | null =
    null;
  /** The message that left last; `null` too once something was written into the box after it. */
  let last: Gone | null = null;
  /** The question the person was told last. */
  let asked: string | null = null;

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
  const stands = (mine: { readonly whole: string } | null) =>
    mine !== null && box.read().trim() === mine.whole.trim();

  const went = async (messageId: string, text: string, page: CallConversation, before: WorkNow) => {
    written = null;
    last = { id: messageId, text, before, held: null };
    shows({ phase: "sent", text });
    const shown = () => page.now().messages.find(({ id }) => id === messageId);
    // A message is held or in a card once the engine placed it.
    await until(SHOWS_WITHIN_MS, () => shown()?.heldBy != null || shown()?.card != null);
    const held = shown()?.heldBy ?? null;
    if (last?.id === messageId) last = { ...last, held };
    return { sent: true, goes: wentWords(shown(), before, clock.now()) } as const;
  };

  /** What became of it in time, or `unknown` now and the word of it told once it comes. */
  const inTime = async <T>(
    going: Promise<T>,
    message: Pick<Gone, "id" | "text" | "before">,
    leftNow: (outcome: T) => boolean,
  ): Promise<T | null> => {
    const outcome = await Promise.race([going, pause(UNKNOWN_AFTER_MS).then(() => null)]);
    if (outcome !== null) return outcome;
    last = { ...message, held: null };
    void going.then((late) => {
      const words = SETTLED[czech ? "cs" : "en"];
      if (!leftNow(late)) return tell({ kind: "say", text: words.not });
      written = null;
      shows({ phase: "sent", text: message.text });
      tell({ kind: "know", text: words.left });
    });
    return null;
  };

  const send: CallHands["send"] = async (words, callId, heldBack) => {
    const text = words.trim();
    if (text === "") return { sent: false, why: "there are no words in it" };
    if (text.startsWith("/")) return { sent: false, why: "a command is typed, never spoken" };
    const page = await ready();
    if (page === null) return { sent: false, why: "the conversation is not read yet, try again" };
    const before = page.now();
    if (before.waits?.kind === "question") {
      asked = before.waits.id;
      return {
        sent: false,
        why: `a question waits first, answer it with answer: ${numbered(before.waits)}`,
      };
    }
    if (before.waits?.kind === "questions")
      return { sent: false, why: "several questions wait first, on the screen" };
    const instead = heldBack();
    if (instead !== null) return instead();
    const message = { id: `call-${callId}`, text, before };

    // Asked to send what it left there: those words go, and no copy of them stays.
    if (left !== null && stands(left) && plain(left.text) === plain(text)) box.write(left.before);
    const held = box.read();
    if (!wordless(held)) {
      shows({ phase: "going", text });
      const gone = await inTime(page.post(text, message.id), message, (went) => went);
      if (gone === null) return UNKNOWN;
      if (gone) return went(message.id, text, page, before);
      shows(null);
      return { sent: false, why: "it could not be sent now" };
    }

    const mine = { whole: under(held, text), before: held };
    const { whole } = mine;
    written = mine;
    // Said first: the box tells of every change, this one included.
    shows({ phase: "written", text });
    box.write(whole);
    await pause(STANDS_MS);
    if (written !== mine) return { sent: false, why: TAKEN_BACK };
    if (!stands(mine)) {
      written = null;
      return { sent: false, why: "they changed it in the box, it is theirs to send" };
    }
    const meanwhile = heldBack();
    if (meanwhile !== null) {
      written = null;
      box.write(held);
      shows(null);
      return meanwhile();
    }
    const going = box.send(whole, message.id);
    if (going === null)
      return { sent: false, why: "the box does not send now; the words stay in it" };
    shows({ phase: "going", text });
    const outcome = await inTime(going, message, ({ kind }) => kind === "sent");
    if (outcome === null) return UNKNOWN;
    if (outcome.kind === "sent") return went(message.id, text, page, before);
    if (outcome.kind === "taken-over") {
      written = null;
      return { sent: false, why: "they changed it in the box, it is theirs to send" };
    }
    shows({ phase: "waits", text, why: outcome.why });
    return { sent: false, why: `${outcome.why} The words stay in the box.` };
  };

  const leave: CallHands["leave"] = async (words) => {
    const text = words.trim();
    if (text === "") return { in_box: false, why: "there are no words in it" };
    const waits = (await ready())?.now().waits;
    // The box answers the question while one waits.
    if (waits?.kind === "question" || waits?.kind === "questions")
      return { in_box: false, why: "a question waits first" };
    const before = left !== null && stands(left) ? left.before : box.read();
    left = { whole: under(before, text), before, text };
    last = null;
    shows({ phase: "left", text });
    box.write(left.whole);
    return { in_box: true, note: "it waits for his own Send" };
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

  /** Its words do not come back into the box: only what the page itself takes back does. */
  const takeBack = async (page: CallConversation, run: string): Promise<StopAnswer> => {
    if (!(await page.withdraw(run))) return { stopped: false, why: "the work has it already" };
    last = null;
    return { stopped: true, was: "nothing had begun" };
  };

  const stop: CallHands["stop"] = async (what) => {
    const page = await ready();
    if (page === null)
      return { stopped: false, why: "the conversation is not read yet, try again" };
    if (what === "work") {
      if (lastRun(page.now())?.on !== true) return { stopped: false, why: "nothing runs" };
      return (await box.stop()) ? stopped(() => lastRun(page.now())?.on !== true) : NOT_STOPPED;
    }
    for (const mine of [written, last === null ? left : null]) {
      if (mine === null || !stands(mine)) continue;
      box.write(mine.before);
      written = null;
      left = null;
      shows(null);
      return { stopped: true, was: "nothing had left" };
    }
    if (last === null) return { stopped: false, why: "nothing has left on this call" };
    const { id } = last;
    const now = page.now();
    const first = now.messages.find((message) => message.id === id);
    // Moved behind the running work by its agent, its words wait there as another message.
    const message =
      first?.movedBehind === true
        ? now.messages.findLast(
            (other) =>
              other.id !== id && other.by === "person" && other.text.trim() === first.text.trim(),
          )
        : first;
    if (message === undefined) return { stopped: false, why: "it is not in the conversation" };
    if (message.heldBy !== null) return takeBack(page, message.heldBy);
    const { card } = message;
    if (card === null) return { stopped: false, why: "it is on its way, try again in a moment" };
    const gone = last;
    const begun = () => runBegunBy(gone, message, page.now());
    const run = begun();
    if (run?.on === true)
      return (await page.stopWork(run.id)) ? stopped(() => begun()?.on !== true) : NOT_STOPPED;
    return run === undefined && now.runs.findLast((each) => each.card === card)?.on === true
      ? {
          stopped: false,
          why: "it is part of the running work: send a message that calls it off",
        }
      : { stopped: false, why: "it is already done" };
  };

  const answer: CallHands["answer"] = async (choice, text) => {
    const page = await ready();
    const waits = page?.now().waits ?? null;
    if (page === null || waits === null) return { answered: false, why: "nothing is asked" };
    if (waits.kind === "questions")
      return { answered: false, why: "several questions, on the screen" };
    if (waits.kind === "press") return { answered: false, why: "this needs a press" };
    if (asked !== null && asked !== waits.id) {
      asked = waits.id;
      return { answered: false, why: `another question waits now: ${numbered(waits)}` };
    }
    const words = text?.trim() ?? "";
    const chosen =
      choice === null
        ? waits.choices.find(({ label }) => plain(label) === plain(words))
        : waits.choices[choice - 1];
    if (chosen === undefined && (choice !== null || !waits.allowText || words === ""))
      return {
        answered: false,
        why:
          waits.choices.length === 0 ? "no words in it" : `only one of these: ${numbered(waits)}`,
      };
    return (await page.answer(waits, chosen?.value ?? words))
      ? { answered: true }
      : { answered: false, why: "it was not taken; the question stands on the screen" };
  };

  const here = (): Here => {
    const work = conversation()?.now();
    if (work?.waits?.kind === "question") asked = work.waits.id;
    return work === undefined
      ? {
          work: "not read yet",
          doing: null,
          last_remark: null,
          last_result: null,
          question: null,
          needs_press: null,
          waiting: 0,
        }
      : hereOf(work, clock.now());
  };

  return {
    send,
    stop,
    answer,
    leave,
    here,
    told: (questionId) => {
      asked = questionId;
    },
  };
}
