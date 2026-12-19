import { STILL_WAITING } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { revealAskState } from "./reveal.logic";

const asked = {
  decision: undefined,
  by: null,
  at: null,
  authority: { kind: "may" },
} as const;

// witness: apps/web/src/components/zerops/proposal/reveal.logic.ts | words: input.slow ? STILL_WAITING : "Revealing…" → words: "Revealing…"
it("RA-SLOW: A reveal under way says Revealing… for a blip and says it is slow once it has waited past one, still pressed and with nothing else to press; breaks: a reveal Zerops does not answer spins in silence until its failure", () => {
  expect(revealAskState({ ...asked, phase: { kind: "revealing" }, slow: false })).toEqual({
    kind: "working",
    words: "Revealing…",
    pressed: "main",
  });
  expect(revealAskState({ ...asked, phase: { kind: "revealing" }, slow: true })).toEqual({
    kind: "working",
    words: STILL_WAITING,
    pressed: "main",
  });
});
