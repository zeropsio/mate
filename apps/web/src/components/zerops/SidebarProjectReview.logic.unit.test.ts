import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { mateDot, currentWorkLine } from "@t3tools/client-runtime/zerops";
import {
  menuStandingLiterals,
  navigationOfOverviewLiteral,
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { expect, it } from "vite-plus/test";

import { applicationChangeStandings } from "./SidebarProjectReview.logic";

function selectedWorkLine(changes: ReadonlyArray<HqNavigationChange>) {
  const change = changes[0];
  if (change === undefined) return undefined;
  const key = `c:${change.number}`;
  return currentWorkLine(
    {
      work: {
        key,
        state: "making",
        standing: change.standing,
        title: "Refresh the welcome page",
        liveTag: null,
        busy: [],
        failed: [],
      },
    },
    changes,
    change.asks ? { [key]: { kind: "review", since: change.updatedAt } } : {},
  );
}

// witness: packages/client-runtime/src/zerops/mateLine.ts | ask: asked[work.key] ?? null, → ask: null,
it("MN215: An open Draft gives the HQ reader their turn and shows its ready wording to a colleague", () => {
  const [, authorDraft] = menuStandingLiterals.application;
  const author = navigationOfOverviewLiteral(authorDraft);
  const colleague = navigationOfOverviewLiteral(menuStandingLiterals.colleagueDraft);
  const line = selectedWorkLine([colleague]);
  expect(line).toMatchObject({ asks: false });
  expect(selectedWorkLine([author])?.word).toBe(line?.word);
  expect(selectedWorkLine([author])).toMatchObject({ asks: true });
  expect(mateDot(line, false)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/SidebarProjectReview.logic.ts | return changes?.filter((change) => !isRecipeChange(change)); → return changes?.filter((change) => !change.repos.some(({ repo }) => repo === "group"));
it("MN230: The application menu takes its Mate standings from code changes, one that adds a part among them; breaks: a code Draft that adds a part drops out of the menu", () => {
  const [, draft] = menuStandingLiterals.application;
  const change = navigationOfOverviewLiteral(draft);
  const recipeStandings = applicationChangeStandings([
    { ...change, repos: [{ repo: RECIPE_REPO, hasHead: true }] },
  ]);
  expect(recipeStandings).toEqual([]);

  const adding = { ...change, repos: [...change.repos, { repo: RECIPE_REPO, hasHead: true }] };
  expect(applicationChangeStandings([change, adding])).toEqual([change, adding]);
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | free?.mine === true → false
it("MN-MENUREPAIR: The menu's row of a Mate marks a change GitHub holds as waiting on the reader who may repair the connection, and on nobody else, though Needs you counts the repair once for the organization; breaks: the Board and the Mate's bar say your turn and the menu says nothing", () => {
  const line = (asks: boolean) => {
    const change = {
      ...navigationStandingLiteral(5, "Colours", standingLiterals.blockedGitHubDisconnected),
      asks,
    };
    const { key, title, state } = change.work!;
    return currentWorkLine(
      {
        work: { key, title, state, standing: change.standing, liveTag: null, busy: [], failed: [] },
        open: { making: [], checked: [key] },
      },
      [change],
      {},
    );
  };
  expect([line(true)?.asks, line(true)?.count?.waits]).toEqual([true, true]);
  expect(mateDot(line(true), false)).toBe("attention");
  expect([line(false)?.asks, line(false)?.count?.waits]).toEqual([false, false]);
});
