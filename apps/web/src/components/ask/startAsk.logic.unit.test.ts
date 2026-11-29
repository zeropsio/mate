import { expect, it } from "vite-plus/test";

import { startAskFixtures } from "~/design/startAsk.fixtures";
import { startAskResponse, startAskRows } from "./startAsk.logic";

const one = startAskFixtures["Q-one"];
const several = startAskFixtures["Q-several"];
const moved = startAskFixtures["Q-moved"];

// witness: apps/web/src/components/ask/startAsk.logic.ts | ask.candidates.map((candidate) => { → [...ask.candidates].reverse().map((candidate) => {
it("AK+1: The start card offers exactly zcp's candidate versions in its order and marks its likely choice and reason; breaks: the card offers a version or change the Mate was not offered, or reorders the choices", () => {
  const extra = { ...one.changes[0]!, number: 91 };
  const draft = { number: 92, state: "open" } as const;
  const cases = [
    [one, "one", [42], ["change:42@3", "main"], ["same-files", undefined]],
    [
      several,
      "several",
      [42, 39],
      ["change:42@3", "change:39@2", "main"],
      [undefined, undefined, "nothing-in-common"],
    ],
    [
      { ...one, ask: { ...one.ask, reason: "nothing-in-common" } },
      "one",
      [42],
      ["change:42@3", "main"],
      ["nothing-in-common", undefined],
    ],
    [
      { ...several, ask: { ...several.ask, reason: "same-files" } },
      "several",
      [42, 39],
      ["change:42@3", "change:39@2", "main"],
      [undefined, undefined, "same-files"],
    ],
  ] as const;
  for (const [fixture, shape, numbers, answers, reasons] of cases) {
    const result = startAskRows(fixture.ask, [...fixture.changes, extra, draft]);
    expect(result.shape).toBe(shape);
    expect(result.rows.map((row) => row.number)).toEqual(numbers);
    expect(result.answers).toEqual(answers);
    expect([...result.rows, result.main].map(({ reasonKey }) => reasonKey)).toEqual(reasons);
    expect([...result.rows, result.main].map(({ likely }) => likely)).toEqual(reasons.map(Boolean));
  }
});

// witness: apps/web/src/components/ask/startAsk.logic.ts | openAcceptedVersionNumber(change) !== candidate.version → openAcceptedVersionNumber(change) === undefined
it("AK+2: The start card offers only another request when any candidate moved or the current changes cannot be read; breaks: a press picks an accepted version already superseded or no longer open", () => {
  const [layout] = one.changes;
  for (const changes of [
    moved.changes,
    [{ ...layout!, state: "merged" }],
    [{ ...layout!, state: "closed" }],
    [],
  ] as const) {
    expect(startAskRows(one.ask, changes)).toMatchObject({
      shape: "moved",
      confirmed: true,
      rows: [{ moved: true }],
      answers: ["again"],
    });
  }
  expect(startAskRows(one.ask, undefined)).toMatchObject({
    shape: "moved",
    confirmed: false,
    rows: [{ moved: false }],
    answers: ["again"],
  });
  expect(startAskRows(several.ask, [...moved.changes, several.changes[0]!]).answers).toEqual([
    "again",
  ]);
});

// witness: apps/web/src/components/ask/startAsk.logic.ts | { [id]: answer } → { [id]: "main" }
it("AK+3: A start choice answers its existing request with the single value of that press; breaks: the Mate starts from a version the person did not pick", () => {
  const answers = [
    ...startAskRows(several.ask, several.changes).answers,
    ...startAskRows(moved.ask, moved.changes).answers,
  ];
  expect(answers.map((answer) => startAskResponse(one.ask.id, answer))).toEqual([
    { [one.ask.id]: "change:42@3" },
    { [one.ask.id]: "change:39@2" },
    { [one.ask.id]: "main" },
    { [one.ask.id]: "again" },
  ]);
});
