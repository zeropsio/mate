import { expect, it } from "vite-plus/test";

import { partTileWords } from "./addresses/partMark.logic";

const address = {
  url: "https://appstage-a001.prg1.zerops.app",
  host: "appstage-a001.prg1.zerops.app",
  groupId: "shop",
};

// witness: apps/web/src/components/zerops/addresses/partMark.logic.ts |   return part.words; →   return part.address === undefined ? part.words : undefined;
it("MN-TILEWORDS: A part's tile says how it stands, open or not, and says nothing while it has nothing to open where its surface says what it waits for; breaks: a merged change's app tile, once built and open, is a bare name with no state beside its arrow", () => {
  const said = (words: string, opens: boolean, surfaceSays: boolean) =>
    partTileWords(
      opens ? { words, address, mark: "running" } : { words, mark: "busy" },
      surfaceSays,
    );
  expect([
    said("Running", true, false),
    said("Asleep", true, false),
    said("Running", true, true),
    said("Building", false, false),
    said("Running", false, false),
    said("Building", false, true),
  ]).toEqual(["Running", "Asleep", "Running", "Building", "Running", undefined]);
});
