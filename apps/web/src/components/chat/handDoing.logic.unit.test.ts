import { expect, it } from "vite-plus/test";

import { handDoingWords } from "./handDoing.logic";
import type { NowLine } from "./runCard.logic";

const step = (kind: string): NowLine => ({ kind: "step", step: { kind } as never });

// witness: apps/web/src/components/chat/handDoing.logic.ts | return "reading your pages"; → return "reading";
it("CS-HANDDOING: The Mate's hand on the canvas says what its working card says it does, in a person's words, a command never as its code but as drawing; a run that is over, stopped or away says nothing; breaks: a plate reads python3 - <<'PY'", () => {
  expect(handDoingWords(step("read"))).toBe("reading your pages");
  expect(handDoingWords(step("command"))).toBe("drawing");
  expect(handDoingWords(step("edit"))).toBe("drawing");
  expect(handDoingWords(step("look"))).toBe("looking at the page");
  expect(handDoingWords({ kind: "thinking", thought: "Maybe a warmer ground" })).toBe("thinking");
  expect(handDoingWords({ kind: "after" })).toBe("waiting for its subagents");
  expect(handDoingWords({ kind: "stopping" })).toBe(null);
  expect(handDoingWords({ kind: "away", words: "Juno restarts" })).toBe(null);
});
