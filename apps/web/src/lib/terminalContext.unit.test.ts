import { ThreadId } from "@t3tools/contracts";
import { messageKey } from "@t3tools/shared/engineItems";
import { applyClaudePromptEffortPrefix } from "@t3tools/shared/model";
import { expect, it } from "vite-plus/test";
import {
  appendTerminalContextsToPrompt,
  contextsSendableAlone,
  filterTerminalContextsWithText,
  INLINE_TERMINAL_CONTEXT_PLACEHOLDER,
  insertInlineTerminalContextPlaceholder,
  removeInlineTerminalContextPlaceholder,
  type TerminalContextDraft,
} from "./terminalContext.ts";

function draft(id: string, text: string): TerminalContextDraft {
  return {
    id,
    threadId: ThreadId.make("thread-1"),
    createdAt: "2026-01-01T00:00:00.000Z",
    terminalId: "terminal-1",
    terminalLabel: "Terminal 1",
    lineStart: 1,
    lineEnd: 2,
    text,
  };
}

// witness: apps/web/src/lib/terminalContext.ts | return normalizeTerminalContextText(context.text).length > 0; → return context.text.length > 0;
it("WL1: A terminal context whose captured text is gone, nothing but line breaks left, is not sent; one that still holds text is sent, in its order", () => {
  const sent = filterTerminalContextsWithText([
    draft("breaks", "\n\r\n"),
    draft("status", "git status\nOn branch main"),
    draft("empty", ""),
    draft("log", "git log -1"),
  ]);
  expect(sent.map((context) => context.id)).toEqual(["status", "log"]);
});

// witness: apps/web/src/lib/terminalContext.ts | const after = prompt[index + 1] === " " ? 2 : 1; → const after = 1;
it("WL-CHIPGAP: A chip taken off the message takes the space its insertion added: the words stand as they were typed, and an empty box is empty again; breaks: every press on the canvas leaves a blank in the text", () => {
  for (const words of ["Make it blue", ""]) {
    const inserted = insertInlineTerminalContextPlaceholder(words, words.length);
    expect(inserted.prompt).toContain(INLINE_TERMINAL_CONTEXT_PLACEHOLDER);
    expect(removeInlineTerminalContextPlaceholder(inserted.prompt, 0).prompt).toBe(words);
  }
});

// witness: packages/shared/src/userAsk.ts | if (words.startsWith(EFFORT_PREFIX)) → if (false)
it("WL-KEPT: A message sent again without the selections a reload lost, or with another effort picked, is still the same message, and one with other words is not; breaks: the person is told it changed on its way and sends it twice", () => {
  const P = INLINE_TERMINAL_CONTEXT_PLACEHOLDER;
  const prompt = `Why does ${P} fail for ${P} and ${P}?`;
  const contexts = [
    draft("shell", "exit 1\nexit 2"),
    { ...draft("table", "orders: 12 rows"), kind: "data" as const, token: "db.public.orders" },
    { ...draft("canvas", "<h1>Harbour swim</h1>"), kind: "design" as const },
  ];
  const review = "<review_comment>\nToo long\n</review_comment>";
  const key = (words: string, given: TerminalContextDraft[], after = review) =>
    messageKey({ text: `${appendTerminalContextsToPrompt(words, given)}\n\n${after}` });
  const first = key(prompt, contexts);
  expect(key(prompt, [])).toBe(first);
  expect(
    messageKey({
      text: applyClaudePromptEffortPrefix(
        `${appendTerminalContextsToPrompt(prompt, [])}\n\n${review}`,
        "ultrathink",
      ),
    }),
  ).toBe(first);
  expect(key(`${prompt} Now?`, contexts)).not.toBe(first);
  expect(key(prompt, contexts, "")).not.toBe(first);
});

// witness: apps/web/src/lib/terminalContext.ts | return filterTerminalContextsWithText(contexts).filter((context) => context.kind !== "design"); → return filterTerminalContextsWithText(contexts);
it("WL-CANVASSEND: What a design's canvas points at never makes a message sendable on its own, a terminal's or a table's context does; breaks: one slip on the canvas arms Send", () => {
  const sendable = contextsSendableAlone([
    { ...draft("canvas", "<h1>Harbour swim</h1>"), kind: "design" as const },
    { ...draft("table", "orders: 12 rows"), kind: "data" as const },
    draft("shell", "git status"),
  ]);
  expect(sendable.map((context) => context.id)).toEqual(["table", "shell"]);
});
