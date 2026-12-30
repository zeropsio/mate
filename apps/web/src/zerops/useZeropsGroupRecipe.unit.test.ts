import { expect, it } from "vite-plus/test";

import { groupRecipeAnswer } from "./useZeropsGroupRecipe";

// witness: apps/web/src/zerops/useZeropsGroupRecipe.ts | return unread === "pending" || read.read → return read.read
it("CDS-RECIPE-WHY-UNREAD: A recipe just merged is being read, not unreadable; one HQ cannot read or finds too large says which, and only a tier HQ said nothing of in a finished read is unreadable; breaks: New Mate says the setup files can't be read for seconds after every merge", () => {
  const answer = (unread?: "pending" | "unreadable" | "too_large") =>
    groupRecipeAnswer(
      {
        failure: null,
        read: "read",
        recipes: {},
        recipesUnread: unread === undefined ? {} : { stage: unread },
      },
      "stage",
    ).state;
  expect([answer("pending"), answer("unreadable"), answer("too_large"), answer()]).toEqual([
    "loading",
    "unreadable",
    "too_large",
    "unreadable",
  ]);
});
