/**
 * OpenAI's side of a call as the page hears it: the events of its data channel turned into what
 * happens on the call, the head's functions run by the page's hands, and what happened in the work
 * told when nobody speaks.
 *
 * What the person says is read here for two things only: that they speak, and what they said after the
 * head was asked, which goes back to the head with an order made without it. It is never shown or
 * logged.
 */
import { BROWSER_CLOCK, type CallClock, pauseOn } from "./callClock";
import type { CallEnding, CallEvent, CallHands, CallNews } from "./callEngine";

/** Quiet this long, they have finished. */
const FINISHED_MS = 1200;
/** An order turned back this often goes the next time: a radio cannot hold it for ever. */
const TURNED_BACK_MOST = 2;
/** An order turned back, and nothing more came of it: quiet this long, the head is asked once more. */
const LET_LIE_MS = 3000;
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

const LOOK_AGAIN = {
  cs: '[Domluvil a mlčí. Nic zatím neodešlo a dál už se nečeká: pošli, co chce a je jasné, nebo se jednou větou zeptej na to, co chybí. Když si to rozmyslel, vrať "(nic)".]',
  en: '[They have finished and are silent. Nothing has left yet and there is no more waiting: send what they want and what is clear, or ask in one sentence for what is missing. If they changed their mind, return "(nothing)".]',
};
const NOT_HANDED_OVER = {
  cs: "Předání se nepovedlo, nic neodešlo. Řekni mu to jednou větou, ať to zopakuje.",
  en: "Handing it over failed, nothing left. Tell them in one sentence and ask them to say it once more.",
};

/** One time the voice asked the head. Times are the call's own, in ms from its start. */
interface HandOver {
  /** What they said from here on, the head has not heard. */
  heardTo: number;
  /** Something was done on it: no failure after that may say that nothing left. */
  done: boolean;
  /** Given up for lost, and they were told. */
  lost: boolean;
}

/** What they said is kept this far back: more than a hand-over ever misses. */
const PIECES_KEPT = 400;

type Json = Readonly<Record<string, unknown>>;

const jsonOf = (value: unknown): Json =>
  typeof value === "object" && value !== null ? (value as Json) : {};
