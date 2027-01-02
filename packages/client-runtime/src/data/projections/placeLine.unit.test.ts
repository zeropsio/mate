import { serviceStatusOf, type ServiceStatus } from "../../zerops/platformStatus.ts";
import { expect, it } from "vite-plus/test";

import type { GroupFlowStop } from "../../zerops/groupFlow.ts";
import { applicationPlaceFacts, chipWords, placeStands } from "./place/placeLine.ts";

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

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | versionRead ? stop.served?.label → versionRead ? stop.version?.label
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

const failedDeployChip = (
  releaseFailed: boolean,
  releasesRead: "unread" | "answered" | "refused" = "answered",
) =>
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
    releases: { releasesRead, releases: [] },
    releaseFailed,
    untold: [],
  }).production?.state;

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | if (prod && releaseEnded !== undefined) → if (prod && (releaseEnded !== undefined || production.kind === "deploy-failed"))
it("PJ295: Production's chip says failed only where HQ says its last release ended without landing, as Overview reads it; breaks: a production whose last release landed wears an amber failed chip in the menu because a platform deploy on it failed, while Overview says nothing failed", () => {
  expect([failedDeployChip(false), failedDeployChip(true)]).toEqual(["ok", "failed"]);
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | if (!versionRead) return → if (!versionRead || (prod && releases.kind === "waiting")) return
it("PJ-RELEASES-UNREAD: Production keeps what the platform and its last release say while HQ's list of releases is unread or refused; breaks: a refused list turns a running or failed Production into one being checked", () => {
  for (const read of ["unread", "refused"] as const)
    expect([failedDeployChip(false, read), failedDeployChip(true, read)]).toEqual(["ok", "failed"]);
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

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | input.productionBeingMade && → false &&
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
    ["ok", "Production v0.1.1, Live"],
    ["ok", "Production v0.1.1, Live"],
    ["moving", "Production v0.1.1, Restarting"],
    ["moving", "Production v0.1.1, Stopping"],
    ["moving", "Production v0.1.1, Creating"],
    ["moving", "Production v0.1.1, Deleting"],
    ["unknown", "Production v0.1.1, Unknown · app Ready to deploy"],
    ["unknown", "Production v0.1.1, Unknown · app HIBERNATING"],
  ]);
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | releaseLiveAt(input.ended ?? [], served) → item?.services?.deployedAt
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
    if (state === "deploying") expect(line.places.stage?.serving).toBe("serving");
    return [line.stages?.state, line.production?.state];
  };
  for (const status of ["NEW", "READY_TO_DEPLOY", "CREATING", "UPGRADING"])
    expect(read("deploying", status)).toEqual(["releasing", "releasing"]);
  expect(read("deployed", "UPGRADING")).toEqual(["moving", "moving"]);
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | const versionRead = !awaitsVersion(deployment); → const versionRead = true;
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

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | if (stop.movedAway === true) return { label, state: "moved-away" }; →
it("PJ-MOVEDCHIP: A Production another organization has says it moved, whatever its last deploy and the platform say; breaks: the old organization reads it as failed or live", () => {
  const chip = applicationPlaceFacts({
    flow: {
      production: {
        kind: "deploy-failed",
        stop: { ...failedDeploy, movedAway: true },
        line: "",
        candidate: undefined,
      },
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
  }).production;
  expect(chip?.state).toBe("moved-away");
  expect(chip === undefined ? undefined : chipWords(chip)).toContain(
    "moved to another organization",
  );
});

const placeSentence = (stop: GroupFlowStop, unknown = false) => {
  const line = applicationPlaceFacts({
    flow: {
      production: unknown
        ? { kind: "deploy-failed", stop, line: "", candidate: undefined }
        : { kind: "absent" },
      stages: unknown ? [] : [stop],
      main: NO_MAIN,
      creatingStages: [],
    },
    itemOf: () => SERVING,
    nameOf: (place) => place.name,
    deploymentOf: () => undefined,
    releases: {
      releasesRead: "answered",
      releaseFailure: unknown
        ? { tag: "v2", kind: "not-known", services: [], error: undefined, at: undefined }
        : undefined,
    },
    releaseFailed: unknown,
    untold: [],
  });
  const chip = line.places[stop.id]?.chip;
  return chip && chipWords(chip);
};

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | word(STAGE_SETTING_UP, "info" → word("Setting up", "info"
it("PJ-PLACE-BIRTH: The menu names a Stage being created as its row does", () => {
  expect(placeSentence({ ...deploying, beingMade: { at: undefined, step: undefined } })).toContain(
    "Being created",
  );
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | if (chip.releaseUnknown === true) → if (!chip.releaseUnknown)
it("PJ-PLACE-UNKNOWN: A lost release answer leaves Production’s release unknown even while its old version serves", () => {
  expect(placeSentence(failedDeploy, true)).toContain("Deploy status unknown");
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | word(GIT_MISS_WORDS.part, "warning") → word(GIT_MISS_WORDS.none, "warning")
it("PJ-PLACE-GIT: A partial push, failed CI and a push that ended unknown each say which happened", () => {
  const said = (standing: string) =>
    placeSentence({
      ...deploying,
      git: {
        standing,
        line: "Delivery",
        repositories: [{ confirmed: {}, job: { evidence: { ci: { verdict: "failed" } } } }],
      } as unknown as NonNullable<GroupFlowStop["git"]>,
    });
  expect(["partly", "pushed", "unresolved"].map(said)).toEqual([
    expect.stringContaining("Partly pushed"),
    expect.stringContaining("CI failed"),
    expect.stringContaining("Push not confirmed"),
  ]);
});

const stageOf = (
  services: ReadonlyArray<{
    readonly hostname: string;
    readonly activeVersionId?: string | null;
    readonly deploy?: unknown;
  }>,
  more: {
    readonly status?: ServiceStatus;
    readonly keyHeld?: boolean;
    readonly lacks?: GroupFlowStop["lacks"];
  } = {},
) =>
  applicationPlaceFacts({
    flow: {
      production: { kind: "absent" },
      stages: [
        {
          ...failedDeploy,
          id: "qa",
          name: "Stage",
          state: "deployed",
          source: "merge",
          ...(more.lacks === undefined ? {} : { lacks: more.lacks }),
        },
      ],
      creatingStages: [],
      main: NO_MAIN,
    },
    itemOf: () => ({
      status: "ACTIVE",
      services: {
        deployedAt: undefined,
        statuses: [{ hostname: "app", status: more.status ?? "ACTIVE", runtime: true }],
      },
    }),
    nameOf: (place) => place.name,
    deploymentOf: () => undefined,
    releases: {
      releasesRead: "answered",
      releases: [],
      environmentInputs: [
        {
          id: "qa",
          keyHeld: more.keyHeld ?? true,
          keyInvalid: false,
          services,
        },
      ] as never,
    },
    releaseFailed: false,
    untold: [],
  }).places.qa?.chip;

const live = {
  id: "j1",
  state: "live",
  cause: "merge",
  ref: "a".repeat(40),
  sha: "a".repeat(40),
  verifiedVersionId: "v1",
};
const running = { hostname: "app", activeVersionId: "v1", deploy: { latest: live, live } };
// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | (runs.every((run) => run.kind === "nothing") && → (
it("PJ-STAGE-PARTEMPTY: A Stage with one service running and one whose version is gone is not empty; breaks: a Stage that serves people reads as having nothing deployed", () => {
  const bare = { hostname: "worker", activeVersionId: null, deploy: { latest: live, live } };
  expect(stageOf([bare])?.state).toBe("empty");
  expect(stageOf([running, bare])?.state).not.toBe("empty");
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | if (serving.kind === "down" && (stop.lacks === undefined || gap !== undefined)) → if (false)
it("PJ-STAGE-DOWN-KEY: A Stage that is down says so, also when its deploy key is missing; breaks: the row says No deploy key and nobody learns that the app does not answer", () => {
  expect(stageOf([running], { keyHeld: false })?.state).toBe("missing-key");
  expect(
    stageOf([running], { keyHeld: false, status: serviceStatusOf("ACTION_FAILED") })?.state,
  ).toBe("down");
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | state: "stopped", lacks: stop.lacks, → state: "stopped",
it("PJ-STAGE-STOPPED-LACKS: A stopped Stage that misses a value says both; breaks: the value is asked for only after somebody starts it", () => {
  const lacks = {
    missing: [
      { id: "shared:SMTP_KEY", key: "SMTP_KEY", scope: "shared", holder: null, readers: ["web"] },
    ],
    restarting: false,
  };
  const chip = stageOf([running], { lacks, status: serviceStatusOf("STOPPED") });
  expect(chip).toMatchObject({ state: "stopped", lacks });
  expect(placeStands(chip!).second).toBe("SMTP_KEY, read by web");
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | return { label, state, lacks: stop.lacks }; → return { label, state };
it("PJ-STAGE-KEY-LACKS: A Stage without its deploy key that also misses a value says both, the key as its word and the value beside it; breaks: the value is asked for only after the key is renewed", () => {
  const lacks = {
    missing: [
      { id: "shared:SMTP_KEY", key: "SMTP_KEY", scope: "shared", holder: null, readers: ["web"] },
    ],
    restarting: false,
  };
  const chip = stageOf([running], { keyHeld: false, lacks });
  expect(chip).toMatchObject({ state: "missing-key", lacks });
  expect(placeStands(chip!).second).toBe("SMTP_KEY, read by web");
  const down = stageOf([running], {
    keyHeld: false,
    lacks,
    status: serviceStatusOf("ACTION_FAILED"),
  });
  expect(down).toMatchObject({ state: "down", lacks });
  expect(placeStands(down!).second).toBe("SMTP_KEY, read by web");
  expect(stageOf([running], { keyHeld: false })?.lacks).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | (chip.label === "prod" && git?.standing === "not-released") → false
it("PJ-GITONCE: A Git Production says once that nothing was pushed yet, or that it is checking, and keeps the line that says more; breaks: one row reads Nothing pushed yet, Not released yet", () => {
  // witness: packages/client-runtime/src/data/projections/place/placeLine.ts | git?.standing === "checking" || → false ||
  const said = (standing: string, line: string) =>
    placeStands({
      label: "prod",
      state: "empty",
      readLine: line,
      git: { kind: "git", standing, line } as unknown as NonNullable<GroupFlowStop["git"]>,
    });
  expect([
    said("not-released", "Not released yet"),
    said("checking", "Checking what was pushed…"),
    said("pushed", "Pushed v0.1.0"),
  ]).toMatchObject([
    { state: { word: "Nothing pushed yet" }, second: undefined },
    { state: { word: "Checking what was pushed" }, second: undefined },
    { state: { word: "Pushed" }, second: "Pushed v0.1.0" },
  ]);
});
