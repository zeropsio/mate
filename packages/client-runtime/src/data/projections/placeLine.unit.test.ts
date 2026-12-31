import { serviceStatusOf, type ServiceStatus } from "../../zerops/platformStatus.ts";
import { expect, it } from "vite-plus/test";

import type { GroupFlowStop } from "../../zerops/groupFlow.ts";
import { applicationPlaceFacts, chipWords } from "./place/placeLine.ts";

const version = (label: string) => ({
  name: label,
  commit: undefined,
  sha: undefined,
  taggedBy: undefined,
  label,
});

const NO_MAIN = { head: undefined, hasCode: undefined, notLive: 0, notLiveAtLeast: false };

const SERVING = {
  status: "ACTIVE" as const,
  services: {
    deployedAt: undefined,
    statuses: [{ hostname: "app", status: "ACTIVE" as const, runtime: true }],
  },
};

const deploying = {
  id: "prod",
  name: "Production",
  state: "deploying",
  version: version("v2"),
  activeWhileDeploying: { kind: "running", activatedAt: null, version: version("v1") },
  served: version("v1"),
  source: "release",
  addresses: [],
} satisfies GroupFlowStop;

const deployingLine = (releasesRead: "unread" | "answered" | "refused") =>
  applicationPlaceFacts({
    flow: {
      production: { kind: "deploying", stop: deploying, line: "" },
      stages: [],
      creatingStages: [],
      main: NO_MAIN,
    },
    itemOf: () => SERVING,
    nameOf: (stop) => stop.name,
    deploymentOf: () => undefined,
    releases: { releasesRead, releases: [] },
    releaseFailed: false,
    untold: [],
  });

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | production.stop.served?.label → production.stop.version?.label
it("PJ293: A place shows the version it serves, also while a build runs; breaks: Production reads the version being built as the one it serves", () => {
  expect(deployingLine("answered").production?.version).toBe("v1");
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | read?.releasesRead !== "answered" → read?.releasesRead === "unread"
it("PJ294: A place says only what the platform says until HQ answered its releases, also when HQ refused the read; breaks: a refused read is drawn as an answer with no failure and no roll back", () => {
  expect(deployingLine("refused").releases.kind).toBe("waiting");
  expect(deployingLine("answered").releases.kind).toBe("answered");
});

const failedDeploy = {
  id: "prod",
  name: "Production",
  state: "failed",
  version: version("v0.1.1"),
  served: version("v0.1.1"),
  source: "release",
  addresses: [],
} satisfies GroupFlowStop;

const failedDeployChip = (releaseFailed: boolean) =>
  applicationPlaceFacts({
    flow: {
      production: { kind: "deploy-failed", stop: failedDeploy, line: "", candidate: undefined },
      stages: [],
      creatingStages: [],
      main: NO_MAIN,
    },
    itemOf: () => SERVING,
    nameOf: (stop) => stop.name,
    deploymentOf: () => undefined,
    releases: { releasesRead: "answered", releases: [] },
    releaseFailed,
    untold: [],
  }).production?.state;

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts |     if (input.releaseFailed) →     if (input.releaseFailed || production.kind === "deploy-failed")
it("PJ295: Production's chip says failed only where HQ says its last release ended without landing, as Overview reads it; breaks: a production whose last release landed wears an amber failed chip in the menu because a platform deploy on it failed, while Overview says nothing failed", () => {
  expect([failedDeployChip(false), failedDeployChip(true)]).toEqual(["ok", "failed"]);
});

const emptyProduction = (productionBeingMade: boolean) =>
  applicationPlaceFacts({
    flow: {
      production: {
        kind: "live",
        stop: {
          id: "prod",
          name: "Production",
          state: "empty",
          version: undefined,
          served: undefined,
          source: "release",
          addresses: [],
        },
        line: "",
      },
      stages: [],
      creatingStages: [],
      main: NO_MAIN,
    },
    itemOf: () => SERVING,
    nameOf: (stop) => stop.name,
    deploymentOf: () => undefined,
    releases: { releasesRead: "answered", releases: [] },
    releaseFailed: false,
    productionBeingMade,
    untold: [],
  }).production?.state;

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts |     input.beingMade && →     false &&
it("PJ-FIRSTRELEASE: A Production whose services stand while HQ's Put live still runs is being created, until that sent its first release; breaks: Not released yet shows for a moment between Being created and Deploying in every first release", () => {
  expect([emptyProduction(true), emptyProduction(false)]).toEqual(["creating", "empty"]);
});

const productionRuntime = (status: ServiceStatus) =>
  applicationPlaceFacts({
    flow: {
      production: { kind: "deploy-failed", stop: failedDeploy, line: "", candidate: undefined },
      stages: [],
      creatingStages: [],
      main: NO_MAIN,
    },
    itemOf: () => ({
      status: "ACTIVE",
      services: { deployedAt: undefined, statuses: [{ hostname: "app", status, runtime: true }] },
    }),
    nameOf: (stop) => stop.name,
    deploymentOf: () => undefined,
    releases: { releasesRead: "answered", releases: [] },
    releaseFailed: false,
    untold: [],
  }).production;

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | return stands !== "running" && stands !== "stopped"; → return stands !== "running" && stands !== "stopped" && stands !== "changing";
it("PJ-RUNTIMESTATE: Production reads healthy only while the runtime serving it runs, also while Zerops scales it; one the platform is at work on says that work, and one with nothing deployed on it or named in a word Mate does not know reads unknown with that word; breaks: a Production being restarted reads Unknown · web Restarting, or one being deleted outside Mate wears a green healthy chip", () => {
  const read = (status: string) => {
    const chip = productionRuntime(serviceStatusOf(status));
    return [chip?.state, chip === undefined ? undefined : chipWords(chip)];
  };
  expect(
    [
      "SCALING",
      "ACTIVE",
      "RESTARTING",
      "STOPPING",
      "NEW",
      "DELETING",
      "READY_TO_DEPLOY",
      "HIBERNATING",
    ].map(read),
  ).toEqual([
    ["ok", "Production v0.1.1, healthy"],
    ["ok", "Production v0.1.1, healthy"],
    ["moving", "Production v0.1.1, restarting"],
    ["moving", "Production v0.1.1, stopping"],
    ["moving", "Production v0.1.1, creating"],
    ["moving", "Production v0.1.1, deleting"],
    ["unknown", "Production v0.1.1, unknown · app Ready to deploy"],
    ["unknown", "Production v0.1.1, unknown · app HIBERNATING"],
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | releaseLiveAt(input.ended ?? [], prodStop.served?.label), → deployActivatedAt(deploymentOf(prodStop.id)) ?? prodItem?.services?.deployedAt,
it("PJ-LIVESINCE: Production runs the release it serves since that release went live, as a live change's card says it (`releaseLiveAt`), and since no moment where the flow knows none, never since a deploy an earlier release made; a Stage runs what it serves since its last deploy; breaks: the project page says Production runs v0.1.9 since yesterday's deploy of v0.1.8 because v0.1.9 changed no code", () => {
  const live = {
    id: "prod",
    name: "Production",
    state: "deployed",
    version: version("v0.1.9"),
    served: version("v0.1.9"),
    source: "release",
    addresses: [],
  } satisfies GroupFlowStop;
  const stage = { ...live, id: "stage", name: "Stage", source: "merge" } satisfies GroupFlowStop;
  const deployedYesterday = {
    ...SERVING,
    services: { ...SERVING.services, deployedAt: "2026-12-16T19:27:00.000Z" },
  };
  const since = (ended: ReadonlyArray<{ readonly tag: string; readonly endedAt: string }>) => {
    const read = applicationPlaceFacts({
      flow: {
        production: { kind: "live", stop: live, line: "" },
        stages: [stage],
        creatingStages: [],
        main: NO_MAIN,
      },
      itemOf: () => deployedYesterday,
      nameOf: (stop) => stop.name,
      deploymentOf: () => undefined,
      releases: { releasesRead: "answered", releases: [] },
      releaseFailed: false,
      untold: [],
      ended: ended.map(({ tag, endedAt }) => ({
        key: `release-ended:${tag}:live`,
        tag,
        outcome: "live",
        taggedAt: endedAt,
        endedAt,
        liveAt: endedAt,
        cause: undefined,
        stillRuns: undefined,
      })),
    });
    return [read.places.prod?.since, read.places.stage?.since];
  };
  expect([
    since([{ tag: "v0.1.9", endedAt: "2026-12-17T10:26:52.500Z" }]),
    since([{ tag: "v0.1.8", endedAt: "2026-12-16T19:27:00.000Z" }]),
    since([]),
  ]).toEqual([
    ["2026-12-17T10:26:52.500Z", "2026-12-16T19:27:00.000Z"],
    [undefined, "2026-12-16T19:27:00.000Z"],
    [undefined, "2026-12-16T19:27:00.000Z"],
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | if (stop.lacks !== undefined) → if (stop.lacks !== undefined && serving.kind !== "down")
it("PJ-STAGELACKS-DOWN: A Stage missing a value says that, also when its app is down for want of it, and names the value; breaks: the Stage reads Down and nobody learns that a value would bring it up", () => {
  const missing = [
    { id: "shared:SMTP_KEY", key: "SMTP_KEY", scope: "shared", holder: null, readers: ["web"] },
  ];
  const chip = (restarting: boolean) =>
    applicationPlaceFacts({
      flow: {
        production: { kind: "absent" },
        stages: [
          {
            id: "stage",
            name: "Stage",
            state: "deployed",
            version: version("a2870c8"),
            served: version("a2870c8"),
            source: "merge",
            addresses: [],
            lacks: { missing, restarting },
          } satisfies GroupFlowStop,
        ],
        creatingStages: [],
        main: NO_MAIN,
      },
      itemOf: () => ({
        status: "ACTIVE",
        services: {
          deployedAt: undefined,
          statuses: [{ hostname: "web", status: "FAILED", runtime: true }],
        },
      }),
      nameOf: (stop) => stop.name,
      deploymentOf: () => undefined,
      releases: { releasesRead: "answered", releases: [] },
      releaseFailed: false,
      untold: [],
    }).stages;
  const [lacks, restarting] = [chip(false), chip(true)];
  expect(lacks?.state).toBe("lacking");
  expect(lacks === undefined ? undefined : chipWords(lacks)).toContain(
    "missing SMTP_KEY, read by web",
  );
  expect(restarting?.state).toBe("restarting");
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | "UPGRADING", → "SCALING",
it("PJ-DEPLOY-UPGRADING: A Stage or a Production whose own deploy is taking over reads as deploying while the platform waits for its first code, creates or upgrades its service; the same words with no deploy running are not the deploy's; breaks: a first release says Unknown · app Creating while it goes out, and a running Stage that takes a merge says Upgrading until the new version runs", () => {
  const read = (state: "deploying" | "deployed", status: string) => {
    const stop = { ...deploying, id: "stage", state } satisfies GroupFlowStop;
    const line = applicationPlaceFacts({
      flow: {
        production:
          state === "deploying"
            ? { kind: "deploying", stop: deploying, line: "" }
            : { kind: "live", stop: { ...deploying, state }, line: "" },
        stages: [stop],
        creatingStages: [],
        main: NO_MAIN,
      },
      itemOf: () => ({
        status: "ACTIVE",
        services: {
          deployedAt: undefined,
          statuses: [{ hostname: "app", status: serviceStatusOf(status), runtime: true }],
        },
      }),
      nameOf: ({ name }) => name,
      deploymentOf: () => undefined,
      releases: { releasesRead: "answered", releases: [] },
      releaseFailed: false,
      untold: [],
    });
    return [line.stages?.state, line.production?.state];
  };
  for (const status of ["NEW", "READY_TO_DEPLOY", "CREATING", "UPGRADING"])
    expect(read("deploying", status)).toEqual(["releasing", "releasing"]);
  expect(read("deployed", "UPGRADING")).toEqual(["moving", "moving"]);
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | deployment?.state === "reading" → false
it("PJ-VERSIONREAD: A place names no version while what runs on it is unread, and names it once read; breaks: a stopped Production names the release HQ landed and then takes it back for the one that runs", () => {
  const read = (state: "unread" | "reading" | "read") => {
    const stop = {
      ...deploying,
      state: "deployed",
      served: deploying.version,
    } satisfies GroupFlowStop;
    const line = applicationPlaceFacts({
      flow: {
        production: { kind: "live", stop, line: "" },
        stages: [{ ...stop, id: "stage", name: "Stage" }],
        creatingStages: [],
        main: NO_MAIN,
      },
      itemOf: () => ({ status: "STOPPED" }),
      nameOf: ({ name }) => name,
      deploymentOf: () =>
        state === "unread"
          ? { state, waitingFor: null }
          : state === "reading"
            ? { state, sinceMs: 0, attempt: 1 }
            : undefined,
      releases: { releasesRead: "answered", releases: [] },
      releaseFailed: false,
      untold: [],
    });
    return [
      line.production?.state,
      line.production?.version,
      line.places.prod?.versionRead,
      line.places.prod?.version,
      line.stages === undefined ? undefined : chipWords(line.stages).includes("v2"),
      line.places.stage?.versionRead,
    ];
  };
  expect(read("reading")).toEqual(read("unread"));
  expect(read("unread")).toEqual(["stopped", undefined, false, undefined, false, false]);
  expect(read("read").slice(0, 4)).toEqual(["stopped", "v2", true, "v2"]);
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | if (input.movedAway) return chipOf("prod", "moved-away"); →
it("PJ-MOVEDCHIP: A Production another organization has says it moved, whatever its last deploy and the platform say; breaks: the old organization reads it as failed or live", () => {
  const chip = applicationPlaceFacts({
    flow: {
      production: { kind: "deploy-failed", stop: failedDeploy, line: "", candidate: undefined },
      stages: [],
      creatingStages: [],
      main: NO_MAIN,
    },
    itemOf: () => SERVING,
    nameOf: (stop) => stop.name,
    deploymentOf: () => undefined,
    releases: { releasesRead: "answered", releases: [] },
    releaseFailed: true,
    untold: [],
    movedAway: (id) => id === "prod",
  }).production;
  expect(chip?.state).toBe("moved-away");
  expect(chip === undefined ? undefined : chipWords(chip)).toContain(
    "moved to another organization",
  );
});
