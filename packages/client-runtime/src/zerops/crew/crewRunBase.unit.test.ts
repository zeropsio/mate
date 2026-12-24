import { crewFenceBaseOf } from "@t3tools/shared/agentCards";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { expect, it } from "vite-plus/test";

import { mateOpenDrafts } from "../projectFlow.ts";
import { navigationStandingLiteral, readyDraftReader } from "../standingLiterals.ts";
import { crewRunBase } from "./crewRunBase.ts";

const open = [
  { repos: [{ repo: "app", hasHead: true }], number: 3, title: "First page" },
  { repos: [{ repo: "app", hasHead: true }], number: 5, title: "Opening hours" },
];
const left = new Set([2, 3, 5]);

// witness: packages/client-runtime/src/zerops/crew/crewRunBase.ts |   const own = [...left].findLast((number) => open?.some((draft) => draft.number === number)); →   const own = [...left].find((number) => open?.some((draft) => draft.number === number));
it("CA-RUNBASE: A crew ask or crew run that names no Draft builds in its conversation's own — the newest of the Mate's open Drafts its runs left — and on main where none they left is open or HQ has not said; a Draft it names stands; breaks: the crew's copies are cut from main, or from an older Draft, beside the Draft the conversation's work lives in", () => {
  expect([
    crewRunBase(crewFenceBaseOf(undefined)!, open, left),
    crewRunBase(undefined, open, new Set([2])),
    crewRunBase(undefined, null, left),
    crewRunBase(crewFenceBaseOf({ number: 3 })!, open, left),
  ]).toEqual([
    { draft: { number: 5 }, chosen: true },
    { draft: undefined, chosen: false },
    { draft: undefined, chosen: false },
    { draft: { number: 3 }, chosen: false },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunBase.ts |   if (named === "main") return { draft: undefined, chosen: false }; →
it('CA-RUNMAIN: A crew ask or crew run whose fence says "main" builds on main even while its conversation left an open Draft, and words that name neither main nor a Draft are no fence; breaks: the Mate asks for new work from main and the crew builds it inside an unrelated Draft', () => {
  expect([crewRunBase(crewFenceBaseOf("main")!, open, left), crewFenceBaseOf("the draft")]).toEqual(
    [{ draft: undefined, chosen: false }, null],
  );
});

// witness: packages/client-runtime/src/zerops/projectFlow.ts |       change.mateProjectId === mateProjectId && change.state === "open" && !isRecipeChange(change), →       change.mateProjectId === mateProjectId && change.state === "open",
it("CA-RUNBASE-SETUP: A crew ask or crew run that names no Draft builds in its conversation's newest open Draft, never in the setup change the conversation proposed after it; breaks: the crew's copies are cut from the setup repository's change, beside the Draft the conversation's work lives in", () => {
  const draft = navigationStandingLiteral(33, "Opening hours", readyDraftReader);
  const setup = {
    ...navigationStandingLiteral(34, "Update cache in the app's environments", readyDraftReader),
    repos: [{ repo: RECIPE_REPO, hasHead: true }],
  };
  expect(crewRunBase(undefined, mateOpenDrafts([draft, setup], "mate"), new Set([33, 34]))).toEqual(
    { draft: { number: 33 }, chosen: true },
  );
});
