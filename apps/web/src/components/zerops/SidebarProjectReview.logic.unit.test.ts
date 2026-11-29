import { mateStandingRows, mateStandingStrip } from "@t3tools/client-runtime/zerops";
import {
  navigationStandingLiterals,
  theoStandingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";

import { mateHeaderReview } from "./SidebarProjectReview.logic";

const reader = { mateName: "Wren", person: () => undefined, clock: () => "" };

// witness: apps/web/src/components/zerops/SidebarProjectReview.logic.ts | const asking = rows.filter((row) => row.asks).length; → const asking = rows.filter((row) => row.button === "Review").length;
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
    if (strip === undefined) {
      expect(pill).toBeUndefined();
      continue;
    }
    const asks = strip.asking.length;
    const counted = asks > 0 ? asks : strip.rows.length;
    expect([pill?.word, pill?.count, pill?.quiet]).toEqual([
      asks > 0 ? "Review" : "View",
      counted > 1 ? counted : undefined,
      asks === 0,
    ]);
    expect(pill?.rows.map((row) => [row.number, row.button])).toEqual(
      strip.rows.map((row) => [row.number, row.button]),
    );
  }
});
