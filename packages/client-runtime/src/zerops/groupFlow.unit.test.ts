import { applicationPlaceFacts, placeWords } from "../data/projections/place/placeLine.ts";
import { expect, it } from "vite-plus/test";

import { type Deployment, type StopService, stopView } from "./flow/deployment.ts";
import { releaseNotCreatedWords, stopTierStops, stopVerdict } from "./flow/stopDetail.ts";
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
    const flow = groupFlow({
      ...base,
      stops: [{ ...production(deployment), id: "stage-1", tier: "stage" }],
    });
    const chip = applicationPlaceFacts({
      flow,
      itemOf: () => undefined,
      nameOf: (stop) => stop.name,
      deploymentOf: () => deployment,
      releases: undefined,
      releaseFailed: false,
      untold: [],
    }).stages!;
    const verdict = stopVerdict({
      place: placeWords(chip),
      tier: "stage",
      view: stopView({ deployment, row: undefined, nowMs: 0 }),
      failed: [],
      waiting: 0,
      waitingAtLeast: false,
    } as unknown as Parameters<typeof stopVerdict>[0]);
    const stop = flow.stages[0];
    return [stop?.beingMade !== undefined, verdict.settingUp === true];
  };
  expect(said({ kind: "running", version, activatedAt: null })).toEqual([false, false]);
  expect(said({ kind: "none" })).toEqual([true, true]);
});

