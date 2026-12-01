import {
  flowChange,
  mateDot,
  mateStandingRows,
  mateStandingStrip,
  mateWorkRows,
  mostUrgentStanding,
} from "@t3tools/client-runtime/zerops";
import {
  baseStandingLiterals,
  mateWorkLiterals,
  menuStandingLiterals,
  navigationOfOverviewLiteral,
  navigationStandingLiteral,
  navigationStandingLiterals,
  overviewStandingLiterals,
  standingLiterals,
  theoStandingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { expect, it } from "vite-plus/test";
import { sidebarReviewMarksFixture } from "~/design/sidebar-review-marks.fixtures";

import {
  applicationChangeStandings,
  applicationWaitingCount,
  mateHeaderReview,
  menuStandingItem,
  reviewItemsByRow,
  reviewMarkOf,
  reviewTagOf,
} from "./SidebarProjectReview.logic";
import { overviewSections } from "./projectAutomation/boardChanges.logic";

const reader = { mateName: "Wren", person: () => undefined, clock: () => "" };

// witness: apps/web/src/components/zerops/SidebarProjectReview.logic.ts | const head = waitingHead(rows); → const head = waitingHead(rows.map((row) => ({ ...row, asks: row.button === "Review" })));
it("MN188: The chat pill counts all and only the rows HQ says ask this reader and lists them in strip order; breaks: a quiet merger's Review adds to the pill count", () => {
  const sets = [
    [],
    ...navigationStandingLiterals.map((change) => [change]),
    navigationStandingLiterals,
    theoStandingLiterals.waiting,
    theoStandingLiterals.settled,
  ];
  for (const changes of sets) {
    const rows = mateStandingRows(changes, reader);
    const pill = mateHeaderReview(rows, reader.mateName);
    const strip = mateStandingStrip(rows, reader.mateName);
    if (strip === undefined || rows.every((row) => row.phraseKey === "working")) {
      expect(pill).toBeUndefined();
      continue;
    }
    const asks = strip.asking.length;
    const counted = asks > 0 ? asks : strip.rows.length;
    expect([pill?.word, pill?.count, pill?.quiet]).toEqual([
      asks > 0 ? "Review" : "View",
      asks > 0 || counted > 1 ? counted : undefined,
      asks === 0,
    ]);
    expect(pill?.rows.map((row) => [row.number, row.button])).toEqual(
      strip.rows.map((row) => [row.number, row.button]),
    );
    expect(pill?.waiting?.queue).toEqual(asks > 1 ? strip.asking : asks === 1 ? [] : undefined);
  }
});

// witness: apps/web/src/components/zerops/SidebarProjectReview.logic.ts | if (inventory === undefined && !rows.some((row) => row.phraseKey !== "working")) return undefined; → if (first === undefined) return undefined;
it("MN238: Work without a draft opens the chat pill's list and contributes no count; breaks: the pill disappears when inventory is the only work", () => {
  const [asking, quiet] = mateWorkLiterals.listChanges;
  const { notDraftYet, lastSeen } = mateWorkRows(mateWorkLiterals.list, [], true);
  const inventory = { rows: notDraftYet, mateName: reader.mateName, lastSeen };
  const cases = [
    { changes: [], inventory: undefined, expected: undefined },
    { changes: [], inventory, expected: { word: "View", quiet: true } },
    { changes: [asking], inventory, expected: { word: "Review", quiet: false } },
    { changes: [quiet], inventory, expected: { word: "View", quiet: true } },
  ];
  for (const input of cases) {
    const rows = mateStandingRows(input.changes, reader);
    const pill = mateHeaderReview(rows, reader.mateName, input.inventory);
    if (input.expected === undefined) {
      expect(pill).toBeUndefined();
    } else {
      expect(pill).toMatchObject({
        ...input.expected,
        count: input.expected.quiet ? undefined : 1,
        rows,
        inventory,
      });
    }
  }
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | if (change.heldBy !== undefined && change.standing?.draft != null) return []; → if (change.heldBy !== undefined && change.standing?.draft == null) return [];
it("MN212: A combination counts as one draft in the strip and pill even when HQ lists all four held drafts; breaks: the strip counts five drafts for one review", () => {
  const { combinedChildren, combinedDraft } = baseStandingLiterals;
  const rows = mateStandingRows([...combinedChildren, combinedDraft], reader);
  const pill = mateHeaderReview(rows, reader.mateName);
  const strip = mateStandingStrip(rows, reader.mateName);
  expect(pill).toMatchObject({ word: "Review", count: 1, quiet: false });
  expect(pill?.rows.map(({ number }) => number)).toEqual([combinedDraft.number]);
  expect(strip?.rows.map(({ number }) => number)).toEqual([combinedDraft.number]);
  expect(strip?.asking.map(({ number }) => number)).toEqual([combinedDraft.number]);
  expect(strip).toMatchObject({ more: 0 });
});

// witness: apps/web/src/components/zerops/SidebarProjectReview.logic.ts | return waiting.length || undefined; → return new Set(waiting.map(({ pull }) => pull.mateProjectId)).size || undefined;
it("MN214: The application's menu counts the changes that ask the reader across Mates, the same changes as in the box of the Board", () => {
  const { author, conflictAuthor, colleague } = overviewStandingLiterals.readers;
  const cases = [
    { userId: "dana", answers: author, expected: 1 },
    { userId: "sam", answers: conflictAuthor, expected: 1 },
    { userId: "ari", answers: colleague, expected: 0 },
    { userId: "dana", answers: menuStandingLiterals.application, expected: 3 },
  ];
  for (const { userId, answers, expected } of cases) {
    const { waiting } = overviewSections({
      changes: answers.map((answer) => flowChange(answer, "https://hq.example")),
      mateOf: (projectId) =>
        overviewStandingLiterals.mates.find((mate) => mate.projectId === projectId),
      reader: { ...reader, userId },
    });
    expect(waiting).toHaveLength(expected);
    expect(applicationWaitingCount(answers.map(navigationOfOverviewLiteral))).toBe(
      waiting.length || undefined,
    );
  }
  expect(applicationWaitingCount(undefined)).toBeUndefined();
});

// witness: apps/web/src/components/zerops/SidebarProjectReview.logic.ts | const allOnMate = items.every(({ mateProjectId }) => mateProjectId === soloMateProjectId); → const allOnMate = items.some(({ mateProjectId }) => mateProjectId === soloMateProjectId);
it("MN311: A solo Mate row draws one review mark counting both the application's and its Mate's review requests", () => {
  const { groupId, projectName, mateProjectId, changeStandings } = sidebarReviewMarksFixture;
  const items = changeStandings.flatMap((change) => {
    const item = menuStandingItem({
      change,
      among: changeStandings,
      groupId,
      by: undefined,
      reader,
    });
    return item === undefined ? [] : [item];
  });
  const solo = reviewItemsByRow(items, new Set(), mateProjectId);
  expect([...solo.keys()]).toEqual([undefined]);
  expect(reviewMarkOf(solo.get(undefined) ?? [], projectName)).toMatchObject({
    asks: true,
    count: 2,
  });

  const mateOnly = items.filter((item) => item.mateProjectId === mateProjectId);
  expect([...reviewItemsByRow(mateOnly, new Set(), mateProjectId)]).toEqual([
    [mateProjectId, mateOnly],
  ]);
  expect([...reviewItemsByRow(items, new Set([mateProjectId]), undefined).keys()]).toEqual([
    undefined,
    mateProjectId,
  ]);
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
  const line = mostUrgentStanding([colleague]);
  expect(line).toMatchObject({ key: mostUrgentStanding([author])?.key, count: 1 });
  expect(mateDot(line, false)).toBeUndefined();
  expect(applicationWaitingCount([author])).toBe(1);
  expect(applicationWaitingCount([colleague])).toBeUndefined();
});

// witness: apps/web/src/components/zerops/SidebarProjectReview.logic.ts | return changes?.filter(({ repo }) => repo !== RECIPE_REPO); → return changes;
it("MN230: The application menu takes its waiting count and Mate standings from code changes", () => {
  const [, draft] = menuStandingLiterals.application;
  const change = navigationOfOverviewLiteral(draft);
  const recipeStandings = applicationChangeStandings([{ ...change, repo: RECIPE_REPO }]);
  expect(applicationWaitingCount(recipeStandings)).toBeUndefined();
  expect(recipeStandings).toEqual([]);

  const codeStandings = applicationChangeStandings([change]);
  expect(applicationWaitingCount(codeStandings)).toBe(1);
  expect(mostUrgentStanding(codeStandings ?? [])).toMatchObject({
    key: "ready",
    count: 1,
    asks: true,
  });
});
