import { expect, it } from "vite-plus/test";

import { usageTokensKnown } from "./state/usage.logic";

const totals = (tokens: string, records: string, unknownComponents: string) => ({
  tokens,
  uncachedInput: "0",
  cachedInput: "0",
  cacheCreation: "0",
  output: tokens,
  reasoning: "0",
  records,
  unknownComponents,
});

// witness: apps/web/src/state/usage.logic.ts | return totals.tokens !== "0" || totals.unknownComponents === "0"; → return totals.unknownComponents === "0";
it("RP-TOKENSUNREPORTED: A usage row whose every turn reported no tokens has an unknown token count, while a row with tokens, a split only partly known included, and a row of turns that used none have known counts; breaks: an agent that tells no tokens reads as zero tokens, or a Codex row with an unknown cache split reads as not reported", () => {
  expect(usageTokensKnown(totals("0", "5", "5"))).toBe(false);
  expect(usageTokensKnown(totals("9586", "3", "1"))).toBe(true);
  expect(usageTokensKnown(totals("0", "2", "0"))).toBe(true);
});
