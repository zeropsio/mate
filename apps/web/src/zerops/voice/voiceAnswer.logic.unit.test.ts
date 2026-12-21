import { describe, expect, it } from "vite-plus/test";

import { answerToSay } from "./voiceAnswer.logic";

const message = (id: string, role: string, text: string, streaming = false) => ({
  id,
  role,
  text,
  streaming,
});

describe("answerToSay", () => {
  // witness: apps/web/src/zerops/voice/voiceAnswer.logic.ts | message.role === "assistant" && !known.has(message.id) && !said.has(message.id), → message.role === "assistant",
  it("VW-AFTER: reads the answer that came after the person spoke, not one that stood before, and never one twice", () => {
    const before = message("a1", "assistant", "Earlier answer.");
    const spoken = message("u1", "user", "Co děláš?");
    const answer = message("a2", "assistant", "Opravuji build.\n\nDetail", true);
    expect(answerToSay([before, spoken, answer], new Set(["a1"]), new Set())).toEqual({
      id: "a2",
      text: "Opravuji build.",
    });
    expect(answerToSay([before, spoken, answer], new Set(["a1"]), new Set(["a2"]))).toBeUndefined();
    expect(answerToSay([before, spoken], new Set(["a1"]), new Set())).toBeUndefined();
  });
});
