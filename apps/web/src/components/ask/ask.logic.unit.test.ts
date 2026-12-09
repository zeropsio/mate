import { expect, it } from "vite-plus/test";

import { productionWords } from "./ask.logic";

// witness: apps/web/src/components/ask/ask.logic.ts | !isProduction(where) || /\bproduction\b/iu.test(title) → !isProduction(where)
it("AK43: An ask that acts on production says so once in its words, on its line where its title does not say production and nowhere else where it does, naming its place only where its title does not; breaks: a production ask reads production twice, in its title and again on its line, or its place twice", () => {
  const where = { scope: "production", detail: "db" } as const;
  expect(productionWords(where, "Show DATABASE_PASSWORD from Production")).toBeNull();
  expect(productionWords(where, "Set STRIPE_SECRET_KEY for every app")).not.toBeNull();
  expect(productionWords({ scope: "stage", detail: "db" }, "Restart db")).toBeNull();
  const everyApp = { scope: "production", detail: "every app" } as const;
  expect(productionWords(everyApp, "Set STRIPE_SECRET_KEY for every app in Contoso")).toBe(
    "In production.",
  );
  expect(productionWords(where, "Restart cache")).toBe("In production on db.");
  expect(productionWords({ scope: "production", detail: "api" }, "Speed up rapid checkout")).toBe(
    "In production on api.",
  );
});
