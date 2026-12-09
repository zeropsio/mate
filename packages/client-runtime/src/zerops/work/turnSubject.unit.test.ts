import { expect, it } from "vite-plus/test";

import { draftAtWork, turnSubject, type TurnDraft } from "./turnSubject.ts";

const d15: TurnDraft = { repository: "web", number: 15 };
const d16: TurnDraft = { repository: "web", number: 16 };
const api15: TurnDraft = { repository: "api", number: 15 };

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts | subject.length === 0 → subject.length >= 0
it("WSA174: A Draft's Mate is at work on it while a turn of its Mate's works on it, or works on something not known in the conversation where its card stands, and a turn known to work on another Draft leaves it alone; breaks: a person accepts a Draft its Mate is retrying, or one busy run takes every Draft's Accept away", () => {
  const rows = [
    ["aimed at it from its card", [{ subject: turnSubject(d15, []), named: [] }], true],
    [
      "a call of the run named it",
      [{ subject: turnSubject(undefined, [d16, d15]), named: [] }],
      true,
    ],
    ["known to work on another Draft", [{ subject: [d16], named: [d15] }], false],
    ["the same number in another repository", [{ subject: [api15], named: [] }], false],
    ["not known, in its card's conversation", [{ subject: [], named: [d16, d15] }], true],
    ["not known, in another conversation", [{ subject: [], named: [d16] }], false],
    [
      "two turns, one on it",
      [
        { subject: [d16], named: [] },
        { subject: [d15], named: [] },
      ],
      true,
    ],
    ["no turn at work", [], false],
  ] as const;
  for (const [label, turns, expected] of rows)
    expect(draftAtWork(d15, turns), label).toBe(expected);
});
