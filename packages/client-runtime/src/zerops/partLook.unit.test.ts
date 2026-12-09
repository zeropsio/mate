import { expect, it } from "vite-plus/test";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { previewBuildParts, reviewPreviewOf } from "./partLook.ts";
import { sitesStandingLiterals, stoppedAcceptBuild } from "./standingLiterals.ts";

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
        repo: "web",
        part: "webstage",
        setup: "webstage",
        role: "changed",
        service: "webc7",
        outcome: "failed",
        phase: "deploy",
        reason: "The image was refused.",
      },
      { repo: "api", part: "apistage", setup: "apistage", role: "caller", outcome: "not_run" },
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
it("ZV379: Every ended Accept build closes a retained active check, saying stopped only for Stop and otherwise that it did not finish", () => {
  const [building] = previewBuildParts({ ...stoppedAcceptBuild, state: "building" });
  const [queued] = previewBuildParts({ ...stoppedAcceptBuild, state: "queued" });
  const [stopped] = previewBuildParts(stoppedAcceptBuild);
  const ended = (["passed", "failed", "unavailable", "void"] as const).map((state) =>
    previewBuildParts({ ...stoppedAcceptBuild, state }).at(0),
  );

  expect(building?.steps).toEqual(stoppedAcceptBuild.steps);
  expect(queued?.steps).toEqual(stoppedAcceptBuild.steps);
  expect(stopped?.steps).toEqual([{ ...stoppedAcceptBuild.steps[0], state: "stopped" }]);
  for (const part of ended)
    expect(part?.steps).toEqual([{ ...stoppedAcceptBuild.steps[0], state: "unfinished" }]);
});

// witness: packages/client-runtime/src/zerops/partLook.ts | return change.open?.slot === "preview" && version !== undefined ? [version] : []; → return version !== undefined ? [version] : [];
it("ZV242: A change's latest Accepted version is on its Preview only while HQ's open is that preview; breaks: the Versions fold marks a version on the Preview after newer work stopped it", () => {
  const { change } = sitesStandingLiterals.version;
  expect(reviewPreviewOf(change)).toEqual([change.acceptedVersion.number]);
  const dev = { slot: "dev", address: "https://webpool-2.example.test", state: "running" } as const;
  expect(reviewPreviewOf({ ...change, open: dev })).toEqual([]);
  expect(reviewPreviewOf({ ...change, open: null })).toEqual([]);
});
