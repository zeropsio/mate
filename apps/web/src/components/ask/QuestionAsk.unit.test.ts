import { expect, it } from "vite-plus/test";
import { questionAskState } from "./QuestionAsk";

// witness: apps/web/src/components/ask/QuestionAsk.tsx | if (by === null) return "Answered"; → if (by === null) return "You answered";
it("AK-WHOANSWERED: An answered question says You only to the person who answered it, a colleague's name to everyone else, and only Answered where no name is known; breaks: a colleague's conversation says You answered about somebody else's answer", () => {
  const words = (by: string | null) => {
    const state = questionAskState({ kind: "answered", answer: "shop.example.com", by });
    return "words" in state ? state.words : null;
  };
  expect([words("you"), words("Ben"), words(null)]).toEqual([
    "You answered: shop.example.com",
    "Ben answered: shop.example.com",
    "Answered: shop.example.com",
  ]);
});
