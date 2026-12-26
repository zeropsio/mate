import { expect, it } from "vite-plus/test";

import { startAskFixtures } from "~/design/startAsk.fixtures";
import { startAskAnswered, startAskResponse, startAskRows } from "./startAsk.logic";

const one = startAskFixtures["Q-one"];
const several = startAskFixtures["Q-several"];
const newer = startAskFixtures["Q-newer"];

// witness: apps/web/src/components/ask/startAsk.logic.ts | for (const candidate of ask.candidates) { → for (const candidate of [...ask.candidates].reverse()) {
it("AK9: The start card offers exactly zcp's candidate changes in its order and marks its likely choice and reason; breaks: the card offers a change the Mate was not offered, or reorders the choices", () => {
  const extra = { ...one.changes[0]!, number: 91 };
  const draft = { number: 92, state: "open" } as const;
  const cases = [
    [one, [42], ["change:42@3", "main"], [true, false], "same-files"],
    [
      several,
      [42, 39],
      ["change:42@3", "change:39@2", "main"],
      [false, false, true],
      "nothing-in-common",
    ],
    [
      { ...one, ask: { ...one.ask, reason: "nothing-in-common" } },
      [42],
      ["change:42@3", "main"],
      [true, false],
      "nothing-in-common",
    ],
    [
      { ...several, ask: { ...several.ask, reason: "same-files" } },
      [42, 39],
      ["change:42@3", "change:39@2", "main"],
      [false, false, true],
      "same-files",
    ],
  ] as const;
  for (const [fixture, numbers, answers, suggested, reason] of cases) {
    const result = startAskRows(fixture.ask, [...fixture.changes, extra, draft]);
    expect(result.rows.map((row) => row.number)).toEqual(numbers);
    expect(result.answers).toEqual(answers);
    expect([...result.rows.map((row) => row.suggested), result.mainSuggested]).toEqual(suggested);
    expect(result.reason).toBe(reason);
  }
});

// witness: apps/web/src/components/ask/startAsk.logic.ts | const version = { number: candidate.number, version: accepted.number }; → const version = { number: candidate.number, version: candidate.version };
it("AK14: The start card offers each of zcp's candidates at the accepted version HQ shows now, leaves out one that merged or is no longer open and keeps main, and before HQ is read offers them as zcp listed them; breaks: a press picks an accepted version already superseded, or a candidate accepted again leaves the person nothing to choose", () => {
  const [layout] = one.changes;
  expect(startAskRows(one.ask, newer.changes)).toMatchObject({
    rows: [{ number: 42, version: 4, title: "Layout and spacing", answer: "change:42@4" }],
    gone: [],
    answers: ["change:42@4", "main"],
    reason: "same-files",
  });
  for (const [changes, merged] of [
    [[{ ...layout!, state: "merged" }], true],
    [[{ ...layout!, state: "closed" }], false],
    [[{ number: 42, state: "open" }], false],
    [[], false],
  ] as const) {
    expect(startAskRows(one.ask, changes)).toMatchObject({
      rows: [],
      gone: [{ number: 42, title: "Layout", merged }],
      answers: ["main"],
      // The Mate's reason was for the change that left.
      reason: undefined,
    });
  }
  expect(startAskRows(several.ask, [several.changes[0]!])).toMatchObject({
    rows: [{ number: 39, answer: "change:39@2" }],
    gone: [{ number: 42 }],
    answers: ["change:39@2", "main"],
    mainSuggested: true,
    reason: "nothing-in-common",
  });
  expect(startAskRows(one.ask, undefined)).toMatchObject({
    rows: [{ number: 42, version: 3, answer: "change:42@3" }],
    gone: [],
    answers: ["change:42@3", "main"],
  });
});

// witness: apps/web/src/components/ask/startAsk.logic.ts | { [id]: answer } → { [id]: "main" }
it("AK11: A start choice answers its existing request with the single value of that press; breaks: the Mate starts from a version the person did not pick", () => {
  const answers = [
    ...startAskRows(several.ask, several.changes).answers,
    ...startAskRows(newer.ask, newer.changes).answers,
  ];
  expect(answers.map((answer) => startAskResponse(one.ask.id, answer))).toEqual([
    { [one.ask.id]: "change:42@3" },
    { [one.ask.id]: "change:39@2" },
    { [one.ask.id]: "main" },
    { [one.ask.id]: "change:42@4" },
    { [one.ask.id]: "main" },
  ]);
});

