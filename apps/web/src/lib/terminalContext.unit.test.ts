import { ThreadId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";
import {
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

// witness: apps/web/src/lib/terminalContext.ts | return filterTerminalContextsWithText(contexts).filter((context) => context.kind !== "design"); → return filterTerminalContextsWithText(contexts);
it("WL-CANVASSEND: What a design's canvas points at never makes a message sendable on its own, a terminal's or a table's context does; breaks: one slip on the canvas arms Send", () => {
  const sendable = contextsSendableAlone([
    { ...draft("canvas", "<h1>Harbour swim</h1>"), kind: "design" as const },
    { ...draft("table", "orders: 12 rows"), kind: "data" as const },
    draft("shell", "git status"),
  ]);
  expect(sendable.map((context) => context.id)).toEqual(["table", "shell"]);
});
