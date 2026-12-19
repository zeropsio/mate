import { expect, it } from "vite-plus/test";

import { conversationTitle } from "./conversationTitle";

// witness: apps/web/src/components/chat/conversationTitle.ts | : Array.from(graphemes.segment(text), ({ segment }) => segment); → : Array.from(text);
it("CS-TITLE-GRAPHEMES: A new conversation's title cut at its length keeps a flag or a joined emoji whole at the cut; breaks: the title ends in half a flag or a lone part of an emoji", () => {
  expect(conversationTitle(`${"a".repeat(49)}🇨🇿 trip`)).toBe(`${"a".repeat(49)}🇨🇿...`);
  expect(conversationTitle(`${"a".repeat(49)}👩‍💻 at work`)).toBe(`${"a".repeat(49)}👩‍💻...`);
});
