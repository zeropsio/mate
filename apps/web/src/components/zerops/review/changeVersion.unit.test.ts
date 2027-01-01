import { expect, it } from "vite-plus/test";
import { handBuildId, handOffers, now } from "@t3tools/shared/__fixtures__/changeOffers";
import { changeSheetOf } from "@t3tools/client-runtime/data/changeSheet";
import {
  CHANGE_SHEET_KIT,
  changeSheetKit,
} from "@t3tools/client-runtime/data/projections/work/__fixtures__/changeSheet";

// witness: packages/client-runtime/src/zerops/draftLook.ts | const draft = said?.facts.side === "draft" || said?.besideFacts?.side === "draft"; → const draft = said?.besideFacts?.side === "draft";
it("RV-VERSION: Review applies only the selected change's offers.", () => {
  const { detail, sources } = changeSheetKit(
    CHANGE_SHEET_KIT.find(({ id }) => id === "B-rebuilding")!,
  );
  const selectedVersion = detail.change.acceptedVersion!.number;
  const read = (change: typeof detail.change) =>
    changeSheetOf({ ...detail, change }, sources, {
      selectedVersion,
      viewerId: "reader",
      now: 0,
      clock: () => "",
      watching: false,
      asksMate: true,
      asksChange: true,
      canViewBase: true,
      moved: false,
      merging: false,
      builtMs: undefined,
    });
  const latest = {
    ...detail.change,
    base: { number: 7, version: 1 },
    said: handOffers("accept", "drop", "stop"),
    previewBuild: { ...detail.change.previewBuild!, id: handBuildId, version: selectedVersion + 1 },
  };
  const earlier = read(latest);
  expect(earlier.relations).toEqual([]);
  expect(earlier.footPresses).toEqual([]);
  expect(earlier.words.buttons).toEqual([]);
  expect(earlier.checkSteps).toEqual([]);
  expect(earlier.words.basePresses).toEqual([]);
  const selected = read({
    ...latest,
    next: null,
    said: { ...handOffers("rebuild"), now: { ...now, word: "future" }, facts: { side: "change" } },
  });
  expect(selected.words.writes.map(({ press }) => press)).toEqual(["rebuild"]);
  expect(selected.hold?.press?.act).toBe("update-preview");
  expect(selected.words.body).toBe(now.line);
  expect(selected.checkSteps).toEqual([]);
});
