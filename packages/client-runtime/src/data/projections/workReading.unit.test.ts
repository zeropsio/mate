import type { HqChange } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import {
  changeDetailLiteral,
  navigationStandingLiteral,
  standingLiterals,
} from "../../zerops/standingLiterals.ts";
import { handedReading } from "./work/__fixtures__/handedWork.ts";
import { setupChangeOf, workUnreadOf } from "./work/workReading.ts";
import { DESIGN_CHANGE_TITLE } from "@t3tools/shared/hqRecipe";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";

// witness: packages/client-runtime/src/data/projections/work/workReading.ts |     return change === undefined ? [] : [fold === undefined ? change : { ...change, fold }]; →     return change === undefined ? [] : [change];
it("PJ-FOLDJOIN: A Mate's reading of its changes says, on each, where its work went, from the same records the application's folds read: a Draft another holds names its holder, the holder names none; breaks: a conversation draws a card of its own, or an ended Dropped row, for work that went into another Draft", () => {
  const holder = {
    ...navigationStandingLiteral(8, "Filter", standingLiterals.ready),
    holds: [{ number: 7, admitted: "combined" as const }],
  };
  const held = { ...navigationStandingLiteral(7, "Colours", standingLiterals.ready), heldBy: 8 };
  const reading = handedReading({
    rows: [holder, held],
    ended: [changeDetailLiteral(holder), changeDetailLiteral(held)],
    mate: { id: "mate", name: "Opal", tint: "violet" },
    userId: "ada",
  });
  expect(reading.changes.map(({ number, fold }) => [number, fold])).toEqual([
    [8, undefined],
    [7, { into: 8 }],
  ]);
});

// witness: packages/client-runtime/src/data/projections/work/changeRecordDrawn.ts | Date.parse(detail.updatedAt) > Date.parse(listed.updatedAt) ? undefined : listed; → listed;
it("PJ-NEWERRECORD: A change navigation still lists stands from its detail record where that record is newer, offers and all, and from navigation's row while they are the same moment; breaks: after a press HQ answered, the card offers Merge again for a moment until navigation catches up", () => {
  const listed = navigationStandingLiteral(8, "Filter", standingLiterals.readyMergeFirst);
  const sentBack = {
    ...changeDetailLiteral(navigationStandingLiteral(8, "Filter", standingLiterals.conflictAuthor)),
    updatedAt: "2026-01-15T08:16:00.000Z",
  };
  const mate = { id: "mate", name: "Opal", tint: "violet" } as const;
  const offers = (ended: ReadonlyArray<HqChange>) =>
    handedReading({ rows: [listed], ended, mate }).changes.map(({ may }) => may);
  expect([offers([changeDetailLiteral(listed)]), offers([sentBack])]).toEqual([
    [listed.may],
    [sentBack.may],
  ]);
});

