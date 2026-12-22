import { expect, it } from "vite-plus/test";

import { foldedStop } from "./changeFold.ts";
import { changeTokenFace } from "./changeToken.ts";

// witness: packages/client-runtime/src/zerops/work/changeToken.ts |   if (card?.tone === "failed") →   if (card?.tone !== "busy")
it("WSA164: A change's token, which its reply's #N, its Draft's link, its card and its side-panel tab all wear, stands at the stop HQ's Work state lights, failed only where its card stands failed, and with no title and no stop lit before HQ answers; breaks: a reply's #N wears In progress ink while its check has failed, a change brought over before the Preview existed wears a failed glyph in a reply while its sheet stands it In review, or names \"Change #2\" beside its own #2", () => {
  const title = "Bun weather dashboard";
  const faces = [
    changeTokenFace(2, { state: "making", title }, { stop: 1, tone: "busy" }),
    changeTokenFace(2, { state: "checked", title }, undefined),
    changeTokenFace(2, { state: "making", title }, { stop: 1, tone: "failed" }),
    // HQ's Work lists its Preview failed; its card stands it In review, not on the Preview yet.
    changeTokenFace(2, { state: "checked", title }, { stop: 2, tone: "busy" }),
    changeTokenFace(2, { state: "live", title }, { stop: 4, tone: "ok" }),
    changeTokenFace(2, { state: "unknown", title: "Work details unavailable" }, undefined),
    changeTokenFace(2, undefined, undefined),
  ].map(({ state, stop, title }) => [state, stop, title]);
  expect(faces).toEqual([
    ["phase", 1, title],
    ["phase", 2, title],
    ["failed", 1, title],
    ["phase", 2, title],
    ["phase", 4, title],
    ["reading", 0, undefined],
    ["reading", 0, undefined],
  ]);
});

// witness: packages/client-runtime/src/zerops/work/changeToken.ts |     return { state: "ended", stop: 0, number, title: work.title, said: DROPPED_WORD }; →     return { state: "ended", stop: 0, number, title: work.title, said: "Done" };
it("WSA-DROPPED: A change HQ closed without merging wears its ended face, its title kept, and says Dropped; breaks: a dropped Draft's #N in a reply reads Done beside the words that say it is ready", () => {
  const { state, stop, title, said } = changeTokenFace(
    6,
    { state: "ended", title: "Footer" },
    undefined,
  );
  expect([state, stop, title, said]).toEqual(["ended", 0, "Footer", "Dropped"]);
});

// witness: packages/client-runtime/src/zerops/work/changeFold.ts |   return fold.carried === true ? 3 : (holderStop ?? 1); →   return holderStop ?? (fold.carried === true ? 3 : 1);
it("WSA-CARRIEDSTOP: A change another's landing carried stands at Merged on its token, as its ended row stands it, whatever its carrier reached since, while a Draft another open one holds stands where its holder does; breaks: a carried change's #N reads Live in its reply while its own ended row beside it says Merged", () => {
  const carrier = changeTokenFace(8, { state: "live", title: "Filter" }, { stop: 4, tone: "ok" });
  const holder = changeTokenFace(9, { state: "checked", title: "Search" }, undefined);
  const carried = { into: 8, carried: true } as const;
  expect([
    changeTokenFace(7, undefined, undefined, { fold: carried, holder: carrier }).stop,
    foldedStop(carried),
    changeTokenFace(6, undefined, undefined, { fold: { into: 9 }, holder }).stop,
  ]).toEqual([3, 3, 2]);
});
