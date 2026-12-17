import type { ReleaseRollout } from "@t3tools/shared/hqRelease";
import { expect, it } from "vite-plus/test";

import { failedThenRefused } from "./__fixtures__/failedThenRefused.ts";
import { releasesNotDeployed } from "./flow/stopDetail.ts";
import { productionRolloutOf, releaseLiveAt } from "./productionRollout.ts";
import { releaseStalled } from "./release.ts";
import { releaseFailureOf } from "./releaseFacts.ts";

const at = (state: ReleaseRollout["state"], tag = "v1.0.0"): ReleaseRollout => ({
  id: `rollout-${state ?? "unsaid"}`,
  tag,
  ...(state === undefined ? {} : { state }),
  endedAt: null,
  leftOut: [],
});

// witness: packages/client-runtime/src/zerops/productionRollout.ts | if (states.every((state) => state === "live" || state === "refused")) return "refused"; → if (states.some((state) => state === "refused")) return "refused";
it("ZV-ROLLOUT-JOIN: Production's standing joins HQ's word over productions: on its way while any is, refused only where HQ refused each that is not live, unknown where an HQ says no state; breaks: a production that failed reads refused beside one HQ refused", () => {
  const joined = (...rollouts: ReadonlyArray<ReleaseRollout | null>) =>
    productionRolloutOf(rollouts, "v1.0.0")?.state;
  expect([
    joined(at("live"), at("rolling")),
    joined(at("planned"), at("live")),
    joined(at("live"), at("live")),
    joined(at("live"), at("refused")),
    joined(at("failed"), at("refused")),
    joined(at("failed"), null, at("refused", "v0.9.0")),
    joined(at(undefined), at("live")),
    joined(null),
  ]).toEqual(["rolling", "planned", "live", "refused", "failed", "failed", undefined, undefined]);
  expect(productionRolloutOf([null, at("rolling", "v2.0.0")])?.tag).toBe("v2.0.0");
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | ? listed.every((failure) => failure.refused === true) → ? listed.some((failure) => failure.refused === true)
it("ZV-FAILED-REFUSED: A failed deploy followed by a refused attempt reads failed on every surface: the stall HQ's word, the chip's and card's failure a failed deploy, the release review Deploy failed for the newest and an older such release alike; breaks: the review says Didn't go live while the chip says Failed", () => {
  const { rollout, failures, row } = failedThenRefused;
  const standing = productionRolloutOf([rollout]);
  const stalled = releaseStalled({ rollout: standing, notes: undefined, jobs: [] });
  expect(stalled?.state).toBe("failed");
  expect(
    releaseFailureOf({
      releases: [row],
      environmentInputs: [{ tier: "production", release: rollout }],
      stalled,
    })?.kind,
  ).toBe("deploy-failed");
  const older = { ...row, tag: "v0.9.0" };
  const review = (stall: typeof stalled) =>
    releasesNotDeployed({
      releases: [row, older],
      failures: [...failures, ...failures.map((failure) => ({ ...failure, tag: "v0.9.0" }))],
      services: [],
      stalled: stall,
    });
  expect([...review(stalled)]).toEqual([]);
  // HQ's refused word is the review's Didn't go live; an older release keeps its jobs' rule.
  expect([...review(stalled === undefined ? undefined : { ...stalled, state: "refused" })]).toEqual(
    ["v1.0.9"],
  );
});

// witness: packages/client-runtime/src/zerops/productionRollout.ts |   if (rollout.state !== "live") return undefined; →   if (rollout.state === "failed") return undefined;
it("ZV-LIVE-AT: Production runs a release since HQ ended it live, the latest end of its rollouts, and since no moment for another release, one on its way or one that did not go live; breaks: Production reads live since the deploy an earlier release made, or since a moment a release still rolling out has not reached", () => {
  const ended = (state: ReleaseRollout["state"], ...ends: ReadonlyArray<string | null>) =>
    productionRolloutOf(
      ends.map((endedAt, index) => ({ ...at(state), id: `rollout-${String(index)}`, endedAt })),
      "v1.0.0",
    );
  expect([
    releaseLiveAt(ended("live", "2026-12-17T10:26:52.500Z", "2026-12-17T10:26:40.000Z"), "v1.0.0"),
    releaseLiveAt(ended("live", "2026-12-17T10:26:52.500Z"), "v0.9.0"),
    releaseLiveAt(ended("rolling", "2026-12-17T10:26:52.500Z", null), "v1.0.0"),
    releaseLiveAt(ended("refused", "2026-12-17T10:26:52.500Z"), "v1.0.0"),
    releaseLiveAt(ended("live", null), "v1.0.0"),
    releaseLiveAt(undefined, "v1.0.0"),
    releaseLiveAt(ended("live", "2026-12-17T10:26:52.500Z"), undefined),
  ]).toEqual([
    "2026-12-17T10:26:52.500Z",
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
    undefined,
  ]);
});
