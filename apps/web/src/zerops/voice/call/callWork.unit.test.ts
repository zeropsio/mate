import { describe, expect, it } from "vite-plus/test";

import { MessageId, VOICE_CALL_FACT_MAX_CHARS } from "@t3tools/contracts";

import type { ChatMessage } from "~/types";

import { toldResult, workNow } from "./callWork";

const said = (id: string, role: ChatMessage["role"], text: string): ChatMessage => ({
  id: MessageId.make(id),
  role,
  text,
  streaming: false,
  turnId: null,
  createdAt: "2026-01-01T00:00:00.000Z",
  updatedAt: "2026-01-01T00:00:00.000Z",
});

describe("what a call may be told of a result", () => {
  // witness: apps/web/src/zerops/voice/call/callWork.ts | if (message.role !== "user" && message.role !== "assistant") return []; → if (message.role === "system") return [];
  it("VCH-NOTHOUGHTS: What the agent thinks is no word of the Mate's and never reaches the call", () => {
    const { messages } = workNow({
      mateName: "Nova",
      messages: [
        said("1", "user", "Zmenši nadpis."),
        said("2", "reasoning", "He wants it smaller, I guess."),
        said("3", "assistant", "Zmenšuju ho."),
      ],
      cards: {},
      approvals: [],
      userInputs: [],
    });
    expect(messages.map(({ by, text }) => [by, text])).toEqual([
      ["person", "Zmenši nadpis."],
      ["mate", "Zmenšuju ho."],
    ]);
  });

  // witness: apps/web/src/zerops/voice/call/callWork.ts | if (NOT_THEIRS.some( → if ([].some(
  it("VCH-ONLYTHEIRS: What another Mate, a task or a page put into the chat is not told as the person's words", () => {
    const { messages } = workNow({
      mateName: "Nova",
      messages: [
        { ...said("1", "user", "From another Mate."), mateMessage: {} as never },
        { ...said("2", "user", "Asked by a page."), fromPanel: {} as never },
        said("3", "user", "Zmenši nadpis."),
      ],
      cards: {},
      approvals: [],
      userInputs: [],
    });
    expect(messages.map(({ text }) => text)).toEqual(["Zmenši nadpis."]);
  });

  // witness: apps/web/src/zerops/voice/call/callWork.ts | [...whole.matchAll(ASKED)].at(-1)?.index → undefined as number | undefined
  it("VCH-ASKSAFTERCUT: What its person has to do is told even past the cut", () => {
    const told = toldResult(
      `Hotovo. ${"Dlouhý popis. ".repeat(200)}\n\n> [!IMPORTANT]\n> Doplň klíč.`,
    );
    expect(told).toMatch(/^Hotovo\./u);
    expect(told).toMatch(/Doplň klíč\.$/u);
    expect(told.length).toBeLessThanOrEqual(VOICE_CALL_FACT_MAX_CHARS);
  });
});
