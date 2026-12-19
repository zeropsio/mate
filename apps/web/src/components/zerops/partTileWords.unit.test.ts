import { expect, it } from "vite-plus/test";

import { partTileWords } from "./addresses/partMark.logic";

const address = {
  url: "https://appstage-a001.prg1.zerops.app",
  host: "appstage-a001.prg1.zerops.app",
  groupId: "shop",
};

// witness: apps/web/src/components/zerops/addresses/partMark.logic.ts |   if (part.address !== undefined) return part.mark === "running" ? undefined : part.words; →   if (part.address !== undefined) return part.words;
it("MN-TILEWORDS: A part's tile says nothing while it opens and runs, says Asleep while it opens asleep, and while it has nothing to open says what it waits for unless its surface says so, but always that it did not build; breaks: every running tile repeats Running beside the dot that says it", () => {
  const said = (
    words: string,
    mark: "running" | "asleep" | "busy" | "failed",
    opens: boolean,
    surfaceSays: boolean,
  ) => partTileWords(opens ? { words, address, mark } : { words, mark }, surfaceSays);
  expect([
    said("Running", "running", true, false),
    said("Asleep", "asleep", true, false),
    said("Building", "busy", false, false),
    said("Building", "busy", false, true),
    said("Didn't build", "failed", false, true),
  ]).toEqual([undefined, "Asleep", "Building", undefined, "Didn't build"]);
});
