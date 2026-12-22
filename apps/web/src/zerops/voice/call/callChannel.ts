/**
 * OpenAI's side of a call as the page hears it: the events of its data channel turned into what
 * happens on the call, the head's functions run by the page's hands, and what happened in the work
 * told when nobody speaks.
 *
 * What the person says is read here for three things only: that they speak, whether an order is held
 * because they still do, and the held order's second look. It is never shown, logged or sent as heard.
 */
import { BROWSER_CLOCK, type CallClock, pauseOn } from "./callClock";
import type { CallEnding, CallEvent, CallHands, CallNews } from "./callEngine";

/** Words heard this lately: they still speak, and an order waits. */
const STILL_SPEAKS_MS = 800;
/** Quiet this long, they have finished. */
const FINISHED_MS = 1200;
/** An order is held this long at most: a radio cannot hold it for ever. */
const HELD_MAX_MS = 10_000;
/** The Mate's words come ahead of its voice: said once neither came for this long. */
const MATE_DONE_MS = 700;
/** News in passing waits for the end that may follow it, and is told only while it is fresh. */
const PASSING_SETTLES_MS = 1500;
const PASSING_FRESH_MS = 8000;
/** After it was given something to tell, its voice is on its way. */
const TELLS_WITHIN_MS = 2500;
/** An order in the head's hand may still finish after the call's end. */
const FINISHES_MS = 5000;
/** Its goodbye may still come before the call it was told to end ends. */
const GOODBYE_MS = 2000;
/** The head's answer is given up for lost: what waits to be told goes on without it. */
const HEAD_LOST_MS = 30_000;

type Json = Readonly<Record<string, unknown>>;

const jsonOf = (value: unknown): Json =>
  typeof value === "object" && value !== null ? (value as Json) : {};
const textOf = (value: unknown): string => (typeof value === "string" ? value : "");

const parsed = (raw: string): Json => {
  try {
    return jsonOf(JSON.parse(raw));
  } catch {
    return {};
  }
};

/** Why an error OpenAI sends ends the call; `null` for one it goes on after. */
function endingOf(code: string): CallEnding | null {
  switch (code) {
    case "responses_validation_failed":
    case "server_error":
    case "session_failed":
      return "openai-failed";
    case "insufficient_quota":
      return "no-credit";
    case "rate_limit_exceeded":
      return "openai-busy";
    default:
      return null;
  }
}

export interface CallChannel {
  /** One event as it came over the line. */
  readonly receive: (raw: string) => void;
  /** Whether the Mate's voice is heard now. */
  readonly heard: (mateAudible: boolean) => void;
  readonly tell: (news: CallNews) => void;
  /** Ends the session; resolves once OpenAI closed it, or did not say so in time. */
  readonly close: () => Promise<void>;
}

