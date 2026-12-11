import { expect, it } from "vite-plus/test";
import { recommendedOption } from "./recommendedOption";

// witness: apps/web/src/components/chat/recommendedOption.ts | /^\s*\(recommended\)\s*|\s*\(recommended\)\s*$/giu → /\s*\(recommended\)\s*$/giu
it('CS-RECOMMENDED: An option\'s "(Recommended)" is the Mate\'s advice wherever its agent writes it, before the label or after it, and its words come without it; breaks: the person\'s answer reads "(Recommended) Amber" where the agent wrote the mark first', () => {
  expect(recommendedOption("(Recommended) Amber")).toEqual({ words: "Amber", recommended: true });
  expect(recommendedOption("Amber (Recommended)")).toEqual({ words: "Amber", recommended: true });
  expect(recommendedOption("Cyan")).toEqual({ words: "Cyan", recommended: false });
  expect(recommendedOption("(Recommended)")).toEqual({
    words: "(Recommended)",
    recommended: false,
  });
});
