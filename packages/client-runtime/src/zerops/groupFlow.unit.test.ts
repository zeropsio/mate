import { expect, it } from "vite-plus/test";

import type { Deployment } from "./flow/deployment.ts";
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