// witness: packages/client-runtime/src/data/projections/work/workReading.ts |   if ((sources.undecoded ?? 0) > 0) return []; →   if ((sources.undecoded ?? 0) < 0) return [];
it("PJ-UNDECODED: A Draft HQ's detail sent but this build could not read counts as read: its Work verdict is waited for no longer; breaks: a press on a Draft HQ sent in a shape this build cannot read waits twenty seconds before its sheet opens", () => {
  const read = navigationStandingLiteral(8, "Filter", standingLiterals.ready);
  const dropped = navigationStandingLiteral(9, "Colours", standingLiterals.ready);
  expect(
    workUnreadOf([8, 9], {
      rows: [read, dropped],
      ended: [changeDetailLiteral(read)],
      undecoded: 1,
    }),
  ).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/work/workReading.ts |   if (ended === undefined) return asked; →   if (ended === undefined) return [];
it("PJ-VERDICTUNREAD: A Mate's reading of its changes says which of them HQ's detail has not read a Work verdict of: all while the detail is unread, then a Draft navigation lists before the detail has caught up with it; breaks: a press on a Draft's number in a conversation opened before its detail is read opens the sheet, and the card pops in a moment later", () => {
  const read = navigationStandingLiteral(8, "Filter", standingLiterals.ready);
  const fresh = navigationStandingLiteral(9, "Colours", standingLiterals.ready);
  const mate = { id: "mate", name: "Opal", tint: "violet" } as const;
  expect([
    handedReading({ rows: [read, fresh], mate }).unread,
    handedReading({ rows: [read, fresh], ended: [changeDetailLiteral(read)], mate }).unread,
    handedReading({
      rows: [read, fresh],
      ended: [changeDetailLiteral(read), changeDetailLiteral(fresh)],
      mate,
    }).unread,
  ]).toEqual([[8, 9], [9], []]);
});

// witness: packages/client-runtime/src/data/projections/work/workReading.ts |         detail?.state === "merged" || detail?.state === "closed" →         detail?.state === "merged" || (detail?.state === "closed" && detail.task == null)
it("PJ-CLOSEDTASK: A task's change HQ closed stays in its Mate's reading, dropped or carried by another change's landing and merged with it; breaks: a task's Draft the person dropped, or one a landing carried, leaves nothing in its conversation, whose last words still call it ready", () => {
  const draft = navigationStandingLiteral(7, "Colours", standingLiterals.ready);
  const task = {
    id: "colours",
    title: "Colours",
    source: { kind: "board", putBy: "ada", title: "Colours" },
  } as const;
  const closed = {
    ...changeDetailLiteral(draft),
    state: "closed" as const,
    closedAt: "2026-12-16T10:01:00Z",
    task,
  } satisfies HqChange;
  const readingOf = (detail: HqChange) =>
    handedReading({
      rows: [],
      ended: [detail],
      mate: { id: "mate", name: "Opal", tint: "violet" },
    }).changes.map(({ number, fold }) => [number, fold]);
  expect([readingOf(closed), readingOf({ ...closed, landedWith: 8 })]).toEqual([
    [[7, undefined]],
    [[7, { into: 8, carried: true, unlisted: true }]],
  ]);
});

// witness: packages/client-runtime/src/data/projections/work/workReading.ts | repos: judgedRepos(navigation.repos, detail.repos) → repos: navigation.repos
it("PJ-JUDGED: A change navigation lists says how it merges into each repository as its detail record at the same moment judges it, which navigation never carries; an older record judges nothing of it; breaks: a change main already holds whole waits on its card for a merger for good", () => {
  const listed = navigationStandingLiteral(5, "Colours", standingLiterals.ready);
  const detail = changeDetailLiteral(listed);
  const judged = {
    ...detail,
    repos: detail.repos.map((entry) => ({ ...entry, mergeability: "empty" as const })),
  };
  const readingOf = (ended: HqChange) =>
    handedReading({
      rows: [listed],
      ended: [ended],
      mate: { id: "mate", name: "Opal", tint: "violet" },
    }).changes.flatMap(({ repos }) =>
      repos.map((entry) => ("mergeability" in entry ? entry.mergeability : undefined)),
    );
  expect(readingOf(judged)).toEqual(["empty"]);
  expect(readingOf({ ...judged, updatedAt: "2020-01-01T00:00:00Z" })).toEqual([undefined]);
});

// witness: packages/client-runtime/src/data/projections/work/workReading.ts | .filter((change) => isRecipeChange(change) && !isDesignChange(change)) → .filter((change) => isRecipeChange(change))
it("PJ-SETUPCHANGE: The application's setup change is its open recipe change, never a code Draft that adds a part beside its code, nor a design's own; breaks: a new Mate waits for a design to merge as if it were the setup it starts from", () => {
  const code = navigationStandingLiteral(8, "Filter", standingLiterals.ready);
  const adding = { ...code, repos: [...code.repos, { repo: RECIPE_REPO, hasHead: true }] };
  const recipe = {
    ...navigationStandingLiteral(9, "Cache", standingLiterals.ready),
    repos: [{ repo: RECIPE_REPO, hasHead: true }],
  };
  const design = {
    ...navigationStandingLiteral(7, `${DESIGN_CHANGE_TITLE}Checkout`, standingLiterals.ready),
    repos: recipe.repos,
  };
  expect(setupChangeOf([design, adding, recipe])?.number).toBe(9);
  expect(setupChangeOf([design, adding])).toBeUndefined();
});
