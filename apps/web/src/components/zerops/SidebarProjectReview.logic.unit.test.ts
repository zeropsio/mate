import { mateStandingRows, mateStandingStrip } from "@t3tools/client-runtime/zerops";
import { pillStandingStates } from "@t3tools/client-runtime/zerops/__fixtures__/mateStanding";
import {
  colleagueStandingLiterals,
  navigationStandingLiterals,
  theoStandingLiterals,
} from "@t3tools/client-runtime/zerops/standingLiterals";
import { expect, it } from "vite-plus/test";

import { mateHeaderReview } from "./SidebarProjectReview.logic";

const reader = { mateName: "Wren", person: () => undefined, clock: () => "" };

// witness: apps/web/src/components/zerops/SidebarProjectReview.logic.ts | const asking = rows.filter((row) => row.asks).length; → const asking = rows.filter((row) => row.button === "Review").length;
it("MN+1: The chat pill counts all and only the rows HQ says ask this reader and lists them in strip order; breaks: a quiet merger's Review adds to the pill count", () => {
  const sets = [
    [],
    ...navigationStandingLiterals.map((change) => [change]),
    navigationStandingLiterals,
    theoStandingLiterals.waiting,
    theoStandingLiterals.settled,
    colleagueStandingLiterals,
  ];
  for (const changes of sets) {
    const rows = mateStandingRows(changes, reader);
    const pill = mateHeaderReview(rows, reader.mateName);
    const strip = mateStandingStrip(rows, reader.mateName, false);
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

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | kind: change.standing?.draft == null ? "change" : "draft", → kind: change.standing?.draft == null && change.standing?.change?.kind !== "newer-work" ? "change" : "draft",
it("MN+2: A colleague's strip and pill list accepted changes without surfacing private drafts; breaks: newer work draws a draft row for a colleague", () => {
  const rows = mateStandingRows(pillStandingStates["P-colleague"]!.changes, reader);
  const pill = mateHeaderReview(rows, reader.mateName);
  const strip = mateStandingStrip(rows, reader.mateName, true);
  const expected = [
    [2, "change", "View"],
    [1, "change", "Review"],
  ];
  expect(pill?.rows.map((row) => [row.number, row.kind, row.button])).toEqual(expected);
  expect(strip?.lines.map((row) => [row.number, row.kind, row.button])).toEqual(expected);
  expect([pill?.word, pill?.count, strip?.asking.length, strip?.reviewAll]).toEqual([
    "View",
    2,
    0,
    false,
  ]);
});
