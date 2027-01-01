import type { HqJob } from "@t3tools/client-runtime/zerops/hq";
import { createElement, useMemo, useState } from "react";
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
function readOf(
  jobs: ReadonlyArray<HqJob>,
  { tags = ["v0.1.4"], note = null as string | null } = {},
) {
  held.environments = {
    "app-1": {
      environments: [{ name: "production", jobs, release: { id: "42", tag: "v0.1.4" } }],
      rollouts: [{ id: "42", planned: note !== null, note }],
    },
  };
  const presses = tags.map((ref) => ({
    kind: "done" as const,
    deploys: undefined,
    rollout: { appId: "app-1", cause: "release", ref } as const,
  }));
  const reads: Array<ReturnType<typeof useReleaseDeployAnswer>> = [];
  const Sheet = () => {
    const [at, setAt] = useState(0);
    reads.push(useReleaseDeployAnswer(presses[at]!));
    if (at < presses.length - 1) setAt(at + 1);
    return null;
  };
  renderToStaticMarkup(createElement(Sheet));
  return reads.at(-1);
}

// witness: apps/web/src/zerops/useReleaseSheet.ts | useHandedOverAnswer(byEvent ?? answeredDeploys(press), rollout) → useHandedOverAnswer(answeredDeploys(press), rollout)
// witness: apps/web/src/zerops/useReleaseSheet.ts | return byEvent !== undefined && followed?.planned === false ? undefined : followed; → return followed;
it("RV-PRESS-DEPLOYS: A confirmed release or roll back, which HQ answers by its tag alone, shows each of its own deploys as HQ's navigation has it, and nothing before the first; breaks: where a roll back's deploys stand, and their logs, never show in the window it was pressed in", () => {
  const own = readOf([job("v0.1.3", "live"), job("v0.1.4", "building")]);
  expect(own?.answer?.jobs.map(({ job: id, state }) => [id, state])).toEqual([
    ["v0.1.4", "building"],
  ]);
  expect(readOf([job("v0.1.3", "live")])?.answer).toBeUndefined();
});

// witness: apps/web/src/zerops/useReleaseSheet.ts | [ref, id], → [],
it("RV-PRESS-NEXT: A second release pressed in the same window shows its own deploys alone; breaks: the failure of the first release reads as the second one's", () => {
  const jobs = [job("v0.1.3", "failed"), job("v0.1.4", "building")];
  const next = readOf(jobs, { tags: ["v0.1.3", "v0.1.4"] });
  expect(next?.answer?.jobs.map(({ job: id }) => id)).toEqual(["v0.1.4"]);
});

// witness: apps/web/src/zerops/useReleaseSheet.ts | ...(id == null ? {} : { rollout: id }) → ...{}
it("RV-PRESS-NOTE: A confirmed release says what HQ noted of it, also where it had nothing to deploy; breaks: a service HQ could not stop runs on and the window says nothing", () => {
  const note = "worker could not be stopped: Zerops refused";
  expect(readOf([], { note })?.note).toBe(note);
  expect(readOf([job("v0.1.4", "live")], { note })?.note).toBe(note);
});

// witness: apps/web/src/zerops/useReleaseSheet.ts | standing ?? (known?.ref === ref ? known?.id : undefined) → standing
it("RV-PRESS-LATER: A window left open keeps what HQ noted of its release once the next one goes out; breaks: the note disappears from under its reader", () => {
  const note = "worker could not be stopped: Zerops refused";
  const at = (release: { id: string; tag: string }) => ({
    "app-1": {
      environments: [{ name: "production", jobs: [], release }],
      rollouts: [{ id: "42", planned: true, note }],
    },
  });
  const press = {
    kind: "done" as const,
    deploys: undefined,
    rollout: { appId: "app-1", cause: "release", ref: "v0.1.4" } as const,
  };
  let read: ReturnType<typeof useReleaseDeployAnswer> | undefined;
  const Sheet = () => {
    const [later, setLater] = useState(false);
    held.environments = useMemo(
      () => at(later ? { id: "43", tag: "v0.1.5" } : { id: "42", tag: "v0.1.4" }),
      [later],
    );
    read = useReleaseDeployAnswer(press);
    if (!later) setLater(true);
    return null;
  };
  renderToStaticMarkup(createElement(Sheet));
  expect(read?.note).toBe(note);
});
