import type { VaultWrite } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { reviewAfter, VAULT_MASK } from "./vault/vaultReview.logic";

const add = (key: string, sensitive = false): VaultWrite => ({
  kind: "add",
  key,
  value: `typed-${key}`,
  sensitive,
});

// witness: apps/web/src/components/zerops/vault/vaultReview.logic.ts | key !== undefined && hidden.has(key) → false
it("MN-VAULTREVIEWLEFT: A review Zerops took in part keeps the changes it did not take with their typed values, and its text offers no saved one again; breaks: a refused value is gone with the review, or going back to the text saves the others twice", () => {
  const review = {
    scopeId: "shared",
    opened: [],
    text: { plain: "A=typed-A\nB=typed-B", sensitive: "S=typed-S\nT=typed-T" },
    writes: [add("A"), add("B"), add("S", true), add("T", true)],
    unsaved: new Set<string>(),
  };
  const tried = ["A", "B", "S", "T"];
  expect(reviewAfter(review, tried, new Set(["A", "S"]))).toEqual({
    scopeId: "shared",
    opened: [
      { key: "A", sensitive: false, value: "typed-A" },
      { key: "S", sensitive: true, value: null },
    ],
    text: { plain: review.text.plain, sensitive: `S=${VAULT_MASK}\nT=typed-T` },
    writes: [add("B"), add("T", true)],
    unsaved: new Set(["B", "T"]),
  });
  expect(reviewAfter(review, tried, new Set(tried))).toBeNull();
});
