import { expect, it } from "vite-plus/test";
import {
  askedQuestionStanding,
  drawsNothing,
  foldRepeatedFailures,
  panelSenderOf,
} from "./conversationGrammar.ts";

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
it("WL13: The engine condensing its context and a session starting afresh draw nothing, a crewmate's new session included, while turns brought over from elsewhere and the crew's own seams are drawn; breaks: housekeeping lines the person cannot act on fill the conversation, or a fact they need disappears", () => {
  expect(
    [
      { kind: "compacted" },
      { kind: "session-rotated" },
      { kind: "crew-seam", seam: "stint" },
      { kind: "history-cut" },
      { kind: "imported" },
      { kind: "crew-seam", seam: "landed" },
    ].map((event) => drawsNothing(event as Parameters<typeof drawsNothing>[0])),
  ).toEqual([true, true, true, false, false, false]);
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

// witness: apps/web/src/lib/conversationGrammar.ts | by: answered.answeredBy ?? null }; → by: null };
it("WL-ANSWEREDBY: An answered question names the person the engine recorded as answering, and nobody where the record names none; breaks: a colleague's answer reads as the reader's own", () => {
  const asked = { requestId: "q1", question: "Which domain should production use?" };
  const answer = { requestId: "q1", answer: "shop.example.com" };
  expect([
    askedQuestionStanding([asked, { ...answer, answeredBy: "user-ben" }], 0, false),
    askedQuestionStanding([asked, answer], 0, false),
  ]).toEqual([
    { kind: "answered", answer: "shop.example.com", by: "user-ben" },
    { kind: "answered", answer: "shop.example.com", by: null },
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
