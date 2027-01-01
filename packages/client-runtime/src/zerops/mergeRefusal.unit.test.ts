import { expect, it } from "vite-plus/test";

import { mergeTooLargeWords } from "./hq/refusals.ts";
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

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | "Automatic merge refused: it is too large for Mate to merge. → "Automatic merge refused: a file is above the merge limit.
it("ZV-MERGE-TOO-LARGE: A merge HQ refused as too large without naming a file's size says the merge is too large; breaks: a merge that needed more memory than Mate has tells the person to resolve a file that does not exist", () => {
  expect(mergeTooLargeWords(undefined, undefined)).toBe(
    "Automatic merge refused: it is too large for Mate to merge. Merge main into the branch and push.",
  );
  expect(mergeRefusalWords({ reason: "too_large" }, none)).toBe(
    "It is too large for Mate to merge. Merge main into the branch and push.",
  );
});

// witness: packages/client-runtime/src/zerops/mergeRefusal.ts | return cause.message; → return undefined;
it("ZV-MERGE-CONNECTION-STOPPED: A merge ended by a stopped GitHub connection says HQ's reason for the stop; breaks: a person reads only that GitHub was disconnected, and not that the app was suspended", () => {
  const said = (message?: string) =>
    mergeRefusalWords(
      {
        reason: "github_disconnected",
        cause: { step: "github", ...(message === undefined ? {} : { message }) },
      },
      none,
    );
  const reason = "GitHub refused the app's access to this repository.";
  expect(said(reason)).toBe(`${said()} ${reason}`);
});
