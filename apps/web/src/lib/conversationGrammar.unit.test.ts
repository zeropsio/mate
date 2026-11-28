import { expect, it } from "vite-plus/test";
import {
  askedQuestionStanding,
  drawsNothing,
  foldContinuations,
  foldRepeatedFailures,
  panelSenderOf,
  type FoldTurn,
} from "./conversationGrammar.ts";

const turn = (key: string, fields: Partial<FoldTurn> = {}): FoldTurn => ({
  key,
  continues: false,
  answered: true,
  live: false,
  ...fields,
});

// witness: apps/web/src/lib/conversationGrammar.ts | const foldedAnswers = answered.slice(0, -1).map((turn) => turn.key); → const foldedAnswers = answered.map((turn) => turn.key);
it("WL11: A turn and the wakes that go on with it show only their latest answer, the earlier answers folded into updates where the first stood, and a continuation's card draws nothing unless it still works; breaks: a wake chain reads as several answers, or its latest answer folds away", () => {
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
      folds: [
        {
          foldedAnswers: ["a", "b", "c"],
          droppedCards: ["b", "c", "d"],
          updatesAt: "a",
          chain: ["a", "b", "c", "d"],
        },
      ],
    },
    // A wake still at work keeps its card; the answer before it is the latest.
    {
      turns: [
        turn("a"),
        turn("b", { continues: true }),
        turn("c", { continues: true, answered: false, live: true }),
      ],
      folds: [
        { foldedAnswers: ["a"], droppedCards: ["b"], updatesAt: "a", chain: ["a", "b", "c"] },
      ],
    },
    // A chain with one answer folds nothing; a person's turn ends a chain.
    {
      turns: [
        turn("a"),
        turn("b", { continues: true, answered: false }),
        turn("c"),
        turn("d", { continues: true }),
      ],
      folds: [{ foldedAnswers: ["c"], droppedCards: ["d"], updatesAt: "c", chain: ["c", "d"] }],
    },
  ];
  for (const { turns, folds } of cases) expect(foldContinuations(turns)).toEqual(folds);
});

// witness: apps/web/src/lib/conversationGrammar.ts | return { name: head[1]!.trim(), words: text.slice(head[0].length).trimStart() }; → return { name: null, words: text };
it("WL12: A message a panel sent names whom it stands for as its head wrote it, and draws only the words under that head; one whose head names no one stands whole; breaks: another Mate's request reads as the person's own words", () => {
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

// witness: apps/web/src/lib/conversationGrammar.ts | return event.seam === "stint"; → return false;
it("WL13: The engine condensing its context and a session starting afresh draw nothing, a crewmate's new session included, while another agent taking over, turns brought over from elsewhere and the crew's own seams are drawn; breaks: housekeeping lines the person cannot act on fill the conversation, or a fact they need disappears", () => {
  expect(
    [
      { kind: "compacted" },
      { kind: "session-rotated" },
      { kind: "crew-seam", seam: "stint" },
      { kind: "agent-switched" },
      { kind: "history-cut" },
      { kind: "imported" },
      { kind: "crew-seam", seam: "landed" },
    ].map((event) => drawsNothing(event as Parameters<typeof drawsNothing>[0])),
  ).toEqual([true, true, true, false, false, false, false]);
});

// witness: apps/web/src/lib/conversationGrammar.ts | open.last === index - 1 && → open.last < index &&
it("WL14: The same failure one right after another stands once, saying how many times; a failure after anything else, or a different failure, stands on its own; breaks: four identical failed starts read as four failures, or two failures with an answer between them fold into one", () => {
  const model = "Didn't start: Model not found";
  const cursor = "Didn't start: Invalid params";
  expect(
    foldRepeatedFailures([cursor, cursor, cursor, cursor, null, model, null, model, model, cursor]),
  ).toEqual([
    { index: 0, times: 4, last: 3 },
    { index: 7, times: 2, last: 8 },
  ]);
});

// witness: apps/web/src/lib/conversationGrammar.ts | return live ? { kind: "waiting" } : { kind: "unanswered" }; → return { kind: "waiting" };
it("WL15: A question the Mate asked is answered once its request resolves with words, asked again when the same question follows it, waiting while its run goes on, and else left unanswered; breaks: a question its stopped run never got answered still offers Answer, or an answered one reads as waiting", () => {
  const asked = { requestId: "q1", question: "Which domain should production use?" };
  const answer = { requestId: "q1", answer: "shop.example.com" };
  const again = { requestId: "q2", question: asked.question };
  expect([
    askedQuestionStanding([asked, {}, answer], 0, false),
    askedQuestionStanding([asked, again], 0, true),
    askedQuestionStanding([asked, {}], 0, true),
    askedQuestionStanding([asked, {}], 0, false),
  ]).toEqual([
    { kind: "answered", answer: "shop.example.com", by: null },
    { kind: "asked-again" },
    { kind: "waiting" },
    { kind: "unanswered" },
  ]);
});
