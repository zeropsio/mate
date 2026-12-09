import { expect, it } from "vite-plus/test";

import { productionWords } from "./ask.logic";

// witness: apps/web/src/components/ask/ask.logic.ts | !isProduction(where) || /\bproduction\b/iu.test(title) → !isProduction(where)
it("AK+1: An ask that acts on production says so once in its words, on its line where its title does not say production and nowhere else where it does; breaks: a production ask reads production twice, in its title and again on its line", () => {
  const where = { scope: "production", detail: "db" } as const;
  expect(productionWords(where, "Show DATABASE_PASSWORD from Production")).toBeNull();
  expect(productionWords(where, "Set STRIPE_SECRET_KEY for every app")).not.toBeNull();
  expect(productionWords({ scope: "stage", detail: "db" }, "Restart db")).toBeNull();
});
