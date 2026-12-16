import { expect, it } from "vite-plus/test";

import {
  changeDetailLiteral,
  navigationStandingLiteral,
  standingLiterals,
} from "../../zerops/standingLiterals.ts";
import { handedReading } from "./work/__fixtures__/handedWork.ts";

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
