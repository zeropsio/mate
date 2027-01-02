import type { ReleaseRollout, ReleaseStep } from "@t3tools/shared/hqRelease";
import { expect, it } from "vite-plus/test";

import {
  releaseDoes,
  releaseMeter,
  RELEASE_STEPS_AHEAD,
  rolloutStepsOf,
  rolloutStoppedOn,
} from "./releaseSteps.ts";

const step = (name: ReleaseStep["name"], state: ReleaseStep["state"]): ReleaseStep => ({
  name,
  state,
  at: null,
});

const running: ReadonlyArray<ReleaseStep> = [
  step("build", "done"),
  step("deploy", "now"),
  step("check", "next"),
  step("live", "next"),
];

const rollout = {
  id: "rollout-1",
  tag: "v0.4.2",
  standing: { word: "rolling", at: null, why: null, parts: [] },
  leftOut: [],
  steps: running,
  requestedBy: "user-1",
  jobs: [],
} satisfies ReleaseRollout;

// witness: packages/client-runtime/src/zerops/work/releaseSteps.ts | return rollout != null && tag != null && rollout.tag === tag ? rollout.steps : undefined; → return rollout != null && tag != null ? rollout.steps : undefined;
it("WSA178: A release's steps are HQ's steps of production's rollout of that very release, and none while production's rollout is another release's; breaks: the pill and the merged change's line count an older release's steps as the new one's", () => {
  expect(rolloutStepsOf(rollout, "v0.4.2")).toEqual(running);
  expect(rolloutStepsOf({ ...rollout, tag: "v0.4.1" }, "v0.4.2")).toBeUndefined();
  expect(rolloutStepsOf(null, "v0.4.2")).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/releaseSteps.ts | done: 1 + own.filter((step) => step.state === "done").length, → done: own.filter((step) => step.state === "done").length,
it("WSA128: A release on its way is measured by its press and each step before production answers, done of all, and not at all before it has a step of its own; breaks: the pill, the release's line and its sheet count its progress differently", () => {
  expect(releaseMeter(running)).toEqual({ done: 2, total: 4 });
  expect(releaseMeter([])).toBeNull();
  expect(releaseMeter(undefined)).toBeNull();
});

// witness: packages/client-runtime/src/zerops/work/releaseSteps.ts | (begun ? (own.find(({ state }) => state === "next") ?? own.at(-1)) : undefined); → undefined;
it("WSA-RELEASEDOES: A release on its way says the step HQ is at, between two steps the one that comes, and nothing until HQ takes its first; breaks: its bar goes back to Releasing… between Building and Deploying, or says Building before anything builds", () => {
  const does = (...states: ReadonlyArray<ReleaseStep["state"]>) =>
    releaseDoes(
      (["build", "deploy", "check"] as const).map((name, at) => step(name, states[at] ?? "next")),
    );
  expect([
    releaseDoes(undefined),
    releaseDoes(RELEASE_STEPS_AHEAD),
    does("now"),
    does("done"),
    does("done", "now"),
    does("done", "done", "now"),
    does("done", "done", "done"),
  ]).toEqual([
    null,
    null,
    "Building",
    "Deploying",
    "Deploying",
    "Checking it runs",
    "Checking it runs",
  ]);
});

// witness: packages/client-runtime/src/zerops/work/releaseSteps.ts | new Set(["failed", "refused", "not_known"]) → new Set(["failed"])
it("WSA-STOPPEDON: A release that stopped names the first part it stopped on and why, from where the part stands, and a release live or on its way names none; breaks: Put live says a release failed with no word of what failed", () => {
  const part = (service: string, word: string, why: string | null) => ({
    service,
    word,
    why,
    job: null,
  });
  const on = (...parts: ReadonlyArray<ReturnType<typeof part>>) =>
    rolloutStoppedOn({ standing: { word: "failed", at: null, why: null, parts } });
  expect([
    on(part("app", "live", null), part("api", "refused", "Its key was refused"))?.why,
    on(part("app", "failed", "npm ci exited with code 1"))?.why,
    on(part("app", "not_known", null))?.service,
    on(part("app", "live", null), part("api", "rolling", null)),
    rolloutStoppedOn(null),
  ]).toEqual(["Its key was refused", "npm ci exited with code 1", "app", undefined, undefined]);
});