const textOf = (value: unknown): string => (typeof value === "string" ? value : "");
const numberOf = (value: unknown): number | null =>
  typeof value === "number" && Number.isFinite(value) ? value : null;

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
  czech,
  clock = BROWSER_CLOCK,
}: {
  readonly on: (event: CallEvent) => void;
  readonly hands: CallHands;
  readonly post: (event: Json) => void;
  readonly czech: boolean;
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
  let pieces: ReadonlyArray<{
    readonly start: number;
    readonly end: number;
    readonly text: string;
  }> = [];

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
  const handOvers = new Map<string, HandOver>();
  let latest: HandOver | null = null;
  /** How often the order in talk was turned back, because they went on speaking. */
  let turnedBack = 0;
  /** `armed`: an order was turned back, and nothing came of it yet; `asked`: the head looks again. */
  let net: "armed" | "asked" | null = null;
  let netTimer: (() => void) | undefined;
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
    for (const cancel of [quietTimer, doneTimer, tellTimer, lostTimer, netTimer, leaves])
      cancel?.();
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
    if (next.asks !== undefined) hands.told(next.asks);
    if (news.length > 0) again(TELLS_WITHIN_MS);
  };

  /** The order went, was taken back or was let be: the next one begins anew. */
  const orderOver = () => {
    turnedBack = 0;
    net = null;
    netTimer?.();
  };

  /** The head's answer broke, or never came: they learn it, unless something was done on it. */
  const notHandedOver = (handOver: HandOver | null) => {
    orderOver();
    if (handOver?.done === true || over || closing) return;
    news.push({ kind: "say", text: NOT_HANDED_OVER[czech ? "cs" : "en"], at: clock.now() });
  };

  const headMoved = (was: boolean) => {
    lostTimer?.();
    if (answers > 0)
      lostTimer = clock.after(HEAD_LOST_MS, () => {
        const before = thinks();
        answers = 0;
        if (latest !== null) latest.lost = true;
        if (running === 0) notHandedOver(latest);
        headMoved(before);
      });
    if (was === thinks()) return;
    on({ kind: "thinks", on: !was });
    if (thinks()) return;
    // It looked again, and let it be.
    if (net === "asked") orderOver();
    flush();
  };

  /** Lets the head go on; it waits for what it still says by itself. */
  const goOn = () => {
    const was = thinks();
    answers += 1;
    send({ type: "response.create" });
    headMoved(was);
  };

  /** An order was turned back and nothing more came of it: once they are silent the head decides. */
  const lookAgain = () => {
    netTimer?.();
    if (net !== "armed" || over || closing || leaving) return;
    const quiet = clock.now() - heardAt;
    if (thinks() || line !== null || audible || quiet < LET_LIE_MS) {
      netTimer = clock.after(Math.max(250, LET_LIE_MS - quiet), lookAgain);
      return;
    }
    net = "asked";
    if (latest !== null) {
      latest.done = false;
      latest.heardTo = Math.max(latest.heardTo, pieces.at(-1)?.end ?? 0);
    }
    send({
      type: "response.item.create",
      item: {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: LOOK_AGAIN[czech ? "cs" : "en"] }],
      },
    });
    goOn();
  };

  /** What they said that the head could not hear; `null`: nothing, or the order has waited enough. */
  const wentOn = (handOver: HandOver | null): string | null => {
    if (handOver === null || turnedBack >= TURNED_BACK_MOST) return null;
    const since = pieces.filter(({ start }) => start >= handOver.heardTo);
    const words = since
      .map(({ text }) => text)
      .join("")
      .trim();
    if (words === "") return null;
    turnedBack += 1;
    for (const { start, end } of since)
      handOver.heardTo = Math.max(handOver.heardTo, end, start + 1);
    return words;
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

  const run = async (
    name: string,
    args: Json,
    callId: string,
    handOver: HandOver | null,
  ): Promise<unknown> => {
    if (handOver?.lost === true)
      return { error: "it came too late, they were asked to say it again" };
    const did = <T>(answer: T, done: boolean): T => {
      if (done && handOver !== null) handOver.done = true;
      return answer;
    };
    switch (name) {
      case "send": {
        const answer = await hands.send(textOf(args.text), callId, () => wentOn(handOver));
        if ("he_said_since" in answer) {
          // Once for an order: the head was asked again already, and said it so once more.
          if (net !== "asked") net = "armed";
          lookAgain();
          return answer;
        }
        orderOver();
        return did(answer, answer.sent !== false);
      }
      case "stop": {
        orderOver();
        const answer = await hands.stop(args.what === "work" ? "work" : "last");
        return did(answer, answer.stopped);
      }
      case "answer": {
        const text = typeof args.text === "string" ? args.text : null;
        const answer = await hands.answer(numberOf(args.choice), text);
        return did(answer, answer.answered);
      }
      case "leave": {
        orderOver();
        const answer = await hands.leave(textOf(args.text));
        return did(answer, answer.in_box);
      }
      case "here":
        return hands.here();
      case "hang_up":
        if (handOver !== null) handOver.done = true;
        leaving = true;
        leaves = clock.after(GOODBYE_MS, () => {
          if (line === null) end("said");
        });
        return { ended: true };
      default:
        return { error: "there is no such function" };
    }
  };

  const call = (item: Json, handOver: HandOver | null) => {
    const callId = textOf(item.call_id);
    if (item.type !== "function_call" || callId === "" || seen.has(callId)) return;
    seen.add(callId);
    const was = thinks();
    running += 1;
    headMoved(was);
    void run(textOf(item.name), parsed(textOf(item.arguments)), callId, handOver)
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

  const personSays = (event: Json) => {
    const text = textOf(event.delta);
    const start = numberOf(event.start_ms);
    // Said at no known time, nothing tells whether the head heard it.
    if (start !== null)
      pieces = [
        ...pieces.slice(-PIECES_KEPT),
        { start, end: numberOf(event.end_ms) ?? start, text },
      ];
    if (text.trim() === "") return;
    heardAt = clock.now();
    if (line !== null) talkedOver = true;
    if (!speaking) {
      speaking = true;
      on({ kind: "you-speak" });
    }
    quietTimer?.();
    quietTimer = clock.after(FINISHED_MS, () => {
      speaking = false;
      on({ kind: "you-spoke" });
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
        return personSays(event);
      case "session.delegation.created": {
        // The head is asked anew by itself: an order turned back needs no look of ours.
        netTimer?.();
        net = null;
        latest = { heardTo: numberOf(event.offset_ms) ?? Infinity, done: false, lost: false };
        handOvers.set(textOf(jsonOf(event.delegation).id), latest);
        const was = thinks();
        answers += 1;
        return headMoved(was);
      }
      case "response.event": {
        const inner = jsonOf(event.event);
        const handOver = handOvers.get(textOf(event.delegation_id)) ?? latest;
        if (inner.type === "response.output_item.done") return call(jsonOf(inner.item), handOver);
        if (
          inner.type === "response.completed" ||
          inner.type === "response.failed" ||
          inner.type === "response.incomplete"
        ) {
          const was = thinks();
          answers = Math.max(0, answers - 1);
          // What it had asked for by then is still done, and it goes on after it.
          if (inner.type !== "response.completed" && running === 0 && handOver?.lost !== true)
            notHandedOver(handOver);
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
