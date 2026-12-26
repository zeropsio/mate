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
import { sameWords } from "./callHands";
import type {
  CallCounts,
  CallEnding,
  CallEvent,
  CallHands,
  CallNews,
  SendAnswer,
} from "./callEngine";

/** Quiet this long, they have finished. */
const FINISHED_MS = 1200;
/** An order is turned back only once they are quiet, or have gone on for this long. */
const GOES_ON_MOST_MS = 10_000;
/** The same message turned back this often goes the next time: a radio cannot hold it for ever. */
const TURNED_BACK_MOST = 2;
/** A word that ends this soon after what the head has heard is the same word still. */
const SAME_WORD_MS = 150;
/** An order turned back, and nothing more came of it: quiet this long, the head is asked once more. */
const LET_LIE_MS = 3000;
/** The Mate's words come ahead of its voice: said once neither came for this long. */
const MATE_DONE_MS = 700;
/** News in passing waits for the end that may follow it, and is told only while it is fresh. */
const PASSING_SETTLES_MS = 1500;
const PASSING_FRESH_MS = 8000;
/** After it was given something to tell, its voice is on its way. */
const TELLS_WITHIN_MS = 2500;
/** Between two steps of the work made known: a run changes them by the second. */
const STEPS_APART_MS = 15_000;
/** An order in the head's hand may still finish after the call's end. */
const FINISHES_MS = 5000;
/** OpenAI has the voice say by itself that it takes the order up, this long after a hand-over. */
const SAYS_IT_ITSELF_MS = 800;
/** Its goodbye may still come before the call it was told to end ends. */
const GOODBYE_MS = 2000;
/** The head's answer is given up for lost: what waits to be told goes on without it. */
const HEAD_LOST_MS = 30_000;
/** A Stop waits this long for an order already on its way out, so that it stops that one too. */
const STOP_WAITS_MS = 3000;
const SAID_STOP: SendAnswer = { sent: false, why: "they said to stop, so it was taken back" };

const LOOK_AGAIN = {
  cs: '[Domluvil a mlčí. Nic zatím neodešlo a dál už se nečeká: pošli, co chce a je jasné, nebo se jednou větou zeptej na to, co chybí. Když si to rozmyslel, vrať "(nic)".]',
  en: '[They have finished and are silent. Nothing has left yet and there is no more waiting: send what they want and what is clear, or ask in one sentence for what is missing. If they changed their mind, return "(nothing)".]',
};
/** Tells the voice that it has taken the order up already: it does not say so again. */
const BEING_HANDED_OVER = { cs: "Předává se to.", en: "It is being handed over." };
const SAY_IN_PASSING = {
  cs: " Řekni z toho jednou větou jen to, co ještě neslyšel.",
  en: " Say in one sentence only what they have not heard.",
};
/** Told in its opening alone, the voice waits for them to speak first. */
const GREET = {
  cs: "Hovor začal. Hned ho krátce pozdrav, nejvýš šest slov; když na něj něco čeká, řekni to jednou větou. Pak poslouchej.",
  en: "The call has begun. Greet them now in the language of the call, six words at most; when something waits for them, say it in one sentence. Then listen.",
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
  /** Too late for anything to be done on it: given up for lost, or handed over after the end. */
  lost: boolean;
  /** It only asked how the work stands. */
  looked: boolean;
  /** It was told that these words left already: when it still sends, it goes. */
  toldAlready: boolean;
  /** The Mate said by itself that it takes it up, and OpenAI's own word of it was called off. */
  takenUp: boolean;
  /** By the page's clock: their last word before it, when it came, the Mate's first word to it. */
  readonly wordAt: number;
  readonly at: number;
  answeredAt: number | null;
  /** The head's answers to it under way. */
  answers: number;
  /** The work that ran then, and the question they had heard by their last words. */
  readonly runs: string | null;
  readonly heard: string | null;
}

/** An order that left, for the call's numbers. */
interface Left {
  readonly handOver: HandOver;
  readonly calledAt: number;
  readonly at: number;
}

