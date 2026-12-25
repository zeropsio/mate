import { expect, it } from "vite-plus/test";

import { mateAwayBy } from "./mateOpeningStage";

const stage = { surface: "stage", actions: [], processes: false } as const;
const opening = { ...stage, text: "Wren is opening the conversation.", opening: true } as const;

// witness: apps/web/src/zerops/mateOpeningStage.ts | return !stageOpens(voice) || voice.refusal !== undefined; → return true;
it("CDS-OPENING-DESIGNS: A conversation only opening does not count its Mate as away, until HQ refused it; breaks: every opening beside a Design tab asks HQ for all the project's designs and lets the answers go when the Mate connects", () => {
  expect(mateAwayBy(opening)).toBe(false);
  expect(mateAwayBy({ ...stage, text: null })).toBe(false);
  expect(mateAwayBy({ ...opening, refusal: "The Mate is not yours." })).toBe(true);
});

// witness: apps/web/src/zerops/mateOpeningStage.ts | if (voice.surface !== "stage") return voice.text !== null; → if (voice.surface !== "stage") return false;
it("CDS-AWAY-DESIGNS: A Mate whose stage or banner says it is stopped is away at once, and a silent banner over its conversation is not; breaks: a design left open beside a stopped Mate stays empty", () => {
  expect(mateAwayBy({ ...stage, text: "Wren is stopped." })).toBe(true);
  expect(mateAwayBy({ ...stage, surface: "banner", text: "Wren is stopped." })).toBe(true);
  expect(mateAwayBy({ ...stage, surface: "banner", text: null, actions: ["try-now"] })).toBe(false);
  expect(mateAwayBy({ surface: "none" })).toBe(false);
});
