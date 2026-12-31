import { expect, it } from "vite-plus/test";

import { type Deployment, type StopService, stopView } from "./flow/deployment.ts";
import { stopTierStops, stopVerdict } from "./flow/stopDetail.ts";
import { type GroupFlowInput, groupFlow } from "./groupFlow.ts";
import type { Shown } from "./knowledge/known.ts";

const known = (value: Deployment): Shown<Deployment> => ({
  state: "known",
  value,
  asOf: { ordinal: 1, atMs: 0 },
  coverage: "complete",
  freshness: { kind: "live" },
});

const production = (deployment: Shown<Deployment>) => ({
  id: "prod-1",
  name: "Production",
  tier: "production" as const,
  row: undefined,
  deployment,
  addresses: [],
});

const base: GroupFlowInput = {
  groupId: "app",
  mates: [],
  pullRequests: [],
  merged: [],
  mainHasCode: true,
  mainHead: undefined,
  pending: [],
  stops: [production(known({ kind: "none" }))],
  release: {
    gate: { allowed: true },
    suggestion: "v0.1.1",
    waiting: 2,
    waitingAtLeast: false,
    untold: [],
  },
};

// witness: packages/client-runtime/src/zerops/groupFlow.ts | if (stop.state === "deploying") return { kind: "deploying", stop, line: PRODUCTION_DEPLOYING }; → if (stop.state === "deploying" && candidate === undefined) return { kind: "deploying", stop, line: PRODUCTION_DEPLOYING };
it("ZV139: Release is not offered while a release is in flight, while the platform builds production, or for a production still being created", () => {
  const building = known({
    kind: "deploying",
    version: {
      name: "v0.1.1",
      commit: undefined,
      sha: undefined,
      taggedBy: undefined,
      label: "v0.1.1",
    },
    previous: null,
  });
  expect([
    groupFlow(base).production.kind,
    groupFlow({ ...base, release: { ...base.release, inFlight: "v0.1.0" } }).production.kind,
    groupFlow({ ...base, stops: [production(building)] }).production.kind,
    groupFlow({
      ...base,
      stops: [],
      pending: [{ projectId: "prod-new", kind: "production", name: "Production" }],
    }).production.kind,
  ]).toEqual(["ready-to-release", "releasing", "deploying", "creating"]);
});

const lacks = {
  missing: [
    { id: "shared:SMTP_KEY", key: "SMTP_KEY", scope: "shared", holder: null, readers: ["web"] },
  ],
  restarting: false,
};

// witness: packages/client-runtime/src/zerops/groupFlow.ts | deployed: stop.state === "deployed" || stop.activeWhileDeploying !== undefined, → deployed: stop.state === "deployed",
it("ZV-STAGE-REDEPLOY: A Stage that runs and takes a merge says it deploys, in its row and on its page, and only its first deploy is its making; breaks: after every merge the menu, the card and the Stage's page say Setting up Stage…", () => {
  const version = {
    name: undefined,
    commit: undefined,
    sha: undefined,
    taggedBy: undefined,
    label: "a2870c8",
  };
  const said = (previous: Extract<Deployment, { kind: "deploying" }>["previous"]) => {
    const deployment = known({ kind: "deploying", version, previous });
    const verdict = stopVerdict({
      tier: "stage",
      view: stopView({ deployment, row: undefined, nowMs: 0 }),
      releasing: undefined,
      failed: [],
      waiting: 0,
      waitingAtLeast: false,
    } as unknown as Parameters<typeof stopVerdict>[0]);
    const stop = groupFlow({
      ...base,
      stops: [{ ...production(deployment), id: "stage-1", tier: "stage" }],
    }).stages[0];
    return [stop?.beingMade !== undefined, verdict.settingUp === true];
  };
  expect(said({ kind: "running", version, activatedAt: null })).toEqual([false, false]);
  expect(said({ kind: "none" })).toEqual([true, true]);
});

