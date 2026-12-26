import { expect, it } from "vite-plus/test";

import { askConfirmWords, mergeAskLabel, mergeAskOf, mergeAskOrder } from "./mergeAsk.ts";

const names = new Map([
  ["ada", "Ada Lind"],
  ["jana", "Jana Dvorak"],
  ["kim", "Kim Park"],
  ["sam", "Sam Reed"],
]);
const reader = { userId: "sam", person: (id: string) => names.get(id) };
const at = "2026-01-15T08:14:00.000Z";
const candidates = ["kim", "ada", "jana", "gone", "sam"];

// witness: packages/client-runtime/src/zerops/work/mergeAsk.ts | if (name === undefined || id === reader.userId) return []; → if (name === undefined) return [];
it("WSA-MERGEASK-WHOM: The reader is offered everyone HQ says may merge it but themself, whoever already owes an answer and anybody without a name; breaks: they ask somebody nobody can name, or the same person twice", () => {
  const offered = (mergeAsks: Parameters<typeof mergeAskOf>[0]["mergeAsks"]) =>
    mergeAskOf({ mergeAsks, mergeCandidates: candidates }, ["ask"], reader);
  expect(offered(undefined)?.choices.map(({ id }) => id)).toEqual(["ada", "jana", "kim"]);
  const asked = offered([
    { userId: "ada", by: "sam", at },
    { userId: "jana", by: "sam", at, declinedAt: at },
  ]);
  expect(asked?.asked.map(({ name }) => name)).toEqual(["Ada Lind"]);
  expect(asked?.choices.map(({ id, declined }) => [id, declined])).toEqual([
    ["kim", false],
    ["jana", true],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/mergeAsk.ts | if (standing.length === 0 && choices.length === 0) return undefined; → if (choices.length === 0) return undefined;
it("WSA-MERGEASK-OFFER: A reader HQ offers no ask sees who was asked and picks nobody, and takes back only an ask of their own; breaks: a press HQ refuses, or a change that hides whom it waits for", () => {
  const mergeAsks = [{ userId: "ada", by: "kim", at }];
  expect(mergeAskOf({ mergeCandidates: candidates }, [], reader)).toBeUndefined();
  expect(mergeAskOf({ mergeAsks }, [], reader)).toMatchObject({
    choices: [],
    asked: [{ id: "ada" }],
  });
  expect(mergeAskOf({ mergeAsks }, [], reader)).not.toHaveProperty("mine");
  expect(mergeAskOf({ mergeAsks }, ["take-back"], reader)).toMatchObject({ mine: true });
});

// witness: packages/client-runtime/src/zerops/work/mergeAsk.ts | Number(right.last) - Number(left.last) || → 0 ||
it("WSA-MERGEASK-ORDER: Whoever merged here last leads the list, then the names in order, those who said not now after everyone; breaks: the one ticked first is a stranger to the repository", () => {
  const choices = mergeAskOf({ mergeCandidates: candidates }, ["ask"], reader)!.choices;
  expect(mergeAskOrder(choices, "jana").map(({ id, last }) => [id, last])).toEqual([
    ["jana", true],
    ["ada", false],
    ["kim", false],
  ]);
  const declined = choices.map((choice) => ({ ...choice, declined: choice.id === "jana" }));
  expect(mergeAskOrder(declined, "jana").at(-1)?.id).toBe("jana");
});

// witness: packages/client-runtime/src/zerops/work/mergeAsk.ts | if (alone.declined) return MERGE_ASK_WORDS.oneAgain(alone.name); → if (alone.declined) return MERGE_ASK_WORDS.one(alone.name);
it("WSA-MERGEASK-LABEL: One possible person is named on the press, several open the list, and the list's own press names whom it asks; breaks: a press asks somebody it never named", () => {
  const label = (mergeCandidates: ReadonlyArray<string>, mergeAsks = [] as const) =>
    mergeAskLabel(mergeAskOf({ mergeCandidates, mergeAsks }, ["ask"], reader)!);
  expect(label(["jana"])).toBe("Ask Jana Dvorak to merge");
  expect(label(["jana", "kim"])).toBe("Ask for a merge…");
  const after = (declinedAt?: string) =>
    mergeAskLabel(
      mergeAskOf(
        {
          mergeCandidates: ["ada", "kim"],
          mergeAsks: [
            { userId: "ada", by: "sam", at, ...(declinedAt === undefined ? {} : { declinedAt }) },
          ],
        },
        ["ask"],
        reader,
      )!,
    );
  expect(after()).toBe("Ask Kim Park too");
  expect(after(at)).toBe("Ask for a merge…");
  expect(
    mergeAskLabel(
      mergeAskOf(
        { mergeCandidates: ["ada"], mergeAsks: [{ userId: "ada", by: "sam", at, declinedAt: at }] },
        ["ask"],
        reader,
      )!,
    ),
  ).toBe("Ask Ada Lind again");
  expect(askConfirmWords(["Jana Dvorak"])).toBe("Ask Jana Dvorak");
});
