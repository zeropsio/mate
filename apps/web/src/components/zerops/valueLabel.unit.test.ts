import { expect, it } from "vite-plus/test";
import { valueLabel } from "./vault/vaultGroups.logic";

// witness: apps/web/src/components/zerops/vault/vaultGroups.logic.ts | if (word === "OAUTH") return "OAuth"; → if (word === "OAUTH") return word;
it("MN-VALUE-NAMES: A value's key reads in words with each name spelled as its owner spells it; breaks: the vault lists the Mate's own sign-in as Claude code OAUTH token", () => {
  expect(valueLabel("CLAUDE_CODE_OAUTH_TOKEN")).toBe("Claude Code OAuth token");
  expect(valueLabel("STRIPE_API_KEY")).toBe("Stripe API key");
});
