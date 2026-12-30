import type { EnvironmentSlotRow } from "@t3tools/client-runtime/zerops";
import { expect, it } from "vite-plus/test";

import { productionFirst } from "./projectPage.logic";

// witness: apps/web/src/components/zerops/project/projectPage.logic.ts | slot.kind !== "slot" || → true ||
it("WPJ-HIDDEN: A place Zerops hides from the reader stands in its tier's seat on the project's page; breaks: the page says Production is not live yet to somebody who only cannot see it", () => {
  const seat = (tier: "stage" | "production"): EnvironmentSlotRow => ({
    kind: "slot",
    tier,
    name: tier,
    line: "Not live yet",
    add: false,
  });
  const stage = { kind: "environment", tier: "stage", id: "qa", note: undefined } as const;
  const live = { kind: "hidden", tier: "production" } as const;
  const other = { kind: "hidden", tier: "stage" } as const;
  const said = (
    slots: ReadonlyArray<EnvironmentSlotRow>,
    hidden: Parameters<typeof productionFirst>[1],
  ) =>
    productionFirst(slots, hidden).map((place) => [
      place.kind,
      "tier" in place ? place.tier : "stage",
    ]);
  expect(said([seat("stage"), seat("production")], [other, live])).toEqual([
    ["hidden", "production"],
    ["hidden", "stage"],
  ]);
  expect(said([stage, seat("production")], [live, other])).toEqual([
    ["hidden", "production"],
    ["environment", "stage"],
    ["hidden", "stage"],
  ]);
  expect(said([seat("stage"), seat("production")], [other])).toEqual([
    ["slot", "production"],
    ["hidden", "stage"],
  ]);
});
