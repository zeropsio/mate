import { describe, expect, it } from "vite-plus/test";

import { INLINE_PICTURE_PLACEHOLDER } from "~/lib/composerPictures";

import type { CallMessage } from "./call.logic";
import { handClock } from "./callClock.testing";
import type { CallNews } from "./callEngine";
import { type CallBox, type CallConversation, callHands } from "./callHands";
import type { WorkMessage, WorkNow, WorkRun, WorkWait } from "./callWork";

const AT_REST: WorkNow = {
  messages: [],
  runs: [],
  paused: null,
  doing: null,
  waits: null,
};
const RUNS: WorkRun = {
  id: "run-1",
  card: "card-1",
  ordinal: 1,
  openedBy: "earlier",
  on: true,
  goesOnAs: null,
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
      messages: [
        ...held.work.messages,
        { ...message, card: "card-1", heldBy: null, movedBehind: false, ...placed },
      ],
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
    stopWork: async (run) => {
      did.push(`stop ${run}`);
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
    czech: false,
    tell: (news) => told.push(news),
    box: {
      stop: async () => {
        did.push("stop everything");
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

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (!wordless(held)) { → if (false) {
  it("VCH-THEIRS: What the person wrote in the box stays there, and the call's message goes past it", async () => {
    const { hands, held, did, done } = page({ inBox: "rozepsané" });
    expect(await done(hands.send("Zmenši nadpis.", "a", FINISHED))).toMatchObject({ sent: true });
    expect(did).toEqual(["post Zmenši nadpis."]);
    expect(held.words).toBe("rozepsané");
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

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (message.heldBy !== null) return → if (false) return
  it("VCH-TAKENBACK: A message still waiting is taken back alone; one that began the work stops it; one in a running work stops nothing", async () => {
    const waits = page({
      work: { ...AT_REST, runs: [RUNS] },
      placed: { card: null, heldBy: "run-2" },
    });
    expect(await waits.done(waits.hands.send("Zmenši nadpis.", "a", FINISHED))).toEqual({
      sent: true,
      goes: "after the running work",
    });
    expect(await waits.done(waits.hands.stop("last"))).toEqual({
      stopped: true,
      was: "nothing had begun",
    });
    expect(waits.did).toContain("withdraw run-2");

    const began = page();
    await began.done(began.hands.send("Zmenši nadpis.", "a", FINISHED));
    began.held.work = { ...began.held.work, runs: [{ ...RUNS, openedBy: "call-a" }] };
    expect(await began.done(began.hands.stop("last"))).toEqual({
      stopped: true,
      was: "stopping, it takes a moment",
    });
    expect(began.did).toContain("stop run-1");

    const joined = page({ work: { ...AT_REST, runs: [RUNS] } });
    expect(await joined.done(joined.hands.send("Zmenši nadpis.", "a", FINISHED))).toEqual({
      sent: true,
      goes: "into the running work",
    });
    expect(await joined.done(joined.hands.stop("last"))).toMatchObject({ stopped: false });
    expect(joined.did.join()).not.toContain("stop");
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | !known.has(each.id) && → true &&
  it("VCH-ITSOWN: A message that began a run of its own beside an earlier one stops that run alone, across a restart too, and an ended one stops nothing", async () => {
    const over: WorkRun = { ...RUNS, id: "run-0", on: false, openedBy: "call-a" };
    const { hands, held, did, done } = page({ work: { ...AT_REST, runs: [over] } });
    await done(hands.send("Zmenši nadpis.", "a", FINISHED));
    held.work = { ...held.work, runs: [over, { ...RUNS, on: false, openedBy: "call-a" }] };
    expect(await done(hands.stop("last"))).toEqual({ stopped: false, why: "it is already done" });
    held.work = {
      ...held.work,
      runs: [
        over,
        { ...RUNS, on: true, goesOnAs: "run-2", openedBy: "call-a" },
        { ...RUNS, id: "run-2", openedBy: null },
      ],
    };
    expect(await done(hands.stop("last"))).toMatchObject({ stopped: true });
    expect(did.at(-1)).toBe("stop run-2");
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (written !== mine) return → if (false) return
  it("VCH-OUTOFBOX: Taken back while it still stands in the box, a message never leaves", async () => {
    const { hands, held, did, done, pass } = page();
    const answer = hands.send("Zmenši nadpis.", "a", FINISHED);
    await pass(300);
    expect(await hands.stop("last")).toEqual({ stopped: true, was: "nothing had left" });
    expect(await done(answer)).toEqual({ sent: false, why: "he took it back" });
    expect(did).toEqual([]);
    expect(held.words).toBe("");
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | plain(label) === plain(words) → label === words
  it("VCH-ANSWERS: A choice said in other letters is that choice, and words that are none are asked again", async () => {
    const { hands, did, done } = page({ work: { ...AT_REST, waits: QUESTION } });
    expect(await done(hands.answer(null, "dolu"))).toEqual({ answered: true });
    expect(await done(hands.answer(1, null))).toEqual({ answered: true });
    expect(did).toEqual(["answer bottom", "answer top"]);
    expect(await done(hands.answer(null, "doprostřed"))).toEqual({
      answered: false,
      why: "only one of these: Kam to mám dát? (1 Nahoru. / 2 Dolů)",
    });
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
    const { hands, held, did, shown, done } = page({ inBox: INLINE_PICTURE_PLACEHOLDER });
    const asked = [null, async () => WENT_ON];
    expect(await done(hands.send("Zmenši nadpis.", "a", () => asked.shift() ?? null))).toEqual(
      WENT_ON,
    );
    expect(did).toEqual([]);
    expect(held.words).toBe(INLINE_PICTURE_PLACEHOLDER);
    expect(shown.at(-1)).toBeNull();
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | held.replace(PLACES, "") === "" → held === ""
  it("VCH-PICTURES: Pictures waiting in the box go with the call's words", async () => {
    const { hands, did, done } = page({ inBox: INLINE_PICTURE_PLACEHOLDER });
    await done(hands.send("Udělej to takhle.", "a", FINISHED));
    expect(did).toEqual([`send ${INLINE_PICTURE_PLACEHOLDER}\nUdělej to takhle.`]);
  });

  // witness: apps/web/src/zerops/voice/call/callHands.ts | if (left !== null && stands(left) && plain(left.text) === plain(text)) box.write(left.before); →
  it("VCH-LEFT: Words left in the box are its person's to send; asked to send them, they go once", async () => {
    const { hands, held, did, done } = page();
    expect(await done(hands.leave("Zmenši nadpis."))).toMatchObject({ in_box: true });
    expect(held.words).toBe("Zmenši nadpis.");
    expect(did).toEqual([]);
    await done(hands.send("Zmenši nadpis.", "a", FINISHED));
    expect(did).toEqual(["send Zmenši nadpis."]);
    expect(held.words).toBe("");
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