// witness: packages/client-runtime/src/zerops/startPlaces.ts | if (now?.startPlace === "multi_repository") continue; → void 0;
it("AK-PLACES: A placement card offers zcp's places in zcp's order, a Draft of its own on a change at the Accepted version HQ shows now, waits on that change while HQ says it must be Accepted first, and offers none on a Draft over several code repositories; breaks: a person presses a Draft on work nobody accepted, is told to Accept a Draft no work can ever start on, or a Draft accepted since zcp asked is offered at the old version", () => {
  const kinds = (key: keyof typeof startAskFixtures) => {
    const { ask, changes } = startAskFixtures[key];
    const places = startAskRows(ask, changes).places;
    return places?.rows.map((row) => (row.kind === "waiting" ? `waits:${row.number}` : row.answer));
  };
  expect(kinds("P-same-files")).toEqual(["into:42", "change:42@3", "main"]);
  expect(kinds("P-accept-first")).toEqual(["into:42", "waits:42"]);
  expect(kinds("P-accepted-since")).toEqual(["into:42", "change:42@4"]);
  expect(kinds("P-set-to-merge")).toEqual(["into:42", "main"]);
  const several = startAskFixtures["P-accept-first"];
  const multi = startAskRows(several.ask, [
    { ...several.changes[0]!, startPlace: "multi_repository" },
  ]);
  expect(multi.places?.rows).toEqual([{ kind: "into", number: 42, answer: "into:42" }]);
  expect(multi.places?.gone).toEqual([]);
  expect(kinds("Q-one")).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/startPlaces.ts | { change: "alone", merge: "merges", live: "live" } → { change: "merges", merge: "merges", live: "live" }
it("AK-PLACE-ACCEPT: A place in a Draft says how far that Draft's standing Accept goes as HQ says it now, one that leaves the merge to a person apart from one that merges by itself and one that also goes live, none once it ended, and that HQ is not read yet; breaks: a card says a change merges by itself when its Accept merges nothing, or that no Accept stands before HQ said so", () => {
  const accept = (key: keyof typeof startAskFixtures, read = true) => {
    const { ask, changes } = startAskFixtures[key];
    const row = startAskRows(ask, read ? changes : undefined).places?.rows[0];
    return row?.kind === "into" ? row.accept : row?.kind;
  };
  expect({
    merges: accept("P-set-to-merge"),
    alone: accept("P-accept-alone"),
    live: accept("P-accept-live"),
    ended: accept("P-accept-ended"),
    unread: accept("P-set-to-merge", false),
  }).toEqual({
    merges: "merges",
    alone: "alone",
    live: "live",
    ended: undefined,
    unread: "unsaid",
  });
});

// witness: packages/client-runtime/src/zerops/startPlaces.ts | if (current !== undefined && (now === undefined || !isActiveChange(now.state))) { → if (current !== undefined && now === undefined) {
it("AK-PLACE-GONE: A placement on a Draft that merged or closed since zcp asked is no choice, and the card says it left; before HQ is read the places stand as zcp named them; breaks: a person adds new work to a Draft that already merged", () => {
  const { ask, changes } = startAskFixtures["P-merged"];
  const merged = startAskRows(ask, changes).places;
  expect(merged?.answers).toEqual(["main"]);
  expect(merged?.gone).toEqual([{ number: 42, merged: true }]);
  const unread = startAskRows(ask, undefined).places;
  expect(unread?.answers).toEqual(["into:42", "main"]);
  expect(unread?.gone).toEqual([]);
});

// witness: apps/web/src/components/ask/startAsk.logic.ts | startPlaceRows(ask.places, changes) → startPlaceRows(ask.places, here)
it("AK-PLACE-ELSEWHERE: A placement card offers a Draft that is open in another repository of the application, while a starting version is offered only where its change touches the card's repository; breaks: work placed into a Draft from its second repository is told that Draft is no longer open", () => {
  const { ask, changes } = startAskFixtures["P-set-to-merge"];
  const elsewhere = changes.map((change) => ({ ...change, repos: [{ repo: "api" }] }));
  const rows = startAskRows(ask, elsewhere);
  expect(rows.places?.answers).toEqual(["into:42", "main"]);
  expect(rows.places?.gone).toEqual([]);
  expect(startAskRows(one.ask, elsewhere).answers).toEqual(["main"]);
  const here = changes.map((change) => ({ ...change, repos: [{ repo: "api" }, { repo: "web" }] }));
  expect(startAskRows(one.ask, here).answers).toEqual(["change:42@3", "main"]);
});

// witness: packages/client-runtime/src/zerops/startPlaces.ts | ? { kind: "into", number: into } → ? { kind: "on", number: into }
it("AK-PLACE-DONE: A settled placement card names the place its answer took, by the places zcp offered; breaks: a card added to #42 reads as a Draft of its own", () => {
  const { ask } = startAskFixtures["P-same-files"];
  expect(startAskAnswered(ask, "into:42")).toEqual({ kind: "into", number: 42 });
  expect(startAskAnswered(ask, "change:42@4")).toEqual({ kind: "on", number: 42 });
  expect(startAskAnswered(ask, "main")).toEqual({ kind: "main" });
  expect(startAskAnswered(ask, "into:39")).toBeUndefined();
});