/** What they said is kept this far back: more than a hand-over ever misses. */
const PIECES_KEPT = 400;
/** As many orders are counted one by one. */
const ORDERS_KEPT = 40;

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
  /** The line is gone: from now on nothing leaves for a voice nobody can correct any more. */
  readonly lost: () => void;
  /**
   * Lets what was handed over by now finish in silence and ends the session. Resolves once OpenAI
   * closed it, or did not say so in time, to whether an order of theirs was lost with it.
   */
  readonly close: () => Promise<boolean>;
  /** The call in numbers, so far. */
  readonly counts: () => CallCounts;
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

  /** Its ending was said. */
  let over = false;
  /** Nobody hears what it still says; what was handed over finishes. */
  let closing: Promise<boolean> | null = null;
  /** The line is gone or let go: nothing more is done on it. */
  let gone = false;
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
  /** Its first word since theirs, by the page's clock. */
  let answeredAt: number | null = null;
  /** The question the Mate has asked aloud, and the one it had by the time they last spoke. */
  let askedAloud: string | null = null;
  let heardByThen: string | null = null;
  let line: { readonly id: string; text: string } | null = null;
  let lines = 0;
  let audible = false;
  let talkedOver = false;
  let doneTimer: (() => void) | undefined;

  // The head behind the voice.
  /** The hand-overs it still answers. */
  const open = new Set<HandOver>();
  /** Its functions under way. */
  let running = 0;
  const seen = new Set<string>();
  const handOvers = new Map<string, HandOver>();
  let latest: HandOver | null = null;
  /** Their words up to here, in the call's time, were used last by `spentOn`. */
  let spent = 0;
  let spentOn: {
    readonly handOver: HandOver;
    /** The words that went; `null`: the running work was stopped with them. */
    readonly text: string | null;
  } | null = null;
  /** The message turned back last, because they went on speaking, and how often in a row. */
  let turned: { readonly text: string; readonly times: number } | null = null;
  /** The orders go one after another. */
  let sending: Promise<unknown> = Promise.resolve();
  /** The orders that left, and how far they had spoken by then: none leaves twice on the same words. */
  let went: ReadonlyArray<{ readonly text: string; readonly saidTo: number }> = [];
  /** How far they had spoken by each Stop: an order made of those words does not leave after it. */
  let stops: ReadonlyArray<number> = [];
  let takenBack = 0;
  /** Refused or broken as the call ended, with the order's words where the head made one. */
  const unsent = new Map<HandOver, string | null>();
  /** `armed`: an order was turned back, and nothing came of it yet; `asked`: the head looks again. */
  let net: "armed" | "asked" | null = null;
  let netTimer: (() => void) | undefined;
  let through: () => void = () => undefined;
  let lostTimer: (() => void) | undefined;
  /** Told to hang up: it ends once its goodbye was said. */
  let leaving = false;
  let leaves: (() => void) | undefined;

  // What waits to be told.
  let news: Array<CallNews & { readonly at: number }> = [];
  // What the work does now, until it is made known: the newest alone, never a queue.
  let step: CallNews | null = null;
  let stepKnown: string | null = null;
  let stepAt = -Infinity;
  let tellTimer: (() => void) | undefined;
  let toldAt = -Infinity;

  // The call in numbers, for the Mate's log.
  const born = clock.now();
  const counted = {
    handOvers: 0,
    sent: 0,
    unknown: 0,
    turnedBack: 0,
    alreadySent: 0,
    secondLooks: 0,
    failed: 0,
    takenUp: 0,
    said: 0,
    known: 0,
    tokensIn: 0,
    tokensCached: 0,
    tokensOut: 0,
  };
  let connectedMs: number | null = null;
  let firstSoundMs: number | null = null;
  let seconds: number | null = null;
  let lefts: ReadonlyArray<Left> = [];
  let error: CallCounts["error"];

  const lastWord = () => pieces.at(-1)?.end ?? 0;
  const handedOver = (heardTo: number): HandOver => ({
    heardTo,
    done: false,
    lost: false,
    looked: false,
    toldAlready: false,
    takenUp: false,
    wordAt: heardAt,
    at: clock.now(),
    answeredAt,
    answers: 0,
    runs: hands.running(),
    heard: heardByThen,
  });
  const thinks = () => open.size > 0 || running > 0;
  const asks = (handOver: HandOver) => {
    handOver.answers += 1;
    open.add(handOver);
  };
  const answered = (handOver: HandOver | null) => {
    // What came too late for its hand-over ends no other one's wait.
    if (handOver?.lost === true && !open.has(handOver)) return;
    // An answer that names no hand-over is to one of those still open.
    const of = handOver !== null && open.has(handOver) ? handOver : [...open][0];
    if (of === undefined) return;
    of.answers -= 1;
    if (of.answers <= 0) open.delete(of);
  };

  const stopTimers = () => {
    for (const cancel of [quietTimer, doneTimer, tellTimer, lostTimer, netTimer, leaves])
      cancel?.();
  };

  const end = (why: CallEnding) => {
    if (over) return;
    over = true;
    stopTimers();
    news = [];
    if (closing === null) on({ kind: "ended", why });
  };

  /** Tells what waits, once nobody speaks and the head is through. */
  const flush = () => {
    tellTimer?.();
    if (step?.text === stepKnown) step = null;
    if (over || closing !== null || (news.length === 0 && step === null)) return;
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
    for (const item of news.filter(({ kind }) => kind === "know")) {
      counted.known += 1;
      send({ type: "session.thinking.append", delegation_id: null, content: item.text });
    }
    news = news.filter(({ kind }) => kind === "say");
    if (step !== null && now - stepAt >= STEPS_APART_MS) {
      counted.known += 1;
      send({ type: "session.thinking.append", delegation_id: null, content: step.text });
      stepKnown = step.text;
      stepAt = now;
      step = null;
    }
    const stepWaits = step === null ? Infinity : stepAt + STEPS_APART_MS - now;
    const [next] = news;
    if (next === undefined) {
      if (step !== null) again(stepWaits);
      return;
    }
    const wait = Math.max(
      toldAt + TELLS_WITHIN_MS - now,
      next.passing ? next.at + PASSING_SETTLES_MS - now : 0,
    );
    if (wait > 0) return again(Math.min(wait, stepWaits));
    news = news.slice(1);
    toldAt = now;
    counted.said += 1;
    const content = next.passing ? next.text + SAY_IN_PASSING[czech ? "cs" : "en"] : next.text;
    send({ type: "session.commentary.append", delegation_id: null, content });
    if (next.asks !== undefined) hands.told(next.asks);
    if (news.length > 0 || step !== null) again(TELLS_WITHIN_MS);
  };

  /** The order went or was let be: the next one begins anew. */
  const orderOver = () => {
    turned = null;
    net = null;
    netTimer?.();
  };

  const forgets = (heardTo: number) => {
    for (const [other] of unsent) if (other.heardTo <= heardTo) unsent.delete(other);
  };

  /** Their words went into something: no other hand-over makes a message of them again. */
  const uses = (handOver: HandOver, text: string | null) => {
    handOver.done = true;
    spent = Math.max(spent, handOver.heardTo);
    spentOn = { handOver, text };
    // The words it was made of include all that was said before them.
    forgets(handOver.heardTo);
    orderOver();
  };

  /** The head's answer broke, or never came: they learn it, unless something was done on it. */
  const notHandedOver = (handOver: HandOver | null) => {
    counted.failed += 1;
    orderOver();
    if (handOver?.done === true) return;
    if (closing !== null && handOver !== null) unsent.set(handOver, null);
    if (over || closing !== null) return;
    news.push({ kind: "say", text: NOT_HANDED_OVER[czech ? "cs" : "en"], at: clock.now() });
  };

  const headMoved = (was: boolean) => {
    lostTimer?.();
    if (open.size > 0)
      lostTimer = clock.after(HEAD_LOST_MS, () => {
        const before = thinks();
        const given = [...open];
        open.clear();
        for (const handOver of given) {
          handOver.answers = 0;
          handOver.lost = true;
        }
        if (running === 0) notHandedOver(given.find(({ done }) => !done) ?? given[0] ?? null);
        headMoved(before);
      });
    if (!thinks()) through();
    if (was === thinks()) return;
    on({ kind: "thinks", on: !was });
    if (thinks()) return;
    // It looked again, and let it be.
    if (net === "asked") orderOver();
    flush();
  };

  /** Lets the head go on; it waits for what it still says by itself. */
  const goOn = (handOver: HandOver) => {
    const was = thinks();
    asks(handOver);
    send({ type: "response.create" });
    headMoved(was);
  };

  /** An order was turned back and nothing more came of it: once they are silent the head decides. */
  const lookAgain = () => {
    netTimer?.();
    if (net !== "armed" || latest === null || over || closing !== null || leaving) return;
    const quiet = clock.now() - heardAt;
    if (thinks() || line !== null || audible || quiet < LET_LIE_MS) {
      netTimer = clock.after(Math.max(250, LET_LIE_MS - quiet), lookAgain);
      return;
    }
    net = "asked";
    counted.secondLooks += 1;
    latest.done = false;
    latest.heardTo = Math.max(latest.heardTo, lastWord());
    send({
      type: "response.item.create",
      item: {
        type: "message",
        role: "user",
        content: [{ type: "input_text", text: LOOK_AGAIN[czech ? "cs" : "en"] }],
      },
    });
    goOn(latest);
  };

  const wordsAfter = (at: number) =>
    pieces.filter(({ end, text }) => end > at + SAME_WORD_MS && text.trim() !== "");

  /** They said to stop since then, and meant this order too. */
  const isTakenBack = ({ heardTo }: HandOver, stopped: number) =>
    stops.slice(stopped).some((saidTo) => saidTo >= heardTo);

  /** Whether words of theirs stand in it that are in nothing that left. */
  const isNew = (handOver: HandOver) =>
    spentOn === null || wordsAfter(spent).some(({ start }) => start < handOver.heardTo);

  /** They have finished, or have gone on for long enough. */
  const hushed = async (handOver: HandOver, stopped: number) => {
    const until = clock.now() + GOES_ON_MOST_MS;
    for (;;) {
      const now = clock.now();
      const waits = Math.min(heardAt + FINISHED_MS, until) - now;
      if (waits <= 0 || closing !== null || over || isTakenBack(handOver, stopped)) return;
      await pause(waits);
    }
  };

  /** What the head is told instead, where its order may not leave now; `null`: it goes. */
  const heldBack = (
    handOver: HandOver,
    text: string,
    stopped: number,
  ): (() => Promise<SendAnswer>) | "let-lie" | null => {
    if (gone) return "let-lie";
    if (isTakenBack(handOver, stopped))
      return async () => {
        takenBack += 1;
        return SAID_STOP;
      };
    const twin = went.find(
      (order) => sameWords(order.text, text) && wordsAfter(order.saidTo).length === 0,
    );
    if (twin !== undefined)
      return async () => {
        counted.alreadySent += 1;
        return { sent: false, why: "already sent", it_was: twin.text };
      };
    const used = spentOn;
    if (used !== null && used.handOver !== handOver && !handOver.toldAlready && !isNew(handOver))
      return async () => {
        handOver.toldAlready = true;
        if (used.text === null)
          return { sent: false, why: "they stopped the work with these words" };
        counted.alreadySent += 1;
        return { sent: false, why: "already sent", it_was: used.text };
      };
    const times = turned?.text === text ? turned.times : 0;
    if (times >= TURNED_BACK_MOST || wordsAfter(handOver.heardTo).length === 0) return null;
    return async () => {
      turned = { text, times: times + 1 };
      counted.turnedBack += 1;
      // Asked at once, an order still being made would come again with every breath they take.
      await hushed(handOver, stopped);
      if (isTakenBack(handOver, stopped)) {
        takenBack += 1;
        return SAID_STOP;
      }
      const since = wordsAfter(handOver.heardTo);
      handOver.heardTo = Math.max(handOver.heardTo, lastWord());
      return {
        sent: false,
        why: "he went on speaking",
        he_said_since: since
          .map((piece) => piece.text)
          .join("")
          .trim(),
      };
    };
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
    handOver: HandOver,
  ): Promise<unknown> => {
    if (handOver.lost)
      return {
        error: handOver.done
          ? "it came too late, and nothing more is done on it"
          : "it came too late, they were asked to say it again",
      };
    switch (name) {
      case "send": {
        const text = textOf(args.text).trim();
        const calledAt = clock.now();
        const stopped = stops.length;
        // What they say from its leaving on may ask for the same once more.
        let saidTo = lastWord();
        const going = sending.then(() =>
          hands.send(text, callId, () => {
            const instead = heldBack(handOver, text, stopped);
            if (instead === null) saidTo = lastWord();
            return instead;
          }),
        );
        sending = Promise.allSettled([going]);
        const answer = await going;
        if (answer.sent !== false) {
          uses(handOver, text);
          went = [...went, { text, saidTo }].slice(-ORDERS_KEPT);
          if (answer.sent === "unknown") {
            counted.unknown += 1;
            return answer;
          }
          counted.sent += 1;
          lefts = [...lefts, { handOver, calledAt, at: clock.now() }].slice(-ORDERS_KEPT);
          return answer;
        }
        if (answer.it_was !== undefined || isTakenBack(handOver, stopped)) return answer;
        // The head may have no more answer to give: then it is known that the order did not leave.
        if (closing !== null || leaving || gone) unsent.set(handOver, text);
        if (answer.he_said_since === undefined) {
          orderOver();
          return answer;
        }
        // Once for an order: the head was asked again already, and said it so once more.
        if (net !== "asked") net = "armed";
        lookAgain();
        return answer;
      }
      case "stop": {
        orderOver();
        forgets(handOver.heardTo);
        stops = [...stops, handOver.heardTo];
        const before = takenBack;
        await Promise.race([sending, pause(STOP_WAITS_MS)]);
        if (gone) return { stopped: false, why: "the line is gone" };
        const done = await hands.stop(handOver.runs);
        const answer =
          !done.stopped && takenBack > before && hands.running() === null
            ? { stopped: true, was: "the order on its way was taken back, and nothing else runs" }
            : done;
        if (answer.stopped) {
          uses(handOver, null);
          // What the stopped work said on its way would sound as if it still went on.
          news = news.filter(({ passing }) => passing !== true);
        }
        return answer;
      }
      case "answer": {
        const text = typeof args.text === "string" ? args.text : null;
        const choice = numberOf(args.choice);
        const answer = await hands.answer(choice, text, handOver.heard);
        if (answer.answered) uses(handOver, text ?? String(choice));
        return answer;
      }
      case "here":
        handOver.looked = true;
        return hands.here();
      case "hang_up":
        handOver.done = true;
        leaving = true;
        leaves = clock.after(GOODBYE_MS, () => {
          if (line === null) end("said");
        });
        return { ended: true };
      default:
        return { error: "there is no such function" };
    }
  };

  const call = (item: Json, handOver: HandOver) => {
    const callId = textOf(item.call_id);
    if (item.type !== "function_call" || callId === "" || seen.has(callId)) return;
    seen.add(callId);
    // After the end nothing more leaves, and it is only known whether an order was lost.
    if (closing !== null && handOver.lost) {
      if (item.name === "send") unsent.set(handOver, textOf(parsed(textOf(item.arguments)).text));
      return;
    }
    const was = thinks();
    running += 1;
    headMoved(was);
    void run(textOf(item.name), parsed(textOf(item.arguments)), callId, handOver)
      .catch(() => ({ error: "it broke, and nothing says whether it was done" }))
      .then((output) => {
        send({
          type: "response.item.create",
          item: { type: "function_call_output", call_id: callId, output },
        });
        const before = thinks();
        running -= 1;
        // Every function's result first, then the head goes on once.
        if (running > 0) return headMoved(before);
        if (gone || leaving) return headMoved(before);
        goOn(handOver);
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
    answeredAt = null;
    if (line !== null) talkedOver = true;
    heardByThen = askedAloud;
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

  /** The Mate has said something to the order by itself: OpenAI's own word of it is one too many. */
  const takesUp = (handOver: HandOver) => {
    if (handOver.takenUp || closing !== null) return;
    handOver.takenUp = true;
    counted.takenUp += 1;
    const content = BEING_HANDED_OVER[czech ? "cs" : "en"];
    send({ type: "session.thinking.append", delegation_id: null, content });
  };

  const mateSays = (delta: string) => {
    if (delta === "") return;
    if (delta.trim() !== "") {
      const now = clock.now();
      answeredAt ??= now;
      if (latest !== null) {
        latest.answeredAt ??= now;
        if (now - latest.at < SAYS_IT_ITSELF_MS) takesUp(latest);
      }
    }
    if (line === null) {
      if (delta.trim() === "") return;
      lines += 1;
      line = { id: `said-${lines}`, text: "" };
      askedAloud = hands.asked();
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
        if (connectedMs === null) {
          connectedMs = clock.now() - born;
          // Two things at once are told as one: what waits comes after the greeting.
          toldAt = clock.now();
          const content = GREET[czech ? "cs" : "en"];
          send({ type: "session.commentary.append", delegation_id: null, content });
        }
        return on({ kind: "connected" });
      case "session.output_transcript.delta":
        return mateSays(textOf(event.delta));
      case "session.input_transcript.delta":
        return personSays(event);
      case "session.delegation.created": {
        counted.handOvers += 1;
        const handOver = handedOver(numberOf(event.offset_ms) ?? lastWord());
        handOvers.set(textOf(jsonOf(event.delegation).id), handOver);
        // Often no more than their goodbye: the head's answer still tells.
        handOver.lost = closing !== null;
        if (closing === null) {
          latest = handOver;
          if (answeredAt !== null) takesUp(latest);
        }
        const was = thinks();
        asks(handOver);
        return headMoved(was);
      }
      case "response.event": {
        const inner = jsonOf(event.event);
        const handOver = handOvers.get(textOf(event.delegation_id)) ?? latest;
        if (inner.type === "response.output_item.done")
          return handOver === null && closing !== null
            ? undefined
            : call(jsonOf(inner.item), handOver ?? (latest = handedOver(lastWord())));
        if (
          inner.type === "response.completed" ||
          inner.type === "response.failed" ||
          inner.type === "response.incomplete"
        ) {
          const usage = jsonOf(jsonOf(inner.response).usage);
          counted.tokensIn += numberOf(usage.input_tokens) ?? 0;
          counted.tokensCached += numberOf(jsonOf(usage.input_tokens_details).cached_tokens) ?? 0;
          counted.tokensOut += numberOf(usage.output_tokens) ?? 0;
          const was = thinks();
          answered(handOver);
          // What it had asked for by then is still done, and it goes on after it.
          if (inner.type !== "response.completed" && running === 0 && handOver?.lost !== true)
            notHandedOver(handOver);
          headMoved(was);
        }
        return;
      }
      case "error": {
        const { code, param, message } = jsonOf(event.error);
        const why = endingOf(textOf(code));
        error = {
          code: textOf(code).slice(0, 100),
          ...(typeof param === "string" ? { param: param.slice(0, 200) } : {}),
          // Of a command it refused, the message may hold the words that were in it.
          ...(why === null ? {} : { message: textOf(message).slice(0, 400) }),
        };
        if (why === null) return;
        gone = true;
        return end(why);
      }
      case "session.usage.updated":
        seconds = numberOf(jsonOf(event.usage).seconds) ?? seconds;
        return;
      case "session.closed":
        seconds = numberOf(jsonOf(event.usage).seconds) ?? seconds;
        gone = true;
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

  const finish = async (): Promise<boolean> => {
    stopTimers();
    // Turned back, and nothing came of it yet.
    if (net === "armed" && latest !== null) unsent.set(latest, null);
    // Begins only once `closing` stands: what finishes meanwhile knows it by that.
    await Promise.resolve();
    if (!gone && thinks())
      await Promise.race([
        new Promise<void>((resolve) => {
          through = resolve;
        }),
        pause(FINISHES_MS),
      ]);
    gone = true;
    over = true;
    stopTimers();
    send({ type: "session.close" });
    await Promise.race([whenClosed, pause(2000)]);
    // One on its way out of the box still tells what became of it.
    await sending;
    const isLost = ([handOver, text]: readonly [HandOver, string | null]) =>
      (!handOver.lost || isNew(handOver)) &&
      !(text !== null && went.some((order) => sameWords(order.text, text)));
    return (
      [...unsent].some(isLost) ||
      [...open].some((handOver) => !handOver.done && !handOver.looked && isNew(handOver))
    );
  };

  return {
    receive: (raw) => {
      const event = parsed(raw);
      // Let go, it is only waited for to say that it closed.
      if (!gone || event.type === "session.closed") hear(event);
    },
    heard: (mateAudible) => {
      if (audible === mateAudible) return;
      if (mateAudible) firstSoundMs ??= clock.now() - born;
      audible = mateAudible;
      mateGoesOn();
      if (!audible) flush();
    },
    tell: (item) => {
      if (over || closing !== null) return;
      if (item.step) {
        step = item;
        flush();
        return;
      }
      if (item.over) {
        step = null;
        stepKnown = null;
      }
      // The work's end says it all: what was said along the way is not told beside it.
      if (item.over || (item.kind === "say" && !item.passing))
        news = news.filter(({ passing }) => !passing);
      // Answered on the screen before it was said, a question is not asked any more.
      if (item.settled !== undefined) news = news.filter(({ waits }) => waits !== item.settled);
      // Of two things said along the way only the newer one is told, the older one is known.
      const older = item.passing && news.some(({ kind, passing }) => passing && kind === "say");
      if (older) news = news.map((each) => (each.passing ? { ...each, kind: "know" } : each));
      news.push({ ...item, kind: older ? "say" : item.kind, at: clock.now() });
      flush();
    },
    lost: () => {
      gone = true;
      closed();
    },
    close: () => (closing ??= finish()),
    counts: () => ({
      ...counted,
      connectedMs,
      firstSoundMs,
      seconds,
      orders: lefts.map(({ handOver: { wordAt, answeredAt: wordTo }, calledAt, at }) => {
        const since = (then: number | null) =>
          then === null || wordAt === -Infinity ? null : Math.max(0, Math.round(then - wordAt));
        return { wordMs: since(wordTo), callMs: since(calledAt), bubbleMs: since(at) };
      }),
      ...(error === undefined ? {} : { error }),
    }),
  };
}