// witness: packages/client-runtime/src/zerops/groupFlow.ts | if (stop.state === "deploying" || input.projectStatus === "STOPPED") return stop; → if (input.projectStatus === "STOPPED") return stop;
it("ZV-STAGE-LACKS: A Stage that waits for a value carries it on its stop, except while a deploy runs there or its project is stopped, which are said first; breaks: a Stage reads as missing a value while the merge that brings it still deploys", () => {
  const version = {
    name: undefined,
    commit: undefined,
    sha: undefined,
    taggedBy: undefined,
    label: "a2870c8",
  };
  const row = { lacks, version } as unknown as NonNullable<GroupFlowInput["stops"][number]["row"]>;
  const stage = (
    deployment: Shown<Deployment>,
    more: Partial<GroupFlowInput["stops"][number]> = {},
  ) =>
    groupFlow({
      ...base,
      stops: [{ ...production(deployment), id: "stage-1", tier: "stage", row, ...more }],
    }).stages[0]?.lacks;
  const runs = known({ kind: "running", version, activatedAt: null });
  expect(stage(runs)).toEqual(lacks);
  expect(stage(runs, { projectStatus: "STOPPED" })).toBeUndefined();
  // It ran before, so it is not one still being made.
  const previous = { kind: "running", version, activatedAt: null } as const;
  expect(stage(known({ kind: "deploying", version, previous }))).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | entry.service.serviceId === serviceId → entry.hostname === service
it("ZV-TIERSTOP-ID: Delete is offered on the very service HQ stopped, while Zerops says it is stopped, and on none that took its name since; breaks: a person deletes a running service, created under the stopped one's name or started again", () => {
  type Listed = Parameters<typeof stopTierStops>[0]["platform"];
  const project = (serviceId: string, runWord: StopService["runWord"]) =>
    ({
      state: "known" as const,
      value: [
        {
          service: { projectId: "p1", serviceId },
          hostname: "worker",
          runWord,
          deployment: known({ kind: "none" }),
        },
      ],
      asOf: { ordinal: 1, atMs: 0 },
      coverage: "complete" as const,
      freshness: { kind: "live" as const },
    }) as unknown as Listed;
  const tierStops = [{ service: "worker", serviceId: "s-old", rollbackTo: null }];
  const offered = (serviceId: string) =>
    stopTierStops({ tierStops, platform: project(serviceId, "stopped") }).map(
      (stop) => stop.serviceId,
    );
  expect([offered("s-old"), offered("s-new")]).toEqual([["s-old"], []]);
  const standing = (runWord: StopService["runWord"]) =>
    stopTierStops({ tierStops, platform: project("s-old", runWord) }).map(
      ({ deletable, deleting }) => ({ deletable, deleting }),
    );
  expect({
    running: standing("running"),
    starting: standing("starting"),
    stopping: standing("stopping"),
    stopped: standing("stopped"),
    gone: standing("gone"),
  }).toEqual({
    running: [],
    starting: [],
    stopping: [],
    stopped: [{ deletable: true, deleting: undefined }],
    gone: [{ deletable: false, deleting: true }],
  });
});

// witness: packages/client-runtime/src/zerops/groupFlow.ts | if (row?.elsewhereSince !== undefined) → if (false)
it("ZV-STOP-MOVED: A place another organization has now says no failed read and no address; breaks: its card reads Moved away and under it Your access to this project changed", () => {
  const refused = {
    state: "withheld",
    reason: "access-denied",
  } as unknown as Shown<Deployment>;
  const stopOf = (row: object | undefined) => {
    const { production: at } = groupFlow({
      ...base,
      stops: [{ ...production(refused), row: row as never }],
    });
    return "stop" in at ? at.stop : undefined;
  };
  expect(stopOf(undefined)?.readFailed).toBe(true);
  const moved = stopOf({ elsewhereSince: "2026-12-31T14:01:04.000Z" });
  expect([moved?.movedAway, moved?.readFailed, moved?.readLine]).toEqual([
    true,
    undefined,
    undefined,
  ]);
});
