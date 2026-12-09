import { expect, it } from "vite-plus/test";

import { changeTokenFace } from "./changeToken.ts";

// witness: packages/client-runtime/src/zerops/work/changeToken.ts |   if ((work.failed?.length ?? 0) > 0) →   if ((work.failed?.length ?? 0) > 1)
it("WSA164: A change's token, which its reply's #N, its Draft's link, its card and its side-panel tab all wear, stands at the stop HQ's Work state lights, failed where HQ's Work lists a failure, and with no title and no stop lit before HQ answers; breaks: a reply's #N wears In progress ink while its check has failed, or names \"Change #2\" beside its own #2", () => {
  const title = "Bun weather dashboard";
  const faces = [
    changeTokenFace(2, { state: "making", title, failed: [] }),
    changeTokenFace(2, { state: "checked", title }),
    changeTokenFace(2, { state: "making", title, failed: ["preview"] }),
    changeTokenFace(2, { state: "live", title }),
    changeTokenFace(2, { state: "unknown", title: "Work details unavailable" }),
    changeTokenFace(2, undefined),
  ].map(({ state, stop, title }) => [state, stop, title]);
  expect(faces).toEqual([
    ["phase", 1, title],
    ["phase", 2, title],
    ["failed", 1, title],
    ["phase", 4, title],
    ["reading", 0, undefined],
    ["reading", 0, undefined],
  ]);
});