export function callChannel({
  on,
  hands,
  post,
  clock = BROWSER_CLOCK,
}: {
  readonly on: (event: CallEvent) => void;
  readonly hands: CallHands;
  readonly post: (event: Json) => void;
  readonly clock?: CallClock;
}): CallChannel {
  const pause = pauseOn(clock);
  let events = 0;
  const send = (event: Json) => {
    events += 1;
    post({ event_id: `mate_${events}`, ...event });
  };

  let over = false;
  let closing = false;
  let closed: () => void = () => undefined;
  const whenClosed = new Promise<void>((resolve) => {
    closed = resolve;
  });

  // The person.
  let heardAt = -Infinity;
  let speaking = false;
  let quietTimer: (() => void) | undefined;
  /** An order held because they still spoke: since when, and what they said after. */
  let held: { readonly since: number; words: string; asked: boolean } | null = null;

  // The Mate.
  let line: { readonly id: string; text: string } | null = null;
  let lines = 0;
  let audible = false;
  let talkedOver = false;
  let doneTimer: (() => void) | undefined;

  // The head behind the voice.
  /** Its answers under way. */
  let answers = 0;
  /** Its functions under way. */
  let running = 0;
  const seen = new Set<string>();
  let functionsDone: () => void = () => undefined;
  let lostTimer: (() => void) | undefined;
  /** Told to hang up: it ends once its goodbye was said. */
  let leaving = false;
  let leaves: (() => void) | undefined;

  // What waits to be told.
  let news: Array<CallNews & { readonly at: number }> = [];
  let tellTimer: (() => void) | undefined;
  let toldAt = -Infinity;

  const thinks = () => answers > 0 || running > 0;

  const stopTimers = () => {
    for (const cancel of [quietTimer, doneTimer, tellTimer, lostTimer, leaves]) cancel?.();
  };

  const end = (why: CallEnding) => {
    if (over) return;
    over = true;
    stopTimers();
    news = [];
    if (!closing) on({ kind: "ended", why });
  };

  /** Tells what waits, once nobody speaks and the head is through. */
  const flush = () => {
    tellTimer?.();
    if (over || closing || news.length === 0) return;
    const now = clock.now();
    news = news.map((item) =>
      item.kind === "say" && item.passing && now - item.at > PASSING_FRESH_MS
        ? { ...item, kind: "know" }
        : item,
    );
    const again = (ms: number) => {
      tellTimer = clock.after(ms, flush);
    };
    if (thinks() || speaking || line !== null || audible) return again(250);
    for (const item of news.filter(({ kind }) => kind === "know"))
      send({ type: "session.thinking.append", delegation_id: null, content: item.text });
    news = news.filter(({ kind }) => kind === "say");
    const [next] = news;
    if (next === undefined) return;
    const wait = Math.max(
      toldAt + TELLS_WITHIN_MS - now,
      next.passing ? next.at + PASSING_SETTLES_MS - now : 0,
    );
    if (wait > 0) return again(wait);
    news = news.slice(1);
    toldAt = now;
    send({ type: "session.commentary.append", delegation_id: null, content: next.text });
    if (news.length > 0) again(TELLS_WITHIN_MS);
  };

  const headMoved = (was: boolean) => {
    lostTimer?.();
    if (answers > 0)
      lostTimer = clock.after(HEAD_LOST_MS, () => {
        const before = thinks();
        answers = 0;
        headMoved(before);
      });
    if (was === thinks()) return;
    on({ kind: "thinks", on: !was });
    if (thinks()) return;
    // It looked again at what was held, and let it be.
    if (held?.asked === true) held = null;
    flush();
  };

  /** Lets the head go on; it waits for what it still says by itself. */
  const goOn = () => {
    const was = thinks();
    answers += 1;
    send({ type: "response.create" });
    headMoved(was);
  };

  /** They finished, and the voice did not call the head again by itself: it decides on the whole. */
  const secondLook = () => {
    if (held === null || held.asked || over || closing) return;
    held.asked = true;
    const { words } = held;
    held.words = "";
    send({
      type: "response.item.create",
      item: {
        type: "message",
        role: "user",
        content: [
          {
            type: "input_text",
            text:
              words.trim() === ""
                ? "[They have finished speaking. Decide again on the whole talk.]"
                : `[They went on: "${words.trim()}" They have finished now. Decide again on the whole talk.]`,
          },
        ],
      },
    });
    goOn();
  };

  const mateDone = () => {
    doneTimer?.();
    if (line === null) return;
    const cut = talkedOver && !/[.?!…]["”“»]?\s*$/u.test(line.text);
    line = null;
    talkedOver = false;
    on({ kind: "mate-said", cut });
    if (leaving) return end("said");
    flush();
  };
  const mateGoesOn = () => {
    doneTimer?.();
    if (line !== null && !audible) doneTimer = clock.after(MATE_DONE_MS, mateDone);
  };

  const run = async (name: string, args: Json, callId: string): Promise<unknown> => {
    switch (name) {
      case "send": {
        const now = clock.now();
        if (now - heardAt < STILL_SPEAKS_MS && (held === null || now - held.since < HELD_MAX_MS)) {
          held = { since: held?.since ?? now, words: held?.words ?? "", asked: false };
          return { sent: false, why: "he is still speaking" };
        }
        held = null;
        return hands.send(textOf(args.text), callId);
      }
      case "stop":
        held = null;
        return hands.stop(args.what === "work" ? "work" : "last");
      case "answer":
        return hands.answer(textOf(args.text));
      case "here":
        return hands.here();
      case "hang_up":
        leaving = true;
        leaves = clock.after(GOODBYE_MS, () => {
          if (line === null) end("said");
        });
        return { ended: true };
      default:
        return { error: "there is no such function" };
    }
  };

  const call = (item: Json) => {
    const callId = textOf(item.call_id);
    if (item.type !== "function_call" || callId === "" || seen.has(callId)) return;
    seen.add(callId);
    const was = thinks();
    running += 1;
    headMoved(was);
    void run(textOf(item.name), parsed(textOf(item.arguments)), callId)
      .catch(() => ({ error: "it broke, and nothing says whether it was done" }))
      .then((output) => {
        send({
          type: "response.item.create",
          item: { type: "function_call_output", call_id: callId, output: JSON.stringify(output) },
        });
        const before = thinks();
        running -= 1;
        // Every function's result first, then the head goes on once.
        if (running > 0) return headMoved(before);
        functionsDone();
        if (closing || leaving) return headMoved(before);
        goOn();
      });
  };

  const personSays = (delta: string) => {
    if (delta.trim() === "") return;
    heardAt = clock.now();
    if (held !== null) {
      held.words += delta;
      held.asked = false;
    }
    if (line !== null) talkedOver = true;
    if (!speaking) {
      speaking = true;
      on({ kind: "you-speak" });
    }
    quietTimer?.();
    quietTimer = clock.after(FINISHED_MS, () => {
      speaking = false;
      on({ kind: "you-spoke" });
      secondLook();
      flush();
    });
  };

  const mateSays = (delta: string) => {
    if (delta === "") return;
    if (line === null) {
      if (delta.trim() === "") return;
      lines += 1;
      line = { id: `said-${lines}`, text: "" };
      talkedOver = false;
    }
    const glued = /[.?!…]$/u.test(line.text) && /^[^\s.,;:?!…)"”]/u.test(delta);
    line.text += glued ? ` ${delta}` : delta;
    on({ kind: "mate-says", id: line.id, words: line.text.trim().split(/\s+/u) });
    mateGoesOn();
  };

  const hear = (event: Json) => {
    switch (event.type) {
      case "session.started":
        return on({ kind: "connected" });
      case "session.output_transcript.delta":
        return mateSays(textOf(event.delta));
      case "session.input_transcript.delta":
        return personSays(textOf(event.delta));
      case "session.delegation.created": {
        // Called again by itself: the held order needs no second look of ours.
        if (held !== null) held.asked = true;
        const was = thinks();
        answers += 1;
        return headMoved(was);
      }
      case "response.event": {
        const inner = jsonOf(event.event);
        if (inner.type === "response.output_item.done") return call(jsonOf(inner.item));
        if (
          inner.type === "response.completed" ||
          inner.type === "response.failed" ||
          inner.type === "response.incomplete"
        ) {
          const was = thinks();
          answers = Math.max(0, answers - 1);
          headMoved(was);
        }
        return;
      }
      case "error": {
        const why = endingOf(textOf(jsonOf(event.error).code));
        if (why !== null) end(why);
        return;
      }
      case "session.closed":
        closed();
        return end(
          event.reason === "expired"
            ? "longest"
            : event.reason === "content"
              ? "openai-failed"
              : "not-restored",
        );
      default:
        return;
    }
  };

  return {
    receive: (raw) => {
      if (over && !closing) return;
      hear(parsed(raw));
    },
    heard: (mateAudible) => {
      if (audible === mateAudible) return;
      audible = mateAudible;
      mateGoesOn();
      if (!audible) flush();
    },
    tell: (item) => {
      if (over || closing) return;
      // The work's end says it all: what was said along the way is not told beside it.
      if (item.kind === "say" && !item.passing) news = news.filter(({ passing }) => !passing);
      news.push({ ...item, at: clock.now() });
      flush();
    },
    close: async () => {
      if (closing) return whenClosed;
      closing = true;
      stopTimers();
      if (running > 0)
        await Promise.race([
          new Promise<void>((resolve) => {
            functionsDone = resolve;
          }),
          pause(FINISHES_MS),
        ]);
      send({ type: "session.close" });
      await Promise.race([whenClosed, pause(2000)]);
      over = true;
    },
  };
}
