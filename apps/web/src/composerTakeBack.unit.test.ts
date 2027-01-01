import { afterEach, beforeEach, expect, it } from "vite-plus/test";

import { takeBackPresses, type TakeBackPress } from "./composerTakeBack";
import { takenBackIn } from "./composerWordsBack";
import type { WordsTaken } from "./composerWordsKept";
import { closeAccountLifetime, openAccountLifetime } from "./zerops/accountLifetime";

const key = "mate:take-back";
const message = { messageId: "m1", runId: "r1", itemId: "r1/i/1" };
const windowBefore = Object.getOwnPropertyDescriptor(globalThis, "window");
let full = false;

beforeEach(() => {
  const values = new Map<string, string>();
  full = false;
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: Object.assign(new EventTarget(), {
      CustomEvent,
      localStorage: {
        getItem: (name: string) => values.get(name) ?? null,
        removeItem: (name: string) => void values.delete(name),
        setItem: (name: string, value: string) => {
          if (full) throw new Error("full");
          values.set(name, value);
        },
      },
    }),
  });
  openAccountLifetime("take-back");
});
afterEach(async () => {
  await closeAccountLifetime();
  if (windowBefore) Object.defineProperty(globalThis, "window", windowBefore);
  else Reflect.deleteProperty(globalThis, "window");
});
const reload = async () => {
  await closeAccountLifetime();
  openAccountLifetime("take-back");
};
const turn = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

/** The Mate: one take per message, and each ask's first answer again for the same id. */
const mate = () => {
  const receipts = new Map<string, WordsTaken>();
  const taken = new Set<string>();
  const asked: string[] = [];
  const decide = ({ commandId, messageId }: TakeBackPress): WordsTaken => {
    asked.push(commandId);
    const said = receipts.get(commandId) ?? (taken.has(messageId) ? "refused" : "taken");
    receipts.set(commandId, said);
    taken.add(messageId);
    return said;
  };
  return {
    asked,
    answers: async (press: TakeBackPress) => decide(press),
    /** It takes the words, and its answer never arrives. */
    silent: (press: TakeBackPress) => {
      decide(press);
      return new Promise<WordsTaken>(() => {});
    },
    /** Another device took them. */
    takenElsewhere: () => taken.add(message.messageId),
  };
};
/** What one window brings to its box of the presses it finds. */
const settled = async (
  page: ReturnType<typeof takeBackPresses>,
  ask: (press: TakeBackPress) => Promise<WordsTaken>,
) => {
  const brought: string[] = [];
  page.settle(key, ask, (id) => brought.push(id));
  await turn();
  return brought;
};

// witness: apps/web/src/composerTakeBack.ts | if (!keep(key, [...read(key), press])) unstored.add(press.commandId); → unstored.add(press.commandId);
it("TB-RELOAD: A page reloaded before the Mate's answer asks under the same id what became of the message and brings its words once; breaks: the Mate gave the words away and they vanish with the page", async () => {
  const { asked, silent, answers } = mate();
  void takeBackPresses().press(key, message, silent);
  await reload();
  const page = takeBackPresses();
  expect(takenBackIn(key).delete("m1")).toBe(false);
  expect(await settled(page, answers)).toEqual(["m1"]);
  expect(takenBackIn(key).delete("m1")).toBe(true);
  expect(new Set(asked).size).toBe(1);
  expect(await settled(page, answers)).toEqual([]);
  await reload();
  expect(await settled(takeBackPresses(), answers)).toEqual([]);
  expect(asked).toHaveLength(2);
});

// witness: apps/web/src/composerTakeBack.ts | if (!current()) return "unanswered"; → void current;
it("TB-LATE: An answer that arrives after the page closed settles nothing, and the next page brings the words once; breaks: the closed page forgets the press, and nobody has the words", async () => {
  const { answers } = mate();
  let arrive = () => {};
  const late = takeBackPresses().press(key, message, async (press) => {
    const said = await answers(press);
    await new Promise<void>((resolve) => (arrive = resolve));
    return said;
  });
  await turn();
  await reload();
  arrive();
  expect(await late).toBe("unanswered");
  expect(takenBackIn(key).delete("m1")).toBe(false);
  expect(await settled(takeBackPresses(), answers)).toEqual(["m1"]);
});

// witness: apps/web/src/composerTakeBack.ts | if (said !== "taken" || !first) return "refused"; → if (!first) return "refused";
it("TB-REFUSED: A take the Mate refuses brings nothing and is forgotten, also when a reload hears the refusal; breaks: another device's words come into this box too", async () => {
  const { asked, answers, silent, takenElsewhere } = mate();
  takenElsewhere();
  const page = takeBackPresses();
  expect(await page.press(key, message, answers)).toBe("refused");
  expect(await settled(page, answers)).toEqual([]);
  expect(asked).toHaveLength(1);
  void page.press(key, message, silent);
  await reload();
  expect(await settled(takeBackPresses(), answers)).toEqual([]);
  expect(await settled(takeBackPresses(), answers)).toEqual([]);
  expect(asked).toHaveLength(3);
  expect(takenBackIn(key).delete("m1")).toBe(false);
});

// witness: apps/web/src/composerTakeBack.ts | if (held.every(others)) return unstored.delete(commandId); → if (held.every(others)) return true;
it("TB-TWO-WINDOWS: Of two windows that ask about one press only the first to hear has the words, and a window open before the press never asks; breaks: the same words stand in two boxes", async () => {
  const { asked, answers, silent } = mate();
  const open = takeBackPresses();
  expect(await settled(open, answers)).toEqual([]);
  void takeBackPresses().press(key, message, silent);
  const [one, two] = [takeBackPresses(), takeBackPresses()];
  const brought = await Promise.all([settled(one, answers), settled(two, answers)]);
  expect(brought.flat()).toEqual(["m1"]);
  expect(await settled(open, answers)).toEqual([]);
  expect(asked).toHaveLength(3);
});

// witness: apps/web/src/composerTakeBack.ts | if (said === "unanswered") return said; →
it("E4.4: A take with no answer stays remembered and is asked again under its own id, by the page or by the next press, and a browser with no room brings the words all the same; breaks: a dropped connection loses the words, or a second press reads as another device's", async () => {
  const { asked, answers, silent } = mate();
  const page = takeBackPresses();
  const dropped = async (press: TakeBackPress) => {
    void silent(press);
    throw new Error("the connection closed");
  };
  const first = page.press(key, message, dropped);
  // The conversation moved while the ask was still out.
  const brought = settled(page, dropped);
  expect(await first).toBe("unanswered");
  expect(await brought).toEqual([]);
  expect(await page.press(key, message, answers)).toBe("taken");
  expect(asked).toHaveLength(3);
  expect(new Set(asked).size).toBe(1);

  full = true;
  const other = { messageId: "m2", runId: "r2", itemId: "r2/i/1" };
  expect(await page.press(key, other, answers)).toBe("taken");
});
