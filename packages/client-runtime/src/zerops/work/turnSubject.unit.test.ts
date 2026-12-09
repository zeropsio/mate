import { expect, it } from "vite-plus/test";

import { conversationAtWork, draftAtWork, turnSubject, type TurnDraft } from "./turnSubject.ts";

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

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts | && state.stopping !== true → && true
it("WSA176: A conversation's run is at work while its Mate's turn runs or what the turn started runs on after it, with no Stop in force, and never while it waits on the person, is queued, paused, failed or over; every surface that asks reads this one answer; breaks: a run waiting on the person's answer, or being stopped, still holds its Draft's Accept and keeps its refusals and failures quiet", () => {
  const rows = [
    ["its turn runs", { kind: "working", since: 1, waitsOnHelpers: false }, true],
    ["its helpers run on after it", { kind: "working", since: 1, waitsOnHelpers: true }, true],
    [
      "a Stop in force",
      { kind: "working", since: 1, waitsOnHelpers: false, stopping: true },
      false,
    ],
    ["it waits on the person", { kind: "waiting", on: "question", words: null }, false],
    ["queued", { kind: "queued", since: 1 }, false],
    ["paused for a usage limit", { kind: "paused", resetsAt: null }, false],
    ["over", { kind: "idle" }, false],
    ["nothing says", undefined, false],
  ] as const;
  for (const [label, state, expected] of rows)
    expect(conversationAtWork(state), label).toBe(expected);
});
