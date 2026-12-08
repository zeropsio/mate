import { expect, it } from "vite-plus/test";

import { flowChange } from "@t3tools/client-runtime/zerops";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  navigationStandingLiteral,
  overviewStandingLiterals as literals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { placeAbsent, stageNextTitle } from "./place/placePage.logic";

const withWork = (change: HqChange): HqChange => ({
  ...change,
  work: navigationStandingLiteral(change.number, change.title, change).work!,
});

// witness: apps/web/src/components/zerops/place/placePage.logic.ts | return input.environmentsTold && input.inventoryRead && input.legacyStops === 0; → return false;
it("MN133: A place's address that names no place of its project says so once HQ told the project's environments and the inventory is read, and waits until both are; breaks: a removed place's link, or an address this version has no page for, stands in with a skeleton forever", () => {
  expect([
    placeAbsent({ environmentsTold: true, inventoryRead: true, legacyStops: 0 }),
    placeAbsent({ environmentsTold: false, inventoryRead: true, legacyStops: 0 }),
    placeAbsent({ environmentsTold: true, inventoryRead: false, legacyStops: 0 }),
    placeAbsent({ environmentsTold: true, inventoryRead: true, legacyStops: 1 }),
  ]).toEqual([true, false, false, false]);
});

// witness: apps/web/src/components/zerops/place/placePage.logic.ts |   return asking > 0 ? `${said(asking)} waiting on you for ${stage}` : `${said(open.length)} open`; →   return asking > 0 ? `${said(asking)} waiting on you for ${stage}` : `${said(rows.filter((step) => step.cell === "C3" || step.cell === "C5").length)} ready to merge`;
it("MN541: A place page's title says a change is ready to merge to nobody HQ does not ask to merge it; breaks: a colleague who may not merge reads 2 changes ready to merge above work only its merger merges", () => {
  const [, accepted] = literals.author;
  const checked = (number: number) =>
    flowChange(
      withWork({ ...accepted, ...standingLiterals.mergeableOtherMerger, number, asks: false }),
      "https://hq.example",
    );
  expect(stageNextTitle([checked(1), checked(2)], "Stage").toLowerCase()).not.toContain(
    WORK_CARD_WORDS.readyToMerge.toLowerCase(),
  );
});
