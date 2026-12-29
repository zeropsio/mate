import { expect, it } from "vite-plus/test";

import {
  accountStorageKeyOf,
  closeAccountLifetime,
  openAccountLifetime,
} from "./accountLifetime.ts";
import {
  conversationHas,
  dropHeldWords,
  heldWordsAfterReload,
  heldWordsGoing,
  heldWordsStep,
  holdMateWords,
  mateUnlisted,
  useHeldWords,
} from "./heldWords.ts";
import type { HeldWords } from "./draftStorage.ts";

const words = (name: string, text: string) => ({
  projectId: `p-${name}`,
  name,
  threadId: `thread-${name}`,
  text,
});
const held: HeldWords = { ...words("Una", "For Una"), at: 1_000, sending: "no" };
const quiet = { pressed: false, busy: false, failure: null, line: null };
const read = {
  held,
  nowMs: 2_000,
  placed: true,
  gone: false,
  read: true,
  live: true,
  has: false,
  act: quiet,
  readOnly: false,
  started: true,
  decision: undefined,
};

// witness: apps/web/src/zerops/heldWords.ts | { ...rest, [projectId]: held } → { [projectId]: held }
it("CDS-HELDWORDS-MATE: words sent from the jump box stay their own Mate's while another is written to, and a reload keeps them", () => {
  holdMateWords(words("Una", "For Una"));
  holdMateWords(words("Vera", "For Vera"));
  const { byProject } = useHeldWords.getState();
  expect(Object.values(byProject).map(({ threadId, text }) => ({ threadId, text }))).toEqual([
    { threadId: "thread-Una", text: "For Una" },
    { threadId: "thread-Vera", text: "For Vera" },
  ]);

  const una = byProject["p-Una"]!;
  heldWordsGoing(byProject["p-Vera"]!);
  const kept = heldWordsAfterReload(useHeldWords.getState().byProject);
  expect(kept["p-Una"]).toEqual(una);
  // What was on its way lost its answer with the page: never sent twice.
  expect(heldWordsStep({ ...read, held: kept["p-Vera"]! })).toBe("unsure");

  expect(heldWordsStep({ ...read, held: kept["p-Vera"]!, placed: false, nowMs: 0 })).toBe("wait");

  expect(dropHeldWords(una, "taken")).toBe(true);
  expect(dropHeldWords(una, "taken")).toBe(false);
});

// witness: apps/web/src/zerops/heldWords.ts | if (late) return "late"; →
it("CDS-HELDWORDS-STEP: held words go once their Mate's conversation is read, never later than a minute or twice, and wait for a Mate this page cannot place; breaks: a failed message ends in a notice after a switch of organization", () => {
  const question = {
    kind: "question",
    requestId: "r",
    questionId: "q",
    question: "Which?",
    choices: [],
    allowText: true,
  } as const;
  const going = { ...held, sending: "yes" } as const;
  const lost = { ...held, sending: "lost" } as const;
  const cases = [
    [{ read: false }, "wait"],
    [{ read: false, placed: false }, "wait"],
    // Another organization's Mate: its words wait until that one is shown again.
    [{ read: false, placed: false, nowMs: 61_001 }, "wait"],
    [{ held: going, placed: false, nowMs: 61_001 }, "wait"],
    [{ held: lost, placed: false, nowMs: 61_001 }, "wait"],
    [{ held: lost, placed: false, gone: true }, "gone"],
    [{ read: false, nowMs: 61_001 }, "late"],
    [{ nowMs: 61_001 }, "late"],
    [{ act: { ...quiet, pressed: true, busy: true } }, "wait"],
    [{}, "send"],
    [{ decision: question }, "answer"],
    [{ decision: { ...question, allowText: false } }, "choice"],
    [{ started: false }, "first"],
    [{ readOnly: true }, "read-only"],
    [{ held: going, act: { ...quiet, pressed: true, busy: true } }, "wait"],
    [{ held: going, act: { ...quiet, pressed: true } }, "wait"],
    [{ held: going, act: { ...quiet, pressed: true, failure: "Not sent." } }, "failed"],
    [{ held: going, act: { ...quiet, pressed: true, line: "May have it." } }, "unsure"],
    [{ held: going }, "unsure"],
    [{ held: lost, live: false }, "wait"],
    [{ held: lost, live: false, nowMs: 61_001 }, "unsure"],
    [{ held: lost, nowMs: 61_001, has: true }, "sent"],
  ] as const;
  for (const [change, does] of cases) {
    expect({ change, does: heldWordsStep({ ...read, ...change }) }).toEqual({ change, does });
  }
});

