import type { ReleaseRollout } from "@t3tools/shared/hqRelease";
import { expect, it } from "vite-plus/test";

import { failedThenRefused } from "./__fixtures__/failedThenRefused.ts";
import { releasesNotDeployed } from "./flow/stopDetail.ts";
import { productionRolloutOf } from "./productionRollout.ts";
import { releaseDeploys, type GroupEnvironmentRowInput } from "./groupDeploys.ts";
import { releaseRow, releaseStalled } from "./release.ts";
import { releaseFailureOf, releaseOutcomeOf } from "./releaseFacts.ts";

const at = (state: ReleaseRollout["state"], tag = "v1.0.0"): ReleaseRollout => ({
  id: `rollout-${state}`,
  tag,
  requestedBy: "ada",
  state,
  endedAt: null,
  leftOut: [],
  failed: [],
  steps: [],
  jobs: [],
});

// witness: packages/client-runtime/src/zerops/productionRollout.ts | if (states.every((state) => state === "live" || state === "refused")) return "refused"; → if (states.some((state) => state === "refused")) return "refused";
it("ZV-ROLLOUT-JOIN: Production's standing joins HQ's word over productions: on its way while any is, refused only where HQ refused each that is not live; breaks: a production that failed reads refused beside one HQ refused", () => {
  const joined = (...rollouts: ReadonlyArray<ReleaseRollout | null>) =>
    productionRolloutOf(rollouts, "v1.0.0")?.state;
  expect([
    joined(at("live"), at("rolling")),
    joined(at("planned"), at("live")),
    joined(at("live"), at("live")),
    joined(at("live"), at("refused")),
    joined(at("failed"), at("refused")),
    joined(at("failed"), null, at("refused", "v0.9.0")),
    joined(null),
  ]).toEqual(["rolling", "planned", "live", "refused", "failed", "failed", undefined]);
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

// witness: packages/client-runtime/src/zerops/groupDeploys.ts | jobInFlight(deploy.latest), → false,
// witness: packages/client-runtime/src/zerops/release.ts | if (input.jobs.some((job) => job.cause === "run_again" && jobInFlight(job))) return undefined; →
it("ZV-RUN-AGAIN-GOES-ON: A failed release whose services deploy again is on its way everywhere it was failed, and fails again only with the new deploy; breaks: Run again is pressed and the sheet still says Release failed over a step that reads Building", () => {
  const { rollout, failures, row } = failedThenRefused;
  const read = (state: "building" | "failed") => {
    const latest = {
      id: "53",
      kind: "deploy",
      cause: "run_again",
      ref: null,
      service: "api",
      sha: row.entries[0]!.commit,
      state,
    };
    const environment = {
      tier: "production",
      release: rollout,
      releaseFailures: failures,
      services: [{ hostname: "api", deploy: { latest, live: null } }],
    } as unknown as GroupEnvironmentRowInput;
    const deploys = releaseDeploys([environment]);
    const stalled = releaseStalled({
      rollout: productionRolloutOf(deploys.rollouts),
      notes: undefined,
      jobs: deploys.jobs,
    });
    const tagged = releaseRow(row, 0, { ...deploys, live: false });
    const outcome = releaseOutcomeOf({
      tagged,
      releasing: true,
      stalled: stalled !== undefined && tagged.standing === undefined,
      reads: { environmentInputs: [environment], stalled },
      pressing: false,
      tag: row.tag,
      clockMs: Date.parse(row.taggedAt),
    });
    return [tagged.standing, stalled?.state, outcome.kind];
  };
  expect(read("building")).toEqual([undefined, undefined, "releasing"]);
  expect(read("failed")).toEqual(["deploy-failed", "failed", "failed"]);
});
