import { describe, expect, it } from "vite-plus/test";

import type { ComposerSendOutcome } from "~/hooks/useComposerSendRequests";

import type { CallMessage } from "./call.logic";
import { handClock } from "./callClock.testing";
import type { CallNews } from "./callEngine";
import { type CallBox, type CallConversation, callHands } from "./callHands";
import type { WorkMessage, WorkNow, WorkRun, WorkWait } from "./callWork";

const AT_REST: WorkNow = {
  messages: [],
  runs: [],
  paused: null,
  waits: null,
};
const RUNS: WorkRun = {
  id: "run-1",
  card: "card-1",
  ordinal: 1,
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

/** They said nothing more. */
const FINISHED = () => null;
const WENT_ON = { sent: false, why: "he went on speaking", he_said_since: "a tlačítko" } as const;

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
  const shown: Array<CallMessage | null> = [];
  const told: CallNews[] = [];
  const arrives = (text: string, id: string) => {
    const message = { id, by: "person", text, closed: true, fromCall: true } as const;
    held.work = {
      ...held.work,
      messages: [...held.work.messages, { ...message, card: "card-1", heldBy: null, ...placed }],
    };
  };
  const conversation: CallConversation = {
    now: () => held.work,
  };
  const { clock, pass } = handClock();
  const hands = callHands({
    clock,
    czech: false,
    tell: (news) => told.push(news),
    box: {
      stop: async () => {
        did.push("stop");
        held.work = { ...held.work, runs: held.work.runs.map((run) => ({ ...run, on: false })) };
        return true;
      },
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
      sendPast: (text, id) => {
        did.push(`past ${text}`);
        arrives(text, id);
        return { id, outcome: Promise.resolve({ kind: "sent" }) };
      },
      holds: () => false,
      waits: () => false,
      taken: () => false,
      bare: () => true,
      stuck: () => false,
      answer: async (_question, value) => {
        did.push(`answer ${value}`);
        return true;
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
  return { hands, held, did, shown, told, pass, done };
}

describe("what a call does in its conversation", () => {
  // witness: apps/web/src/zerops/voice/call/callHands.ts | await pause(STANDS_MS); →
  it("VCH-SEEN: The words stand in the box before they go, and it says what the work made of them", async () => {
    const { hands, held, did, done, pass } = page();
    const answer = hands.send(" Zmenši nadpis. ", "a", FINISHED);
    await pass(500);
    expect(held.words).toBe("Zmenši nadpis.");
    expect(did).toEqual([]);
    expect(await done(answer)).toEqual({ sent: true, goes: "starts now" });
    expect(did).toEqual(["send Zmenši nadpis."]);
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | (again === null && !stands("")) → false
  it("VCH-THEIRS: Whatever the person has in the box stays there untouched, and the call's message goes past it; breaks: a draft, or a picture waiting in it, leaves with an order", async () => {
    for (const has of [{ inBox: "rozepsané" }, { box: { bare: () => false } }]) {
      const { hands, held, did, done } = page(has);
      expect(await done(hands.send("Zmenši nadpis.", "a", FINISHED))).toMatchObject({ sent: true });
      expect(did).toEqual(["past Zmenši nadpis."]);
      expect(held.words).toBe(has.inBox ?? "");
    }
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (!stands(mine)) { → if (false) {
  it("VCH-CHANGED: Words the person changed before they went are theirs to send", async () => {
    const { hands, held, did, done, pass } = page();
    const answer = hands.send("Zmenši nadpis.", "a", FINISHED);
    await pass(300);
    held.words = "Zmenši nadpis i tlačítko.";
    expect(await done(answer)).toMatchObject({ sent: false });
    expect(did).toEqual([]);
    expect(held.words).toBe("Zmenši nadpis i tlačítko.");
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | { sent: "unknown" } → { sent: false, why: "" }
  it("VCH-UNKNOWN: With no word of what became of a message, it never says it did not go", async () => {
    let went: (outcome: { readonly kind: "sent" }) => void = () => undefined;
    const { hands, done, pass, told } = page({
      box: {
        send: () =>
          new Promise((resolve) => {
            went = resolve;
          }),
      },
    });
    expect(await done(hands.send("Zmenši nadpis.", "a", FINISHED))).toEqual({ sent: "unknown" });
    went({ kind: "sent" });
    await pass();
    expect(told).toEqual([{ kind: "know", text: "That request did leave after all." }]);
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (over()) return { stopped: false, why: "nothing runs" }; →
  it("VCH-STOPS: Stop stops the running work, and with none running it says so", async () => {
    const { hands, did, done } = page({ work: { ...AT_REST, runs: [RUNS] } });
    expect(await done(hands.stop())).toEqual({
      stopped: true,
      was: "stopped; what was already changed stays",
    });
    expect(await done(hands.stop())).toEqual({ stopped: false, why: "nothing runs" });
    expect(did).toEqual(["stop"]);
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | sameWords(label, words) → label === words
  it("VCH-ANSWERS: A choice said without its stop or in capitals is that choice, and words that are none are asked again", async () => {
    const { hands, did, done } = page({ work: { ...AT_REST, waits: QUESTION } });
    expect(await done(hands.answer(null, "DOLŮ."))).toEqual({ answered: true });
    expect(await done(hands.answer(1, null))).toEqual({ answered: true });
    expect(did).toEqual(["answer bottom", "answer top"]);
    expect(await done(hands.answer(null, "doprostřed"))).toEqual({
      answered: false,
      why: "only one of these: Kam to mám dát? (1 Nahoru. / 2 Dolů)",
    });
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | .replace(/[.!?,…]+(?=\s|$)/gu, "") → .replace(/[.!?,…]+/gu, "")
  it("VCH-OTHERVALUE: A value heard differently from the one shown is never taken for it, and a number beside other words is asked again; breaks: 15 seconds are set where 1.5 was the choice", async () => {
    const asks = (...labels: string[]): WorkNow => ({
      ...AT_REST,
      waits: { ...QUESTION, choices: labels.map((label) => ({ label, value: label })) },
    });
    for (const [label, heard] of [
      ["1.5 seconds", "15 seconds"],
      ["1,5 s", "15 s"],
      ["-5", "5"],
      ["it's", "its"],
      ["dál", "dal"],
    ] as const) {
      const { hands, did, done } = page({ work: asks(label, "Later") });
      expect(await done(hands.answer(null, heard))).toMatchObject({ answered: false });
      expect(await done(hands.answer(1, heard))).toMatchObject({ answered: false });
      expect(did).toEqual([]);
      expect(await done(hands.answer(1, `"${label}."`))).toEqual({ answered: true });
      expect(did).toEqual([`answer ${label}`]);
    }
    const alike = page({ work: asks("Yes", "yes.") });
    expect(await alike.done(alike.hands.answer(null, "yes"))).toMatchObject({ answered: false });
    expect(await alike.done(alike.hands.answer(2, "yes"))).toEqual({ answered: true });
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | { answered: false, why: "this needs a press" } → { answered: true }
  it("VCH-PRESS: What needs a press is never answered by voice", async () => {
    const { hands, did, done } = page({
      work: { ...AT_REST, waits: { kind: "press", id: "request-1", words: "Smazat databázi" } },
    });
    expect(await done(hands.answer(null, "ano"))).toEqual({
      answered: false,
      why: "this needs a press",
    });
    expect(did).toEqual([]);
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (meanwhile !== null) { → if (false) {
  it("VCH-MEANWHILE: Words said while the order stood in the box take it out again", async () => {
    const { hands, held, did, shown, done } = page();
    const asked = [null, async () => WENT_ON];
    expect(await done(hands.send("Zmenši nadpis.", "a", () => asked.shift() ?? null))).toEqual(
      WENT_ON,
    );
    expect(did).toEqual([]);
    expect(held.words).toBe("");
    expect(shown.at(-1)).toBeNull();
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (box.taken() || box.holds(text) → if (box.holds(text)
  it("VCH-BOARDBOX: While the box holds a task for the Board, an order goes past it as an ordinary message and nothing is written there; breaks: a spoken order lands on the Board, or in the task being written", async () => {
    let taken = true;
    const { hands, held, did, shown, done, pass } = page({ box: { taken: () => taken } });
    expect(await done(hands.send("Zmenši nadpis.", "a", FINISHED))).toMatchObject({ sent: true });
    expect(shown).not.toContainEqual(expect.objectContaining({ phase: "written" }));
    // The box turned to the Board while the words stood in it.
    taken = false;
    const turning = hands.send("Zvětši patičku.", "b", FINISHED);
    await pass(300);
    taken = true;
    expect(await done(turning)).toMatchObject({ sent: true });
    expect(held.words).toBe("");
    expect(did).toEqual(["past Zmenši nadpis.", "past Zvětši patičku."]);
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | sameWords(written, text) ? written : null → sameWords(written, text) ? null : null
  it("VCH-AGAIN: An order refused in the box and asked for again goes from there once, and words said meanwhile leave it standing; breaks: a refused order is sent twice, or lost", async () => {
    let refused = true;
    const { hands, held, did, done } = page({
      box: {
        send: async (text) => {
          did.push(`send ${text}`);
          if (refused) return { kind: "waits", why: "Signed out." };
          held.words = "";
          return { kind: "sent" };
        },
      },
    });
    expect(await done(hands.send("Zmenši nadpis.", "a", FINISHED))).toEqual({
      sent: false,
      why: "Signed out. The words stay in the box.",
    });
    const asked = [null, async () => WENT_ON];
    expect(await done(hands.send("zmenši nadpis", "b", () => asked.shift() ?? null))).toEqual(
      WENT_ON,
    );
    expect(held.words).toBe("Zmenši nadpis.");
    refused = false;
    expect(await done(hands.send("zmenši nadpis", "c", FINISHED))).toMatchObject({ sent: true });
    expect(did).toEqual(["send Zmenši nadpis.", "send Zmenši nadpis."]);
    expect(held.words).toBe("");
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (!box.waits(message.id)) return UNKNOWN; → return UNKNOWN;
  it("VCH-WAITSTURN: An order past their unfinished words that must wait is said to wait, and refused it is told once with its reason", async () => {
    let settle: (outcome: ComposerSendOutcome) => void = () => undefined;
    let stuck = false;
    let refused = false;
    const { hands, held, did, done, pass, told } = page({
      inBox: "rozepsané",
      box: {
        sendPast: (text, id) => {
          did.push(`past ${text}`);
          return { id, outcome: new Promise((resolve) => (settle = resolve)) };
        },
        waits: () => true,
        stuck: () => stuck,
        holds: () => refused,
      },
    });
    expect(await done(hands.send("Zmenši nadpis.", "a", FINISHED))).toMatchObject({
      sent: "waits",
    });
    stuck = true;
    expect(await done(hands.send("Zvětši patičku.", "b", FINISHED))).toMatchObject({
      sent: "waits",
      note: expect.stringContaining("behind a message that was refused"),
    });
    refused = true;
    settle({ kind: "waits", why: "The agent is signed out." });
    await pass();
    expect(told).toEqual([
      {
        kind: "say",
        text: "That request did not leave after all. The agent is signed out. It stands in the chat as a message; they can send it again there. Tell them in one sentence.",
      },
    ]);
    expect(did).toEqual(["past Zmenši nadpis.", "past Zvětši patičku."]);
    expect(held.words).toBe("rozepsané");
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (asked !== null && asked !== waits.id) { → if (false) {
  it("VCH-OTHERQUESTION: An answer to one question never lands on the next", async () => {
    const { hands, did, done } = page({ work: { ...AT_REST, waits: QUESTION } });
    hands.told("request-0");
    expect(await done(hands.answer(1, null))).toEqual({
      answered: false,
      why: "another question waits now: Kam to mám dát? (1 Nahoru. / 2 Dolů)",
    });
    expect(did).toEqual([]);
    expect(await done(hands.answer(1, null))).toEqual({ answered: true });
  });
});
