import { expect, it } from "vite-plus/test";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { previewBuildParts, reviewPreviewOf } from "./partLook.ts";
import { standingLiterals as L, stoppedWorkBuild } from "./standingLiterals.ts";

const at = "2026-11-27T12:00:00Z";

// witness: packages/client-runtime/src/zerops/partLook.ts | partOf(result.part).result = result; → if (result.outcome !== "failed") partOf(result.part).result = result;
it("ZV241: A review shows the parts and steps HQ recorded for the Preview; breaks: the sheet shows a step the build never ran or hides the failed part.", () => {
  const build = {
    id: "rebuild-7",
    repo: "web",
    number: 7,
    head: "a".repeat(40),
    origin: "rebuild",
    version: 2,
    state: "failed",
    at,
    steps: [
      { part: "webstage", phase: "build", state: "passed" },
      { part: "webstage", phase: "deploy", state: "failed" },
    ],
    parts: [
      {
        part: "webstage",
        setup: "web",
        stage: "webstage.example",
        outcome: "failed",
        phase: "deploy",
        reason: "The image was refused.",
      },
      { part: "apistage", setup: "api", stage: "apistage.example", outcome: "not_run" },
    ],
  } satisfies NonNullable<HqChange["previewBuild"]>;
  expect(previewBuildParts(build)).toEqual([
    { name: "webstage", result: build.parts[0], steps: build.steps },
    { name: "apistage", result: build.parts[1], steps: [] },
  ]);
  expect(previewBuildParts({ ...build, parts: [], steps: [] })).toEqual([]);
  expect(previewBuildParts({ ...build, parts: [] })).toEqual([
    { name: "webstage", steps: build.steps },
  ]);
});

// witness: packages/client-runtime/src/zerops/partLook.ts | build?.state === "queued" → build?.state === "unavailable"
it("ZV379: Every ended work build closes a retained active check, saying stopped only for Stop and otherwise that it did not finish", () => {
  const [building] = previewBuildParts({ ...stoppedWorkBuild, state: "building" });
  const [queued] = previewBuildParts({ ...stoppedWorkBuild, state: "queued" });
  const [stopped] = previewBuildParts(stoppedWorkBuild);
  const ended = (["passed", "failed", "unavailable", "void"] as const).map((state) =>
    previewBuildParts({ ...stoppedWorkBuild, state }).at(0),
  );

  expect(building?.steps).toEqual(stoppedWorkBuild.steps);
  expect(queued?.steps).toEqual(stoppedWorkBuild.steps);
  expect(stopped?.steps).toEqual([{ ...stoppedWorkBuild.steps[0], state: "stopped" }]);
  for (const part of ended)
    expect(part?.steps).toEqual([{ ...stoppedWorkBuild.steps[0], state: "unfinished" }]);
});

// witness: packages/client-runtime/src/zerops/partLook.ts | preview.number === link.number && → preview.number !== link.number &&
it("ZV242: A Preview points to the recorded version of this change on its recorded part; breaks: the review opens another change's Preview or labels unaccepted work as a version.", () => {
  expect(
    reviewPreviewOf({ appId: "app", repo: "web", number: 7 }, [
      L.previewBirth,
      L.previewWork,
      L.previewUnknown,
      L.previewUnpassed,
      { ...L.previewVersion, repo: "api" },
      { ...L.previewVersion, number: 9 },
      L.previewVersion,
      { ...L.previewVersion, part: "second-web", version: 2 },
    ]),
  ).toEqual([
    { service: "web", version: 3 },
    { service: "second-web", version: 2 },
  ]);
});