// witness: apps/web/src/zerops/heldWords.ts | list.organizations === 1 && → list.organizations > 0 &&
it("CDS-HELDWORDS-GONE: a Mate missing from its person's one organization, its list whole and live, is gone, and no other list says so; breaks: words to a Mate deleted meanwhile are never shown again, or those to another organization's Mate end in a notice", () => {
  const whole = { complete: true, live: true, reconnecting: false };
  const list = { organizations: 1, placements: new Map([["p-Vera", {}]]), status: whole };
  expect(mateUnlisted("p-Una", list)).toBe(true);
  expect(mateUnlisted("p-Vera", list)).toBe(false);
  expect(mateUnlisted("p-Una", { ...list, organizations: 2 })).toBe(false);
  expect(mateUnlisted("p-Una", { ...list, placements: null })).toBe(false);
  expect(mateUnlisted("p-Una", { ...list, status: { ...whole, complete: false } })).toBe(false);
  expect(mateUnlisted("p-Una", { ...list, status: { ...whole, live: false } })).toBe(false);
});

// witness: apps/web/src/zerops/heldWords.ts | && Date.parse(createdAt) >= held.at →
it("CDS-HELDWORDS-HAS: a conversation has a closed tab's words once it says them since their press; breaks: a message the Mate took stands in its composer too and goes twice", () => {
  const said = { role: "user", text: held.text, createdAt: new Date(held.at + 5).toISOString() };
  expect(conversationHas(held, [said])).toBe(true);
  expect(conversationHas(held, [{ ...said, createdAt: new Date(0).toISOString() }])).toBe(false);
  expect(conversationHas(held, [{ ...said, role: "assistant" }])).toBe(false);
});

// witness: apps/web/src/zerops/heldWords.ts | if (locks === undefined) take(); → if (locks !== undefined) take();
it("CDS-HELDWORDS-TAB: words a closed tab still held go on in the tab left open, and a living tab's are its own; breaks: words sent from the jump box vanish with their tab, or go twice", async () => {
  const owner = "held-words-tab";
  const keyOf = (page: string) => accountStorageKeyOf(owner, `mate:held-words:${page}`);
  const una: HeldWords = { ...words("Una", "For Una"), at: 1_000, sending: "no" };
  const vera: HeldWords = { ...words("Vera", "For Vera"), at: 1_000, sending: "yes" };
  const values = new Map([
    [keyOf("closed"), JSON.stringify({ "p-Una": una })],
    [keyOf("living"), JSON.stringify({ "p-Vera": vera })],
  ]);
  const living = Promise.withResolvers<void>();
  const settled = () => new Promise((resolve) => setImmediate(resolve));
  const globals = ["window", "navigator"] as const;
  const originals = globals.map((name) => Object.getOwnPropertyDescriptor(globalThis, name));
  const stub = (name: (typeof globals)[number], value: unknown) =>
    Object.defineProperty(globalThis, name, { configurable: true, value });
  stub("window", {
    dispatchEvent: () => true,
    CustomEvent,
    localStorage: {
      get length() {
        return values.size;
      },
      key: (index: number) => [...values.keys()][index] ?? null,
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => void values.set(key, value),
      removeItem: (key: string) => void values.delete(key),
    },
  });
  stub("navigator", {
    locks: {
      request: async (name: string, ...rest: ReadonlyArray<unknown>) => {
        if (name.endsWith(":living")) await living.promise;
        return (rest.at(-1) as () => unknown)();
      },
    },
  });
  try {
    openAccountLifetime(owner);
    await settled();
    expect(values.has(keyOf("closed"))).toBe(false);
    expect(useHeldWords.getState().byProject).toEqual({ "p-Una": una });
    expect(values.has(keyOf("living"))).toBe(true);

    living.resolve();
    await settled();
    expect(values.has(keyOf("living"))).toBe(false);
    expect(useHeldWords.getState().byProject["p-Vera"]).toEqual({ ...vera, sending: "lost" });

    // This page holds both now under its own key, for whoever comes after it.
    // Another store may save on this storage meanwhile; only the held words are read here.
    const [own, ...more] = [...values].flatMap(([key, raw]) =>
      key.startsWith(keyOf("")) ? [JSON.parse(raw)] : [],
    );
    expect(more).toEqual([]);
    expect(Object.keys(own)).toEqual(["p-Una", "p-Vera"]);
  } finally {
    await closeAccountLifetime();
    globals.forEach((name, index) => {
      const original = originals[index];
      if (original === undefined) Reflect.deleteProperty(globalThis, name);
      else Object.defineProperty(globalThis, name, original);
    });
  }
});
