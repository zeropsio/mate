import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { mateWorkRows, mateWorkStandingRows } from "./SidebarProjectReview.logic";
import { mateDot, currentWorkLine } from "@t3tools/client-runtime/zerops";
import {
  baseStandingLiterals,
  menuStandingLiterals,
  navigationOfOverviewLiteral,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { expect, it } from "vite-plus/test";
import { fixtureWorkAsks } from "~/design/harnessKit";

import { applicationChangeStandings } from "./SidebarProjectReview.logic";

const reader = { mateName: "Wren", person: () => undefined, clock: () => "" };

// witness: apps/web/src/components/zerops/SidebarProjectReview.logic.ts | changes.filter((change) => listed.has(`${change.repo}#${String(change.number)}`)), → changes,
it("MN441: A combination counts as one draft in its Mate's strip, because HQ's open Work lists only the combining Draft; breaks: the strip counts five drafts for one review", () => {
  const { combinedChildren, combinedDraft } = baseStandingLiterals;
  const changes = [...combinedChildren, combinedDraft];
  const open = new Map([
    [
      `c:${combinedDraft.repo}:${String(combinedDraft.number)}`,
      { change: { repo: combinedDraft.repo, number: combinedDraft.number } },
    ],
  ]);
  const rows = mateWorkStandingRows(
    changes,
    open,
    reader,
    mateWorkRows(undefined),
    undefined,
    fixtureWorkAsks(changes),
  );
  expect(rows.map(({ number }) => number)).toEqual([combinedDraft.number]);
  expect(rows.filter((row) => row.asks).map(({ number }) => number)).toEqual([
    combinedDraft.number,
  ]);
});

function selectedWorkLine(changes: ReadonlyArray<HqNavigationChange>) {
  const change = changes[0];
  if (change === undefined) return undefined;
  const key = `c:${change.repo}:${change.number}`;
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

// witness: packages/client-runtime/src/zerops/mateLine.ts | ask: asks?.[work.key] ?? null, → ask: null,
it("MN215: An open Draft gives the HQ reader their turn and shows its ready wording to a colleague", () => {
  const [, authorDraft] = menuStandingLiterals.application;
  const author = navigationOfOverviewLiteral(authorDraft);
  const colleague = navigationOfOverviewLiteral(menuStandingLiterals.colleagueDraft);
  const line = selectedWorkLine([colleague]);
  expect(line).toMatchObject({ asks: false });
  expect(selectedWorkLine([author])?.word).toBe(`${line?.word} · your turn`);
  expect(mateDot(line, false)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/SidebarProjectReview.logic.ts | return changes?.filter(({ repo }) => repo !== RECIPE_REPO); → return changes;
it("MN230: The application menu takes its Mate standings from code changes", () => {
  const [, draft] = menuStandingLiterals.application;
  const change = navigationOfOverviewLiteral(draft);
  const recipeStandings = applicationChangeStandings([{ ...change, repo: RECIPE_REPO }]);
  expect(recipeStandings).toEqual([]);

  const codeStandings = applicationChangeStandings([change]);
  expect(codeStandings).toEqual([change]);
});
