import { expect, it } from "vite-plus/test";
import { foldContinuations, panelSenderOf, type FoldTurn } from "./conversationGrammar.ts";

const turn = (key: string, fields: Partial<FoldTurn> = {}): FoldTurn => ({
  key,
  continues: false,
  answered: true,
  live: false,
  ...fields,
});

// witness: apps/web/src/lib/conversationGrammar.ts | const foldedAnswers = answered.slice(0, -1).map((turn) => turn.key); → const foldedAnswers = answered.map((turn) => turn.key);
it("WL+1: A turn and the wakes that go on with it show only their latest answer, the earlier answers folded into updates where the first stood, and a continuation's card draws nothing unless it still works; breaks: a wake chain reads as several answers, or its latest answer folds away", () => {
  const cases: ReadonlyArray<{
    readonly turns: ReadonlyArray<FoldTurn>;
    readonly folds: ReturnType<typeof foldContinuations>;
  }> = [
    // A person's turns alone fold nothing.
    { turns: [turn("a"), turn("b")], folds: [] },
    // Three wakes after a turn: one answer shows, three fold, every wake's card goes.
    {
      turns: [
        turn("a"),
        turn("b", { continues: true }),
        turn("c", { continues: true }),
        turn("d", { continues: true }),
      ],
      folds: [{ foldedAnswers: ["a", "b", "c"], droppedCards: ["b", "c", "d"], updatesAt: "a" }],
    },
    // A wake still at work keeps its card; the answer before it is the latest.
    {
      turns: [
        turn("a"),
        turn("b", { continues: true }),
        turn("c", { continues: true, answered: false, live: true }),
      ],
      folds: [{ foldedAnswers: ["a"], droppedCards: ["b"], updatesAt: "a" }],
    },
    // A chain with one answer folds nothing; a person's turn ends a chain.
    {
      turns: [
        turn("a"),
        turn("b", { continues: true, answered: false }),
        turn("c"),
        turn("d", { continues: true }),
      ],
      folds: [{ foldedAnswers: ["c"], droppedCards: ["d"], updatesAt: "c" }],
    },
  ];
  for (const { turns, folds } of cases) expect(foldContinuations(turns)).toEqual(folds);
});

// witness: apps/web/src/lib/conversationGrammar.ts | return { name: head[1]!.trim(), words: text.slice(head[0].length).trimStart() }; → return { name: null, words: text };
it("WL+2: A message a panel sent names whom it stands for as its head wrote it, and draws only the words under that head; one whose head names no one stands whole; breaks: another Mate's request reads as the person's own words", () => {
  const cases = [
    {
      text: "From Mira in Automated Demo - Mira:\nThe Tea Shop's next release needs a database.",
      sender: { name: "Mira", words: "The Tea Shop's next release needs a database." },
    },
    { text: "From the Chief:\nDone.", sender: { name: "the Chief", words: "Done." } },
    {
      text: "Got it, but I can't add the services myself.",
      sender: { name: null, words: "Got it, but I can't add the services myself." },
    },
  ];
  for (const { text, sender } of cases) expect(panelSenderOf(text)).toEqual(sender);
});
