import { describe, expect, it } from "vite-plus/test";

import type { CallMessage } from "./call.logic";
import { handClock } from "./callClock.testing";
import { type CallBox, type CallConversation, callHands } from "./callHands";
import type { WorkMessage, WorkNow, WorkRun, WorkWait } from "./callWork";

const AT_REST: WorkNow = {
  messages: [],
  run: null,
  openedBy: null,
  paused: null,
  doing: null,
  waits: null,
};
const RUNS: WorkRun = {
  id: "run-1",
  card: "card-1",
  on: true,
  since: null,
  end: null,
  answerId: null,
};
const QUESTION: Extract<WorkWait, { kind: "question" }> = {
  kind: "question",
  id: "request-1",
  questionId: "0",
  text: "Kam to mám dát?",
  choices: [
    { label: "Nahoru.", value: "top" },
    { label: "Dolů", value: "bottom" },
  ],
  allowText: false,
};

/** A conversation and its box; a message sent shows in it as `placed`. */
function page({
  work = AT_REST,
  inBox = "",
  placed = {},
  box = {},
}: {
  work?: WorkNow;
  inBox?: string;
  placed?: Partial<WorkMessage>;
  box?: Partial<CallBox>;
} = {}) {
  const held = { words: inBox, work };
  const did: string[] = [];
  const shown: CallMessage[] = [];
  const arrives = (text: string, id: string) => {
    const message = { id, by: "person", text, closed: true, fromCall: true } as const;
    held.work = {
      ...held.work,
      messages: [...held.work.messages, { ...message, card: "card-1", heldBy: null, ...placed }],
    };
  };
  const conversation: CallConversation = {
    now: () => held.work,
    post: async (text, id) => {
      did.push(`post ${text}`);
      arrives(text, id);
      return true;
    },
    withdraw: async (run) => {
      did.push(`withdraw ${run}`);
      return true;
    },
    stop: async () => {
      did.push("stop");
      return true;
    },
    answer: async (_question, value) => {
      did.push(`answer ${value}`);
      return true;
    },
  };
  const { clock, pass } = handClock();
  const hands = callHands({
    clock,
    box: {
      read: () => held.words,
      write: (text) => {
        held.words = text;
      },
      send: async (text, id) => {
        did.push(`send ${text}`);
        held.words = "";
        arrives(text, id);
        return { kind: "sent" };
      },
      ...box,
    },
    conversation: () => conversation,
    shows: (message) => shown.push(message),
  });
  /** What a hand answered, once the clock let it. */
  const done = async <T>(answer: Promise<T>): Promise<T> => {
    await pass(12_000);
    return answer;
  };
  return { hands, held, did, shown, pass, done };
}

describe("what a call does in its conversation", () => {
  // witness: apps/web/src/zerops/voice/call/callHands.ts | await pause(STANDS_MS); →
  it("VCH-SEEN: The words stand in the box before they go, and it says what the work made of them", async () => {
    const { hands, held, did, done, pass } = page();
    const answer = hands.send(" Zmenši nadpis. ", "a");
    await pass(500);
    expect(held.words).toBe("Zmenši nadpis.");
    expect(did).toEqual([]);
    expect(await done(answer)).toEqual({ sent: true, goes: "starts now" });
    expect(did).toEqual(["send Zmenši nadpis."]);
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (theirs) { → if (false) {
  it("VCH-THEIRS: What the person wrote in the box stays there, and the call's message goes past it", async () => {
    const { hands, held, did, done } = page({ inBox: "rozepsané" });
    expect(await done(hands.send("Zmenši nadpis.", "a"))).toMatchObject({ sent: true });
    expect(did).toEqual(["post Zmenši nadpis."]);
    expect(held.words).toBe("rozepsané");
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (!ownInBox()) { → if (false) {
  it("VCH-CHANGED: Words the person changed before they went are theirs to send", async () => {
    const { hands, held, did, done, pass } = page();
    const answer = hands.send("Zmenši nadpis.", "a");
    await pass(300);
    held.words = "Zmenši nadpis i tlačítko.";
    expect(await done(answer)).toMatchObject({ sent: false });
    expect(did).toEqual([]);
    expect(held.words).toBe("Zmenši nadpis i tlačítko.");
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | { sent: "unknown" } → { sent: false, why: "" }
  it("VCH-UNKNOWN: With no word of what became of a message, it never says it did not go", async () => {
    const { hands, done } = page({ box: { send: () => new Promise(() => undefined) } });
    expect(await done(hands.send("Zmenši nadpis.", "a"))).toEqual({ sent: "unknown" });
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (message.heldBy !== null) { → if (false) {
  it("VCH-TAKENBACK: A message still waiting is taken back alone; one that began the work stops it; one in a running work stops nothing", async () => {
    const waits = page({
      work: { ...AT_REST, run: RUNS },
      placed: { card: null, heldBy: "run-2" },
    });
    expect(await waits.done(waits.hands.send("Zmenši nadpis.", "a"))).toEqual({
      sent: true,
      goes: "after the running work",
    });
    expect(await waits.done(waits.hands.stop("last"))).toEqual({
      stopped: true,
      was: "nothing had begun",
    });
    expect(waits.did).toContain("withdraw run-2");

    const began = page();
    await began.done(began.hands.send("Zmenši nadpis.", "a"));
    began.held.work = { ...began.held.work, run: RUNS, openedBy: "call-a" };
    expect(await began.done(began.hands.stop("last"))).toMatchObject({ stopped: true });
    expect(began.did).toContain("stop");

    const joined = page({ work: { ...AT_REST, run: RUNS, openedBy: "earlier" } });
    expect(await joined.done(joined.hands.send("Zmenši nadpis.", "a"))).toEqual({
      sent: true,
      goes: "into the running work",
    });
    expect(await joined.done(joined.hands.stop("last"))).toMatchObject({ stopped: false });
    expect(joined.did).not.toContain("stop");
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | plain(label) === plain(words) → label === words
  it("VCH-ANSWERS: A choice said in other letters is that choice, and words that are none are asked again", async () => {
    const { hands, did, done } = page({ work: { ...AT_REST, waits: QUESTION } });
    expect(await done(hands.answer("dolu"))).toEqual({ answered: true });
    expect(did).toEqual(["answer bottom"]);
    expect(await done(hands.answer("doprostřed"))).toEqual({
      answered: false,
      why: "only one of these: Nahoru. / Dolů",
    });
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (waits.kind === "press") → if (false)
  it("VCH-PRESS: What needs a press is never answered by voice", async () => {
    const { hands, did, done } = page({
      work: { ...AT_REST, waits: { kind: "press", id: "request-1", words: "Smazat databázi" } },
    });
    expect(await done(hands.answer("ano"))).toEqual({ answered: false, why: "this needs a press" });
    expect(did).toEqual([]);
  });
});
