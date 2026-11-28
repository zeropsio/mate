import { expect, it } from "vite-plus/test";

import { composerStandingStates } from "./__fixtures__/mateStanding.ts";
import { mateStandingRows, mateStandingStrip } from "./mateNextStep.ts";
import { navigationStandingLiteral, navigationStandingLiterals } from "./standingLiterals.ts";
import { standingRow } from "./standingTable.ts";

const reader = {
  mateName: "Theo",
  person: () => undefined,
  clock: (iso: string) => iso.slice(11, 16),
};

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | if (row === undefined || row.tone === "none" || row.phraseKey === null) return []; → if (row === undefined || row.phraseKey === null) return [];
it("ZV+5: The composer shows HQ's visible standing for each change and clears the strip when HQ gives no standing; breaks: a working draft or last account's row stays on screen", () => {
  for (const change of navigationStandingLiterals) {
    const hq = standingRow(change);
    const strip = mateStandingStrip(mateStandingRows([change], reader), reader.mateName, false);
    if (hq?.tone === "none") {
      expect(strip, change.title).toBeUndefined();
    } else {
      const mayDecide = hq?.presses.includes("merge") || hq?.presses.includes("ask");
      expect(
        strip?.rows.map((row) => [row.number, row.phraseKey, row.button]),
        change.title,
      ).toEqual([[change.number, hq?.phraseKey, change.asks || mayDecide ? "Review" : "View"]]);
      expect(strip?.asking.length, change.title).toBe(Number(change.asks));
      expect(strip?.reviewAll, change.title).toBe(false);
    }
    const unread = navigationStandingLiteral(change.number, change.title, {});
    expect(
      mateStandingStrip(mateStandingRows([unread], reader), reader.mateName, false),
    ).toBeUndefined();
  }
});

// witness: packages/client-runtime/src/zerops/mateNextStep.ts | reviewAll: asking.length > 1, → reviewAll: asking.length > 0,
it("ZV+7: Theo's two drafts keep their own buttons and Review all appears only once both ask; breaks: one draft waiting for a stage produces Review all", () => {
  const waiting = mateStandingStrip(
    mateStandingRows(composerStandingStates["S-theo"]!.changes, reader),
    reader.mateName,
    false,
  );
  const settled = mateStandingStrip(
    mateStandingRows(composerStandingStates["S-theo-after"]!.changes, reader),
    reader.mateName,
    false,
  );
  expect(waiting?.lines.map((row) => [row.number, row.button])).toEqual([
    [2, "Review"],
    [1, "View"],
  ]);
  expect(waiting?.asking.map((row) => row.number)).toEqual([2]);
  expect(waiting?.reviewAll).toBe(false);
  expect(settled?.lines.map((row) => [row.number, row.button])).toEqual([
    [2, "Review"],
    [1, "Review"],
  ]);
  expect(settled?.asking.map((row) => row.number)).toEqual([2, 1]);
  expect(settled?.reviewAll).toBe(true);
});
