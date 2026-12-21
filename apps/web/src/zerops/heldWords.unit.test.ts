import { expect, it } from "vite-plus/test";

import {
  dropHeldWords,
  heldWordsAfterReload,
  heldWordsGoing,
  heldWordsStep,
  holdMateWords,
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
  read: true,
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

  expect(dropHeldWords(una)).toBe(true);
  expect(dropHeldWords(una)).toBe(false);
});

// witness: apps/web/src/zerops/heldWords.ts | if (late) return "late"; →
it("CDS-HELDWORDS-STEP: held words go once their Mate's conversation is read, and never later than a minute or twice", () => {
  const question = {
    kind: "question",
    requestId: "r",
    questionId: "q",
    question: "Which?",
    choices: [],
    allowText: true,
  } as const;
  const going = { ...held, sending: "yes" } as const;
  const cases = [
    [{ read: false }, "wait"],
    [{ read: false, placed: false }, "wait"],
    [{ read: false, placed: false, nowMs: 61_001 }, "late"],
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
  ] as const;
  for (const [change, does] of cases) {
    expect({ change, does: heldWordsStep({ ...read, ...change }) }).toEqual({ change, does });
  }
});