// witness: packages/client-runtime/src/zerops/groupFlow.ts | if (input.projectStatus === "STOPPED") return stop; → if (stop.state === "deploying" || input.projectStatus === "STOPPED") return stop;
it("ZV-STAGE-LACKS: A Stage that waits for a value carries it on its stop, also while a merge deploys, except during creation or while stopped; breaks: the missing value disappears during deployment", () => {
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
    });
  const runs = known({ kind: "running", version, activatedAt: null });
  expect(stage(runs).stages[0]?.lacks).toEqual(lacks);
  expect(stage(runs, { projectStatus: "STOPPED" }).stages[0]?.lacks).toBeUndefined();
  // It ran before, so it is not one still being made.
  const previous = { kind: "running", version, activatedAt: null } as const;
  const deployment = known({ kind: "deploying", version, previous });
  const flow = stage(deployment);
  expect(flow.stages[0]?.lacks).toEqual(lacks);
  const chip = applicationPlaceFacts({
    flow,
    itemOf: () => undefined,
    nameOf: () => "Stage",
    deploymentOf: () => deployment,
    releases: undefined,
    releaseFailed: false,
    untold: [],
  }).stages!;
  expect(placeWords(chip)).toMatchObject({
    state: { word: "Deploying", moving: true },
    second: "Stage is missing SMTP_KEY, read by web",
  });
  expect(
    stage(known({ kind: "deploying", version, previous: null })).stages[0]?.lacks,
  ).toBeUndefined();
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

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | : `${runs} keeps running; nothing new can be deployed here.`; → : "Nothing can be deployed here.";
it("ZV-KEY-PAGE: A place without a working deploy key says what stopped and that what it runs keeps running, then offers the renewal to who may and names who can to anyone else; breaks: a refused key reads as an outage, or leads nowhere", () => {
  const says = (runs: string | undefined, mayRenew: boolean) => {
    const { detail, verb } = stopVerdict({
      place: {
        chip: { state: "invalid-key" },
        state: { word: "Deploy key refused", moving: false, tone: "danger" },
        second: undefined,
      },
      tier: "stage",
      view: { version: runs === undefined ? undefined : { label: runs } },
      keyGap: { kind: "invalid", project: "shop-stage", mayRenew },
    } as unknown as Parameters<typeof stopVerdict>[0]);
    return [detail, verb?.kind];
  };
  const who = "Someone with more than Read access to the shop-stage project in Platform renews it.";
  expect(says("v0.1.3", true)).toEqual([
    "v0.1.3 keeps running; nothing new can be deployed here.",
    "renew-key",
  ]);
  expect(says("v0.1.3", false)).toEqual([
    `v0.1.3 keeps running; nothing new can be deployed here. ${who}`,
    undefined,
  ]);
  expect(says(undefined, true)).toEqual(["Nothing can be deployed here.", "renew-key"]);
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | chip.git === undefined && SAYS_BESIDE.has(chip.state) → false
it("ZV-KEY-BESIDE: A place that is down or stopped also says that its deploy key was refused or is missing and offers the renewal to who may; breaks: a place down with a refused key is brought back, and the next deploy fails on the key nobody named", () => {
  const says = (state: string, kind?: string, mayRenew = true) => {
    const { key, verb } = stopVerdict({
      place: {
        chip: { state },
        state: { word: "Down", moving: false, tone: "danger" },
        second: undefined,
      },
      tier: "stage",
      view: { version: { label: "v0.1.3" } },
      failed: [],
      keyGap: kind === undefined ? undefined : { kind, project: "shop-stage", mayRenew },
    } as unknown as Parameters<typeof stopVerdict>[0]);
    return [key, verb?.kind];
  };
  const refused = "Its deploy key was refused: nothing new can be deployed here.";
  expect(says("down", "invalid")).toEqual([refused, "renew-key"]);
  expect(says("stopped", "invalid", false)).toEqual([
    `${refused} Someone with more than Read access to the shop-stage project in Platform renews it.`,
    undefined,
  ]);
  expect(says("stopped", "missing")).toEqual([
    "Its deploy key is missing: nothing new can be deployed here.",
    "renew-key",
  ]);
  expect(says("down")).toEqual([undefined, undefined]);
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | SAYS_BESIDE.has(chip.state) && chip.lacks !== undefined ? undefined : second → second
it("ZV-LACKS-ONCE: A stopped place's own sentence leaves the values it misses to their row; breaks: the page names a missing value twice, once as what stopped the place", () => {
  const detail = (lacks?: object) =>
    stopVerdict({
      place: {
        chip: { state: "stopped", lacks },
        state: { word: "Stopped", moving: false, tone: "muted" },
        second: "SMTP_KEY, read by web",
      },
      tier: "stage",
      view: { version: { label: "v0.1.3" } },
      failed: [],
    } as unknown as Parameters<typeof stopVerdict>[0]).detail;
  expect(detail({ missing: [{ key: "SMTP_KEY" }], restarting: false })).toBeUndefined();
  expect(detail()).toBe("SMTP_KEY, read by web");
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | !(deployMay(job)?.includes("renew-key") ?? false) → true
it("ZV-KEY-ONCE: A place that is down or stopped names a refused deploy key once, and beside it only a deploy that failed of itself; breaks: the page says the key twice, as a deploy that failed and as the key", () => {
  const failure = (service: string, act: string) => ({
    service,
    label: "v0.1.4",
    message: act,
    job: {
      says: { word: "refused", label: "Not deployed", line: act },
      turn: "administrator",
      may: [{ act }],
    },
  });
  const says = (failed: ReadonlyArray<object>, keyGap?: object) => {
    const { deploy, key } = stopVerdict({
      place: {
        chip: { state: "stopped" },
        state: { word: "Stopped", moving: false, tone: "muted" },
        second: undefined,
      },
      tier: "stage",
      view: { version: { label: "v0.1.3" } },
      failed,
      keyGap,
    } as unknown as Parameters<typeof stopVerdict>[0]);
    return [deploy, key];
  };
  const gap = { kind: "invalid", project: "shop-stage", mayRenew: true };
  const key = "Its deploy key was refused: nothing new can be deployed here.";
  const onKey = failure("app", "renew-key");
  expect(says([onKey], gap)).toEqual([undefined, key]);
  expect(says([onKey, failure("api", "run-again")], gap)).toEqual([
    "The deploy of v0.1.4 failed on api.",
    key,
  ]);
  expect(says([onKey])).toEqual(["The deploy of v0.1.4 failed on app.", undefined]);
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | ...failureBeside(input.notCreated, input.failed, input.keyGap), → ...{},
it("ZV-FAILED-BESIDE: A place that is down or stopped also names the deploy that failed there and why, or the release that created nothing; breaks: a place down beside a failed deploy tells only that it does not answer", () => {
  const failure = (service: string) => ({
    service,
    label: "v0.1.4",
    message: "port 3000 never opened",
    running: undefined,
    redeploy: undefined,
    mayRunAgain: true,
  });
  const says = (state: string, failed: ReadonlyArray<object>, notCreated?: object) => {
    const { deploy, why, reviewNext } = stopVerdict({
      place: {
        chip: { state },
        state: { word: "Down", moving: false, tone: "danger" },
        second: undefined,
      },
      tier: "production",
      view: { version: { label: "v0.1.3" } },
      failed,
      notCreated,
    } as unknown as Parameters<typeof stopVerdict>[0]);
    return [deploy, why, reviewNext];
  };
  const one = ["The deploy of v0.1.4 failed on app.", "port 3000 never opened", undefined];
  expect(says("down", [failure("app")])).toEqual(one);
  expect(says("stopped", [failure("app")])).toEqual(one);
  expect(says("down", [failure("app"), failure("api")])).toEqual([
    "The deploy of v0.1.4 failed on app and api.",
    undefined,
    undefined,
  ]);
  const notCreated = {
    tag: "v0.1.4",
    missing: ["mailer"],
    state: "failed",
    reason: "No room",
    deployed: false,
  };
  expect(says("down", [], notCreated)).toEqual([
    `${releaseNotCreatedWords(notCreated as never)}.`,
    "No room",
    true,
  ]);
  expect(says("down", [])).toEqual([undefined, undefined, undefined]);
});

// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts |   "changed", →   "ok",
// witness: packages/client-runtime/src/zerops/flow/stopDetail.ts | chip.state === "lacking" ? failedDeploysSaid(input.failed) : undefined → undefined
it("ZV-FAILED-KEPT: A deploy that failed is told with why and its Run again whatever word its place has: a version changed by hand, a value it waits for; breaks: a redeploy over a version changed by hand fails and the page offers it again without a word", () => {
  const says = (state: string) => {
    const { text, detail, deploy, why, verb } = stopVerdict({
      place: {
        chip: { state },
        state: { word: "The place's word", moving: false, tone: "warning" },
        second: undefined,
      },
      tier: "stage",
      view: { version: { label: "v0.1.3" } },
      failed: [
        {
          service: "worker",
          label: "v0.1.4",
          message: "port 3000 never opened",
          running: undefined,
          redeploy: { service: "worker", sha: "a", after: "1" },
          mayRunAgain: true,
        },
      ],
    } as unknown as Parameters<typeof stopVerdict>[0]);
    return { text, detail, deploy, why, verb: verb?.kind };
  };
  const failed = "The deploy of v0.1.4 failed on worker.";
  expect(says("changed")).toEqual({
    text: "The place's word",
    detail: undefined,
    deploy: failed,
    why: "port 3000 never opened",
    verb: undefined,
  });
  expect(says("lacking")).toEqual({
    text: failed,
    detail: "port 3000 never opened",
    deploy: undefined,
    why: undefined,
    verb: "run-again",
  });
});
