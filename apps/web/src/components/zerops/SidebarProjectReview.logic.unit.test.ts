import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import {
  mateDot,
  mateStandingRows,
  mateStandingStrip,
  currentWorkLine,
} from "@t3tools/client-runtime/zerops";
import {
  baseStandingLiterals,
  menuStandingLiterals,
  navigationOfOverviewLiteral,
  navigationStandingLiteral,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { expect, it } from "vite-plus/test";
import { sidebarReviewMarksFixture } from "~/design/sidebar-review-marks.fixtures";

import {
  applicationChangeStandings,
  menuStandingItem,
  reviewMarkOf,
  reviewTagOf,
  workWaitsByMate,
} from "./SidebarProjectReview.logic";

function selectedWorkLine(changes: ReadonlyArray<HqNavigationChange>) {
  const change = changes[0];
  if (change === undefined) return undefined;
  const key = `c:${change.repo}:${change.number}`;
  return currentWorkLine(
    { work: { key, state: "making", standing: change.standing } },
    changes,
    change.asks ? { [key]: { kind: "review", since: change.updatedAt } } : {},
  );
}

const reader = { mateName: "Wren", person: () => undefined, clock: () => "" };

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | if (change.heldBy !== undefined && change.standing?.draft != null) return []; → if (change.heldBy !== undefined && change.standing?.draft == null) return [];
it("MN212: A combination counts as one draft in the strip even when HQ lists all four held drafts; breaks: the strip counts five drafts for one review", () => {
  const { combinedChildren, combinedDraft } = baseStandingLiterals;
  const rows = mateStandingRows([...combinedChildren, combinedDraft], reader);
  const strip = mateStandingStrip(rows, reader.mateName);
  expect(strip?.rows.map(({ number }) => number)).toEqual([combinedDraft.number]);
  expect(strip?.asking.map(({ number }) => number)).toEqual([combinedDraft.number]);
  expect(strip).toMatchObject({ more: 0 });
});

// witness: apps/web/src/components/zerops/SidebarProjectReview.logic.ts | (row) => row.mate ?? null, → () => null,
it("MN311: The project counts Board-only waits and its Mate counts its own Work waits", () => {
  const { changeStandings, groupId, mateProjectId, projectName, work } = sidebarReviewMarksFixture;
  const menu = menuStandingItem({
    change: changeStandings[0]!,
    among: changeStandings,
    groupId,
    by: undefined,
    reader,
  })!;
  const waits = workWaitsByMate(work);
  expect(menu.asks).toBe(true);
  expect(reviewMarkOf([menu], projectName)).toMatchObject({ tone: "neutral", glyph: "circle" });
  expect(reviewMarkOf([menu], projectName, waits.get(null))).toEqual({
    count: 1,
    label: "Tidy the catalogue waits for you",
    tone: "info",
    glyph: "waits",
  });
  expect(reviewMarkOf([], projectName, waits.get(mateProjectId))).toEqual({
    count: 1,
    label: "Add item filters waits for you",
    tone: "info",
    glyph: "waits",
  });
});

// witness: apps/web/src/components/zerops/SidebarProjectReview.logic.ts | count: quiet ? countPast(counted) : counted, → count: countPast(counted),
it("MN310: The menu's Review tag shows one when exactly one change asks the reader, even with other work listed", () => {
  const changes = [
    navigationStandingLiteral(31, "Sort the ports", standingLiterals.mergeableOtherMerger),
    navigationStandingLiteral(32, "Redraw the map legend", standingLiterals.mergeableMergerAsked),
  ];
  const items = changes.flatMap((change) => {
    const item = menuStandingItem({
      change,
      among: changes,
      groupId: "harbor",
      by: undefined,
      reader: { ...reader, userId: "ada" },
    });
    return item === undefined ? [] : [item];
  });
  expect(reviewTagOf(items, "Harbor")).toMatchObject({
    word: "Review",
    count: 1,
    listed: [{ title: "Redraw the map legend" }, { title: "Sort the ports" }],
  });
  const quiet = items.filter((item) => !item.asks);
  expect(reviewTagOf(quiet, "Harbor")).toMatchObject({ quiet: true, count: undefined });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts | ({ standing }) => standing?.draft?.kind === "ready" && standing.change?.kind !== "newer-work", → ({ standing, asks }) => asks === true && standing?.draft?.kind === "ready" && standing.change?.kind !== "newer-work",
it("MN215: An open Draft takes the same Mate line for a colleague without asking them", () => {
  const [, authorDraft] = menuStandingLiterals.application;
  const author = navigationOfOverviewLiteral(authorDraft);
  const colleague = navigationOfOverviewLiteral(menuStandingLiterals.colleagueDraft);
  const line = selectedWorkLine([colleague]);
  expect(line).toMatchObject({ key: selectedWorkLine([author])?.key });
  expect(mateDot(line, false)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/SidebarProjectReview.logic.ts | return changes?.filter(({ repo }) => repo !== RECIPE_REPO); → return changes;
it("MN230: The application menu takes its Mate standings from code changes", () => {
  const [, draft] = menuStandingLiterals.application;
  const change = navigationOfOverviewLiteral(draft);
  const recipeStandings = applicationChangeStandings([{ ...change, repo: RECIPE_REPO }]);
  expect(recipeStandings).toEqual([]);

  const codeStandings = applicationChangeStandings([change]);
  expect(selectedWorkLine(codeStandings ?? [])).toMatchObject({
    key: "ready",
    asks: true,
  });
});
