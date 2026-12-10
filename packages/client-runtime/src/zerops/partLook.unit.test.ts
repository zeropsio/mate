import { expect, it } from "vite-plus/test";
import type { HqChange } from "@t3tools/shared/hqChanges";
import { previewBuildParts, previewCheckUsualMs, reviewPreviewOf } from "./partLook.ts";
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
    { name: "web", result: build.parts[0], steps: build.steps },
    { name: "api", result: build.parts[1], steps: [] },
  ]);
  expect(previewBuildParts({ ...build, parts: [], steps: [] })).toEqual([]);
  expect(previewBuildParts({ ...build, parts: [] })).toEqual([{ name: "web", steps: build.steps }]);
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

// witness: packages/client-runtime/src/zerops/partLook.ts | .slice(0, USUAL_OF) → .slice(0)
it("ZV594: A repository's usual Preview check is the middle of its latest five passed builds, each from its start to its last part's health probe, and none before one passed; breaks: a slow app's bar runs full in a minute, or one ancient build sets the pace forever", () => {
  const passed = (number: number, repo: string, at: string, probedAt: string) =>
    ({
      repo,
      previewBuild: {
        id: `b${String(number)}`,
        repo,
        number,
        head: "a".repeat(40),
        origin: "accept",
        state: "passed",
        at,
        parts: [
          {
            repo,
            part: `${repo}stage`,
            setup: "prod",
            role: "changed",
            outcome: "ok",
            probe: {
              url: "http://web:3000/",
              at: probedAt,
            },
          },
        ],
      },
    }) satisfies Pick<HqChange, "repo" | "previewBuild">;
  const changes = [
    passed(1, "web", "2026-12-01T10:00:00Z", "2026-12-01T11:00:00Z"),
    passed(2, "web", "2026-12-02T10:00:00Z", "2026-12-02T10:09:00Z"),
    passed(3, "web", "2026-12-03T10:00:00Z", "2026-12-03T10:10:00Z"),
    passed(4, "web", "2026-12-04T10:00:00Z", "2026-12-04T10:08:00Z"),
    passed(5, "web", "2026-12-05T10:00:00Z", "2026-12-05T10:18:00Z"),
    passed(6, "web", "2026-12-06T10:00:00Z", "2026-12-06T10:09:30Z"),
    passed(7, "api", "2026-12-06T11:00:00Z", "2026-12-06T11:01:30Z"),
  ];

  expect(previewCheckUsualMs(changes, "web")).toBe(570_000);
  expect(previewCheckUsualMs(changes, "api")).toBe(90_000);
  expect(previewCheckUsualMs(changes, "shop")).toBeUndefined();
  expect(previewCheckUsualMs(undefined, "web")).toBeUndefined();
});
