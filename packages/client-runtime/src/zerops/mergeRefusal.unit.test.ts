import { expect, it } from "vite-plus/test";

import { mergeRefusalWords } from "./mergeRefusal.ts";

const none = () => undefined;

// witness: packages/client-runtime/src/zerops/mergeRefusal.ts | return "Something failed on Mate's side."; → return cause.message;
it("ZV-MERGE-CAUSE: The line of a refused Merge says in the page's words what could not be read, never HQ's name for its own step, and says a missing answer once; breaks: a person reads that a recipe could not be validated, or that the history check on the box failed", () => {
  expect(mergeRefusalWords({ reason: "recipe_validation_unavailable" }, none)).toBe(
    "Zerops did not answer, so the project's setup files couldn't be checked.",
  );
  expect(
    mergeRefusalWords(
      {
        reason: "github_refused",
        cause: { step: "hq", message: "the history check on the box failed" },
      },
      none,
    ),
  ).toBe("The merge never reached GitHub. Something failed on Mate's side.");
  expect(
    mergeRefusalWords(
      {
        reason: "github_unreachable",
        cause: { step: "github", message: "the pull read got no answer" },
      },
      none,
    ),
  ).toBe("GitHub did not answer.");
});
