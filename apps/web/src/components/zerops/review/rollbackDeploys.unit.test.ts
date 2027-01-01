import type { HqJob } from "@t3tools/client-runtime/zerops/hq";
import type { HqDeployAnswer } from "@t3tools/shared/hqDeploys";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vite-plus/test";

import { useReleaseDeployAnswer } from "~/zerops/useReleaseSheet";

const held = vi.hoisted(() => ({ environments: {} as object, apps: ["app-1"] }));
vi.mock("~/zerops/projectFlows", async (original) => ({
  ...(await original<object>()),
  useEveryAppId: () => held.apps,
  useAppsEnvironments: () => held.environments,
}));

const job = (ref: string, state: HqJob["state"]) =>
  ({
    id: ref,
    kind: "deploy",
    service: "api",
    sha: "a".repeat(40),
    state,
    cause: "release",
    ref,
    reason: null,
    processId: null,
    appVersionId: null,
  }) as unknown as HqJob;

/** What the sheet reads of a confirmed press whose jobs HQ's navigation shows as `jobs`. */
function readOf(jobs: ReadonlyArray<HqJob>) {
  held.environments = {
    "app-1": { environments: [{ name: "production", jobs }], rollouts: [] },
  };
  const rollout = { appId: "app-1", cause: "release", ref: "v0.1.4" } as const;
  const reads: Array<HqDeployAnswer | undefined> = [];
  const Sheet = () => {
    reads.push(useReleaseDeployAnswer({ kind: "done", deploys: undefined, rollout }).answer);
    return null;
  };
  renderToStaticMarkup(createElement(Sheet));
  return reads.at(-1);
}

// witness: apps/web/src/zerops/useReleaseSheet.ts | if (press.deploys === undefined) return press.rollout === undefined ? undefined : BY_EVENT; → if (press.deploys === undefined) return undefined;
// witness: apps/web/src/zerops/useReleaseSheet.ts | return followed === undefined || unplanned ? undefined : followed; → return followed;
it("RV-PRESS-DEPLOYS: A confirmed release or roll back, which HQ answers by its tag alone, shows each of its own deploys as HQ's navigation has it, and nothing before the first; breaks: where a roll back's deploys stand, and their logs, never show in the window it was pressed in", () => {
  const own = readOf([job("v0.1.3", "live"), job("v0.1.4", "building")]);
  expect(own?.jobs.map(({ job: id, state }) => [id, state])).toEqual([["v0.1.4", "building"]]);
  expect(readOf([job("v0.1.3", "live")])).toBeUndefined();
});
