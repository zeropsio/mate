import { expect, it } from "vite-plus/test";

import { conversationAtWork, draftAtWork, turnSubject, type TurnDraft } from "./turnSubject.ts";

const d15: TurnDraft = { appId: "app-a", number: 15 };
const d16: TurnDraft = { appId: "app-a", number: 16 };

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts | work.resumesAt === undefined && has(work.known))) return "changing"; → work.resumesAt === undefined && (has(work.known) || work.known.length === 0))) return "changing";
it("WSA-KNOWNONLY: A Draft's Mate is changing it only while a conversation or crew of its Mate's is known to work on it, as the server says its runs at work are about it; a conversation that only holds its copy while its runs go on leaves it waiting, claiming no change; a turn whose subject is not known, or is another Draft, in a conversation whose copy is bound elsewhere leaves it alone; breaks: a free message about something else holds the Accept of every Draft open beside it, feedback typed after a hand-over says its Mate is changing a Draft nothing says it changes, a person accepts a Draft its Mate is retrying, or one busy run takes every Draft's Accept away", () => {
  const work = (known: ReadonlyArray<TurnDraft>, held: ReadonlyArray<TurnDraft> = []) => ({
    known,
    held,
  });
  const rows = [
    ["aimed at it from its card", [work(turnSubject([d15]))], "changing"],
    ["about it and another", [work(turnSubject([d16, d15]))], "changing"],
    ["known to work on another Draft", [work([d16])], null],
    ["not known", [work([])], null],
    ["not known, its copy held", [work([], [d15])], "waits"],
    ["known, its copy held too", [work([d15], [d15])], "changing"],
    ["not known, the copy bound to another Draft", [work([], [d16])], null],
    ["two turns, one on it", [work([d16]), work([d15])], "changing"],
    ["no turn at work", [], null],
  ] as const;
  for (const [label, works, expected] of rows)
    expect(draftAtWork(d15, works), label).toBe(expected);
});

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts | drafts.some((held) => sameRunDraft(held, draft)); → drafts.some((held) => held.number === draft.number);
it("WSA-APPDRAFT: A Draft is at work only by a run known to work on that Draft of its own application, because Draft numbers are per application; breaks: a rework that outlived its Mate's move to another application says its Mate is changing that application's Draft of the same number and holds its Accept", () => {
  const moved: TurnDraft = { appId: "app-b", number: 15 };
  const work = (known: ReadonlyArray<TurnDraft>) => ({ known, held: [] });
  const rows = [
    ["about it", [work([d15])], "changing"],
    ["about the same number in another application", [work([moved])], null],
    ["about both", [work(turnSubject([moved, d15]))], "changing"],
  ] as const;
  for (const [label, works, expected] of rows)
    expect(draftAtWork(d15, works), label).toBe(expected);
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
