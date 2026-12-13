import type { HqRun } from "@t3tools/shared/hqChanges";
import { expect, it } from "vite-plus/test";

import { mainPreviewFailure } from "./mainPreview.ts";

const run = (slot: HqRun["slot"], part: string, state: HqRun["state"]) => ({ slot, part, state });

// witness: packages/client-runtime/src/zerops/mainPreview.ts |     if (run.slot === "main" && run.state === "failed") parts.add(partName(run.part)); →     if (run.slot !== "dev" && run.state === "failed") parts.add(partName(run.part));
it("ZV602: A Mate's main's preview stands failed for exactly the parts whose main run its runs report says failed, each by the part's name; a change's own failed preview, and a main's preview building, asleep or unread, name none; breaks: one change's failed check reads on every open change as main not building", () => {
  expect([
    mainPreviewFailure([
      run("main", "apistage", "failed"),
      run("main", "webstage", "running"),
      run("preview", "webstage", "failed"),
      run("main", "dbstage", "building"),
      run("main", "jobstage", "asleep"),
      run("main", "mailstage", "unknown"),
    ]),
    mainPreviewFailure([run("preview", "apistage", "failed"), run("main", "apistage", "running")]),
    mainPreviewFailure(undefined),
  ]).toEqual([{ parts: ["api"] }, undefined, undefined]);
});
