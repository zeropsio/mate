import { expect, it } from "vite-plus/test";

import { flowChange } from "@t3tools/client-runtime/zerops";
import { WORK_CARD_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  navigationStandingLiteral,
  overviewStandingLiterals as literals,
  standingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { stageNextTitle } from "./place/placePage.logic";

const withWork = (change: HqChange): HqChange => ({
  ...change,
  work: navigationStandingLiteral(change.number, change.title, change).work!,
});

// witness: apps/web/src/components/zerops/place/placePage.logic.ts |   return asking > 0 ? `${said(asking)} waiting on you for ${stage}` : `${said(open.length)} open`; →   return asking > 0 ? `${said(asking)} waiting on you for ${stage}` : `${said(open.map(flowWorkStep).filter((step) => step.cell === "C3" || step.cell === "C5").length)} ready to merge`;
it("MN541: A place page's title says a change is ready to merge to nobody HQ does not ask to merge it; breaks: a colleague who may not merge reads 2 changes ready to merge above work only its merger merges", () => {
  const [, accepted] = literals.author;
  const checked = (number: number) =>
    flowChange(
      withWork({ ...accepted, ...standingLiterals.mergeableOtherMerger, number, asks: false }),
      "https://hq.example",
    );
  expect(stageNextTitle([checked(1), checked(2)], new Set(), "Stage").toLowerCase()).not.toContain(
    WORK_CARD_WORDS.readyToMerge.toLowerCase(),
  );
});
