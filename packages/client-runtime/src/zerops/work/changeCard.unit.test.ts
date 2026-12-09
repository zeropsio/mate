import { expect, it } from "vite-plus/test";

import { changeCard, type ChangeCardFacts } from "./changeCard.ts";
import type { ProcessReader, ProcessWorkStep, WorkProcess } from "./processSteps.ts";

const dana = { id: "dana", name: "Dana Novak" };
const reader: ProcessReader = { person: dana, now: 0, clock: (iso) => iso.slice(11, 16) };
const work = {
  process: "work",
  mate: { id: "lark", name: "Lark", tint: "violet" },
  owner: dana,
} as const;
const step = (
  state: ProcessWorkStep["state"],
  more: Partial<ProcessWorkStep> = {},
): ProcessWorkStep => ({ state, word: state, tone: "quiet", waits: false, ...more });
const facts: ChangeCardFacts = {
  number: 2,
  app: "t1",
  production: false,
  stage: false,
  again: false,
};
const draft: WorkProcess = {
  ...work,
  step: step("making", { readyDraft: true, waits: true }),
  at: "draft",
  draft: 2,
  accepts: [
    { act: "accept-merge", label: "Accept and merge" },
    { act: "accept-draft", label: "Accept" },
  ],
};
const you = { kind: "person", person: dana } as const;

// witness: packages/client-runtime/src/zerops/work/changeCard.ts |   checking: "row", →   checking: "full",
it("WSA+2: A change's card is whole for a first version, a passed check that waits on the reader and a failed check, one row while it is tuned, checked or merged, and a receipt once live, with its main press the nearest stop: Accept on a Draft, Merge once checked, none while it checks; breaks: a card the person is not on turn for fills the conversation at every version, or a card that waits on them hides as one row", () => {
  const cases: ReadonlyArray<readonly [WorkProcess, boolean]> = [
    [draft, false],
    [draft, true],
    [
      {
        ...work,
        step: step("making", { tone: "busy" }),
        at: "checking",
        accepted: { by: dana },
        check: [{ name: "app", state: "running" }],
      },
      false,
    ],
    [
      {
        ...work,
        step: step("checked", { waits: true }),
        at: "checked",
        accepted: { by: dana },
        checkParts: 1,
        merger: you,
      },
      false,
    ],
    [
      {
        ...work,
        step: step("making", { tone: "failed", waits: true }),
        at: "checking",
        accepted: { by: dana },
        check: [{ name: "app", state: "failed" }],
        hold: { word: "Preview build failed", failed: true, who: you },
      },
      false,
    ],
    [{ ...work, step: step("merged"), at: "merged" }, false],
    [{ ...work, step: step("live"), at: "live", live: { tag: "v0.1.0" } }, false],
  ];
  expect(
    cases.map(([process, again]) => {
      const card = changeCard(process, reader, { ...facts, again });
      return [card.moment, card.size, card.at, card.press?.destinations[0]?.act ?? null];
    }),
  ).toEqual([
    ["first-version", "full", 0, "accept-draft"],
    ["iterating", "row", 0, "accept-draft"],
    ["checking", "row", 1, null],
    ["checked", "full", 1, "merge"],
    ["failed", "full", 1, null],
    ["merged", "row", 2, null],
    ["live", "receipt", 3, null],
  ]);
});
