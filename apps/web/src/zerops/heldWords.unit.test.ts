import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import {
  accountStorageKeyOf,
  closeAccountLifetime,
  openAccountLifetime,
} from "./accountLifetime.ts";
import {
  dropHeldWords,
  heldWordsAfterReload,
  heldWordsGoing,
  heldWordsStep,
  holdMateWords,
  mateUnlisted,
  refuseHeldWords,
  useHeldWords,
} from "./heldWords.ts";
import { HeldWordsOfPage, type HeldWords } from "./draftStorage.ts";

const words = (name: string, text: string) => ({
  projectId: `p-${name}`,
  name,
  threadId: `thread-${name}`,
  text,
});
const held: HeldWords = { ...words("Una", "For Una"), at: 1_000, sending: "no" };
const quiet = { pressed: false, busy: false, failure: null, line: null };
const read: Parameters<typeof heldWordsStep>[0] = {
  held,
  nowMs: 2_000,
  placed: true,
  gone: false,
  read: true,
  ended: "unsaid",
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
  heldWordsGoing(byProject["p-Vera"]!, "command-vera");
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
    [{ held: lost, ended: "asking" }, "wait"],
    [{ held: lost, ended: "asking", nowMs: 61_001 }, "wait"],
    [{ held: lost, nowMs: 61_001 }, "unsure"],
    [{ held: lost, nowMs: 61_001, ended: "taken" }, "sent"],
  ] as const;
  for (const [change, does] of cases) {
    expect({ change, does: heldWordsStep({ ...read, ...change }) }).toEqual({ change, does });
  }
});

// witness: apps/web/src/zerops/heldWords.ts | held.orgId !== undefined && → held.orgId === undefined &&
it("CDS-HELDWORDS-GONE: a Mate is gone once its organization's list, read whole and live, is without it; words that do not say whose it is wait for the list of each of its person's organizations; breaks: words to a Mate deleted meanwhile are never shown again, or those to another organization's Mate end in a notice", () => {
  const whole = { complete: true, live: true };
  const list = {
    orgId: "org-a",
    organizations: ["org-a", "org-b"],
    placements: new Map([["p-Vera", {}]]),
    status: whole,
  };
  const inB = { ...list, orgId: "org-b" };
  const una = (orgId?: string): HeldWords => ({
    ...held,
    ...(orgId === undefined ? {} : { orgId }),
  });
  expect(mateUnlisted(una("org-a"), list)).toBe(true);
  expect(mateUnlisted(una("org-b"), list)).toBe(false);
  expect(mateUnlisted({ ...una("org-a"), projectId: "p-Vera" }, list)).toBe(false);
  for (const unread of [
    { ...list, placements: null },
    { ...list, status: { ...whole, complete: false } },
    { ...list, status: { ...whole, live: false } },
  ]) {
    expect(mateUnlisted(una("org-a"), unread)).toBe(false);
  }

  // Written before words said it: one organization after another is shown, each list read whole.
  const old = una();
  expect(mateUnlisted(old, list)).toBe(false);
  expect(mateUnlisted(old, { ...inB, placements: null })).toBe(false);
  expect(mateUnlisted(old, inB)).toBe(true);
  // One of them lists it.
  const listed = una();
  expect(mateUnlisted(listed, list)).toBe(false);
  expect(mateUnlisted(listed, { ...inB, placements: new Map([["p-Una", {}]]) })).toBe(false);
  // Its person left the organization it is in.
  expect(mateUnlisted(una("org-left"), { ...list, organizations: ["org-a"] })).toBe(true);
  // Nobody's organizations are known.
  expect(mateUnlisted(una(), { ...list, orgId: null, organizations: [] })).toBe(false);
});

// witness: apps/web/src/zerops/heldWords.ts |   void put(held.projectId, { ...held, sending: "yes", commandId }); →   void put(held.projectId, { ...held, sending: "yes" });
it("CDS-HELDWORDS-ID: words a closed tab was sending end by what their Mate says of the id they went under, kept before they went; ones without an id may be there, and edited ones are not the ones that went; breaks: a colleague writes the same words to the Mate and the person's own, never sent, are dropped as sent", () => {
  holdMateWords(words("Una", "For Una"));
  const pressed = useHeldWords.getState().byProject["p-Una"]!;
  const lostNow = () =>
    heldWordsAfterReload(
      Schema.decodeUnknownSync(HeldWordsOfPage)(
        JSON.parse(JSON.stringify(useHeldWords.getState().byProject)),
      ),
    )["p-Una"]!;
  heldWordsGoing(pressed, "command-1");
  const lost = lostNow();
  expect(lost.commandId).toBe("command-1");
  expect(
    (["asking", "taken", "refused", "never-arrived", "unsaid"] as const).map((ended) =>
      heldWordsStep({ ...read, held: lost, ended }),
    ),
  ).toEqual(["wait", "sent", "failed", "failed", "unsure"]);
  const going = useHeldWords.getState().byProject["p-Una"]!;
  refuseHeldWords(going, { text: "For Una, today" });
  expect(lostNow().commandId).toBeUndefined();
  refuseHeldWords(going, { refused: "Not now." });
  expect(lostNow().commandId).toBe("command-1");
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
