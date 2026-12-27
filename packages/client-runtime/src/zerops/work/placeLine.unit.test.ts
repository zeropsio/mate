import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import type { HqPushCi } from "@t3tools/shared/hqDeploys";
import type { HqGitNavigationEnvironment, HqPushNavigationJob } from "@t3tools/shared/hqStream";
import { expect, it } from "vite-plus/test";

import { applicationPlaceFacts } from "../../data/projections/place/placeLine.ts";
import { stageStanding, workStageStanding } from "../../data/projections/stageStanding.ts";
import { applicationLadder } from "../applicationLadder.ts";
import { canonicalGroupStopsOf } from "../groupDeploys.ts";
import type { GroupFlowStop } from "../groupFlow.ts";
import { deployedVersion } from "../groupRows.ts";
import type { HqJob } from "../hq/environments.ts";
import { operationFailureWords } from "../hq/operationFailure.ts";
import {
  failedProductionRelease,
  placeStandingLine,
  type ProductionStandingInput,
} from "./placeLine.ts";
import type { AppAddress } from "../placeAddresses.ts";
import type { StageLine, StageStanding } from "./stageLine.ts";
import { workStep } from "./workStep.ts";

const board = { kind: "board", canAdd: true } as const;
const settings = { kind: "settings", canAdd: true } as const;
const release = { kind: "release", canAdd: true } as const;
const at = "2026-12-03T08:00:00Z";
const sha = "a".repeat(40);
const place = HqEnvironmentId.make("stage");
const tag = "v1.2.0";
const failedCheck = { name: "Build storefront", url: "https://git.example.test/checks/42" };
const remote = { url: "https://git.example.test/storefront/issues.git", repositoryId: "7" };
const attempt = {
  remote,
  ref: "refs/heads/staging",
  sha,
  credentialKeptAt: at,
  before: null,
  phase: "submitting",
} as const;

function production(
  standing: ProductionStandingInput,
  reader: typeof board | typeof settings = board,
) {
  const line = placeStandingLine({ kind: "production", standing, addresses: [] }, reader);
  if (line?.tier !== "production") throw new Error("expected a Production line");
  return line;
}

// witness: packages/client-runtime/src/zerops/work/placeLine.ts | ? { kind: "stalled", at: failure.at, unknown: true, error: failure.error } → ? { kind: "stalled", at: failure.at, error: failure.error }
it("WSA-NOTKNOWNLINE: Production's line says the deploy status is unknown of a release whose end HQ cannot tell, and that it didn't go live of one that ended without its deploy; breaks: the list says unknown where Production's own line says the release failed", () => {
  const said = (kind: "not-known" | "stalled") => {
    const { label, text } = production(
      failedProductionRelease({ kind, tag, at, error: undefined, services: [] }),
    );
    return { label, text };
  };
  expect([said("not-known"), said("stalled")]).toEqual([
    { label: "Deploy status unknown", text: "Deploy status unknown for v1.2.0" },
    { label: "Release failed", text: "v1.2.0 didn’t go live" },
  ]);
});

// witness: packages/client-runtime/src/zerops/work/placeLine.ts | : requestedBy.mine → : !requestedBy.mine
it("WSA83: Production follows the release outcome and attributes an in-flight release to its requester", () => {
  const refused = failedProductionRelease({
    kind: "refused",
    tag,
    at,
    error: undefined,
    services: [],
  });
  const cases = [
    [{}, "none"],
    [{ outcome: { kind: "offered" }, offer: tag }, "offered"],
    [{ outcome: { kind: "released", at }, tag }, "live"],
    [{ inFlight: tag, chip: { state: "ok", version: "v1.1.0" } }, "releasing"],
    [{ outcome: { kind: "failed" }, tag }, "failed"],
    [refused, "failed"],
    [{ outcome: { kind: "stalled", at }, tag }, "stalled"],
    [{ outside: true, offer: tag }, "outside"],
  ] as const satisfies ReadonlyArray<readonly [ProductionStandingInput, string]>;
  for (const [standing, kind] of cases) {
    const model = production(standing);
    expect(model.kind).toBe(kind);
    expect(production(standing, settings)).toEqual(model);
  }
  expect(refused.outcome?.kind).toBe("refused");
  expect(production(refused).reason).toBeUndefined();
  const inFlight = { inFlight: tag, progress: "1 of 2" };
  const mine = production({ ...inFlight, requestedBy: { mine: true, name: "Dana" } });
  const another = production({ ...inFlight, requestedBy: { mine: false, name: "Ada" } });
  expect(mine.tag).toBe(tag);
  expect(mine.text).toContain("goes live");
  expect(mine.text).toContain(inFlight.progress);
  expect(mine.byline).toBeDefined();
  expect(mine.byline).not.toContain("Dana");
  expect(another.byline).toContain("Ada");
  const live = production({
    outcome: { kind: "released", at },
    tag,
    offer: "v1.3.0",
    lacksOwnDomain: true,
  });
  expect(live).toMatchObject({ kind: "live", tag, at, offer: "v1.3.0" });
  expect(live.domainLine).toBeDefined();
  expect(production(inFlight).domainLine).toBeUndefined();
  expect(
    production({ chip: { state: "ok", version: tag }, lacksOwnDomain: false }).domainLine,
  ).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/work/placeLine.ts | byline: byline === undefined ? releaseLine : `${releaseLine} · ${byline}` → byline: releaseLine
it("WSA95: A Down or Stopped Production line keeps its status and names the in-flight release and its requester beneath it", () => {
  const requestedBy = { mine: false, name: "Ada" };
  for (const state of ["down", "stopped"] as const) {
    const chip = { state };
    const idle = production({ chip });
    expect(idle.kind).toBe(state);
    expect(idle.byline).toBeUndefined();

    const line = production({ chip, inFlight: tag, requestedBy });
    expect(line.kind).toBe(state);
    expect(line.byline).toContain(tag);
    expect(line.byline).toContain(requestedBy.name);
  }
});

function push(
  verdict: HqPushCi["verdict"],
  watch: HqPushCi["watch"] = "finished",
): HqPushNavigationJob {
  return {
    id: "stage-push",
    kind: "push",
    service: "issues",
    sha,
    state: "pushed",
    cause: "merge",
    ref: "staging",
    reason: null,
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at,
    endedAt: at,
    supersededBy: null,
    evidence: {
      attempt,
      nextActor: "none",
      nextAction: "",
      confirmed: {
        ref: attempt.ref,
        remote,
        before: null,
        after: sha,
        at,
        via: "answer",
      },
      ci: {
        sha,
        verdict,
        watch,
        failed: verdict === "failed" ? [failedCheck] : [],
        required: null,
        done: verdict === "running" ? 1 : 2,
        total: 2,
        reason: verdict === "unreadable" ? "Git host is unavailable" : null,
        readAt: at,
        until: at,
      },
    },
  };
}

function stage(standing: StageStanding, reader: typeof board | typeof settings | typeof release) {
  return placeStandingLine({ kind: "stage", standing, addresses: [] }, reader);
}

const git = { kind: "git", place, branch: "staging", complete: true, coversRelease: true } as const;

// witness: packages/client-runtime/src/zerops/work/stageLine.ts | link: board ? "details" : undefined, → link: board ? "open" : undefined,
it("WSA84: The Board and Settings show the same Stage facts, with actions tied to each standing", () => {
  const cases: ReadonlyArray<readonly [StageStanding, Partial<StageLine>]> = [
    [{ kind: "none", count: 2 }, { link: "add" }],
    [{ kind: "setup" }, { tone: "busy" }],
    [
      { kind: "setup-failed", count: 2, reason: "Service limit" },
      { tone: "failed", link: "details" },
    ],
    [
      { kind: "building", place, title: "Sort receipts" },
      { text: expect.stringContaining("Sort receipts"), place, tone: "busy" },
    ],
    [
      {
        kind: "ahead",
        place,
        count: 2,
        liveTag: tag,
        first: false,
        together: true,
        runsMain: true,
      },
      { text: expect.stringContaining("2 ahead"), place, link: "open" },
    ],
    [
      { kind: "same", place, tag },
      { text: expect.stringContaining(tag), place, link: "open" },
    ],
    [
      { ...git, pushes: [push("running", "watching")] },
      { place, branch: "staging", tone: "busy" },
    ],
    [
      { ...git, pushes: [push("running", "stopped")] },
      { text: expect.stringContaining("1 of 2"), place, tone: undefined },
    ],
    [
      { ...git, pushes: [push("failed")] },
      { place, tone: "failed", check: { label: failedCheck.name, url: failedCheck.url } },
    ],
    [
      { ...git, pushes: [push("unreadable")] },
      { text: expect.stringContaining("Git host is unavailable"), place },
    ],
    [
      { ...git, pushes: [push("none", "watching")] },
      { place, tone: "busy" },
    ],
    [
      { ...git, pushes: [push("none")] },
      { word: expect.stringContaining("not reported"), place },
    ],
    [
      { ...git, pushes: [{ ...push("none"), state: "refused" }] },
      { place, tone: "failed", retryRepo: "issues" },
    ],
    [
      {
        ...git,
        pushes: [
          {
            ...push("none"),
            state: "unresolved",
            evidence: { attempt, nextActor: "person", nextAction: "Confirm the push" },
          },
        ],
      },
      { place, link: "details" },
    ],
    [
      { ...git, pushes: [{ ...push("none"), state: "queued", evidence: null }] },
      { place, tone: "busy" },
    ],
    [
      { kind: "failed", place, reason: "Build exited", gitProduction: false },
      { place, tone: "failed", link: "details" },
    ],
    [
      { kind: "other-source", place, branches: ["demo"] },
      { text: expect.stringContaining("demo"), place },
    ],
  ];
  for (const [standing, expected] of cases) {
    const line = stage(standing, board);
    expect(line).toMatchObject({ ...expected, tier: "stage" });
    expect(stage(standing, settings)).toEqual(line);
  }
  expect(
    placeStandingLine(
      { kind: "stage", standing: { kind: "none", count: 2 }, addresses: [] },
      { kind: "settings", canAdd: false },
    ),
  ).toBeUndefined();
});

function gitFlow(
  job: HqPushNavigationJob,
  entries: ReadonlyArray<{ service: string; commit: string }>,
) {
  const environment = {
    id: place,
    name: "stage",
    tier: "stage",
    target: { kind: "git", branch: "staging", delivery: "direct" },
    sources: ["main"],
    order: 1,
    keyHeld: true,
    keyInvalid: false,
    jobs: [job],
    remotes: [{ repo: "issues", url: remote.url }],
    birth: null,
    release: null,
  } satisfies HqGitNavigationEnvironment;
  const repo = {
    role: "project" as const,
    name: "issues",
    mainHead: sha,
    updatedAt: at,
    remote: {
      ...remote,
      keptAt: at,
      keptBy: "owner",
      expiresAt: null,
      invalidSince: null,
      via: "token" as const,
      githubAppId: null,
    },
    main: { branch: "main", head: sha, movedAt: null, movedBy: null },
  };
  const { environments: environmentInputs } = canonicalGroupStopsOf({
    environments: [environment],
    projects: [],
    versions: new Map(),
    recipe: undefined,
    git: { repos: [repo] },
  });
  return {
    ladder: applicationLadder({ environments: environmentInputs }),
    environmentInputs,
    stageEnvironments: [environment],
    merged: [],
    repos: [repo],
    release: {
      entries,
      git: undefined,
      repositories: new Map([
        ["tracker", "issues"],
        ["storefront", "app"],
      ]),
    },
  };
}

// witness: packages/client-runtime/src/data/projections/stageStanding.ts | if (follows !== undefined) return { kind: "building", place, branches: follows }; → if (follows !== undefined) return { kind: "other-source", place, branches: follows };
it("WSA-BRANCHBUILDING: A Stage that follows a branch says it is building that branch while a deploy runs, a failed deploy as failed, and names the branch once it stands; breaks: the Stage reads green on its branch while it deploys", () => {
  const { environmentInputs, ladder, ...flow } = gitFlow(push("none"), []);
  const [environment] = environmentInputs;
  if (environment === undefined) throw new Error("expected the Stage");
  const line = (state: HqJob["state"]) => {
    const stage = {
      ...environment,
      target: { kind: "zerops" as const, projectId: ProjectId.make("stage-project") },
      sources: ["demo"],
      services: [{ hostname: "web", deploy: { latest: { sha, state } as HqJob, live: null } }],
    };
    const { standing } = stageStanding(
      { ...flow, environmentInputs: [stage], ladder: { ...ladder, mainStages: [] } },
      undefined,
      { stop: { id: place, state: "deployed" } as unknown as GroupFlowStop, lines: undefined },
    );
    return placeStandingLine({ kind: "stage", standing, addresses: [] }, board);
  };
  expect(line("building")).toMatchObject({ tone: "busy", text: "building demo" });
  expect(line("failed")).toMatchObject({ tone: "failed" });
  expect(line("live")).toMatchObject({ text: expect.stringContaining("demo") });
  expect(line("live")?.tone).not.toBe("busy");
});

// witness: packages/client-runtime/src/data/projections/stageStanding.ts | if (chip?.state === "unknown") → if (chip?.state === "unknown" && flow === undefined)
it("WSA-STAGEPROJECT: If Zerops reports a failed project, Stage shows that reason even when HQ knows the branch and its last deploy", () => {
  const flow = gitFlow(push("none"), []);
  const [environment] = flow.environmentInputs;
  if (environment === undefined) throw new Error("expected the Stage");
  const live = { sha, state: "live" } as HqJob;
  const stage = {
    ...environment,
    target: { kind: "zerops" as const, projectId: ProjectId.make("stage-project") },
    sources: ["demo"],
    services: [{ hostname: "web", deploy: { latest: live, live } }],
  };
  const version = deployedVersion(sha);
  const stop = {
    id: place,
    name: "Stage",
    source: "demo",
    state: "deployed",
    version,
    served: version,
    addresses: [],
  } as const;
  const lines = applicationPlaceFacts({
    flow: {
      stages: [stop],
      main: { head: undefined, hasCode: true, notLive: 0, notLiveAtLeast: false },
      production: { kind: "absent" },
      creatingStages: [],
    },
    itemOf: () => ({ status: "FAILED" }),
    nameOf: (stop) => stop.name,
    deploymentOf: () => undefined,
    releases: undefined,
    releaseFailed: false,
    untold: [],
  });
  const { standing } = stageStanding(
    { ...flow, environmentInputs: [stage], ladder: { ...flow.ladder, mainStages: [] } },
    undefined,
    { stop, lines },
  );
  expect(placeStandingLine({ kind: "stage", standing, addresses: [] }, board)?.text).toBe(
    "Unknown · project Failed",
  );
});

// witness: packages/client-runtime/src/data/projections/stageStanding.ts | own !== undefined && stop.state === "deploying" → own !== undefined && stop.state === "failed"
it("WSA-DEPLOYFIRST: A Stage Zerops deploys to now is building, whatever HQ last recorded there; breaks: the project page says On demo in green while the Stage's own page says Deploying", () => {
  const { environmentInputs, ladder, ...flow } = gitFlow(push("none"), []);
  const [environment] = environmentInputs;
  if (environment === undefined) throw new Error("expected the Stage");
  const line = (state: HqJob["state"], runtime: GroupFlowStop["state"]) => {
    const stage = {
      ...environment,
      target: { kind: "zerops" as const, projectId: ProjectId.make("stage-project") },
      sources: ["demo"],
      services: [{ hostname: "web", deploy: { latest: { sha, state } as HqJob, live: null } }],
    };
    const { standing } = stageStanding(
      { ...flow, environmentInputs: [stage], ladder: { ...ladder, mainStages: [] } },
      undefined,
      { stop: { id: place, state: runtime } as unknown as GroupFlowStop, lines: undefined },
    );
    return placeStandingLine({ kind: "stage", standing, addresses: [] }, board);
  };
  expect(line("live", "deploying")).toMatchObject({ tone: "busy", text: "building demo" });
  expect(line("failed", "deploying")).toMatchObject({ tone: "busy" });
  expect(line("live", "deployed")?.tone).not.toBe("busy");
});

// witness: packages/client-runtime/src/zerops/work/stageLine.ts | if (reader.kind === "release" && !stage.coversRelease) → if (reader.kind === "release" && pushes.length === 0)
it("WSA85: A release sees Git Stage CI only when that Stage carries every repository and commit in the release", () => {
  const tracker = { service: "tracker", commit: sha };
  for (const verdict of ["passed", "running", "failed"] as const) {
    const job = push(verdict, verdict === "running" ? "watching" : "finished");
    const covered = stageStanding(gitFlow(job, [tracker]), undefined);
    expect(covered).toMatchObject({ kind: "git", coversRelease: true });
    const coveredLine = placeStandingLine(
      { kind: "stage", standing: covered, addresses: [] },
      release,
    );
    expect(coveredLine?.text).toMatch(new RegExp(verdict, "u"));
    for (const missing of [
      [tracker, { service: "storefront", commit: sha }],
      [{ ...tracker, commit: "b".repeat(40) }],
    ]) {
      const uncovered = stageStanding(gitFlow(job, missing), undefined);
      expect(uncovered).toMatchObject({ kind: "git", coversRelease: false });
      const model = placeStandingLine(
        { kind: "stage", standing: uncovered, addresses: [] },
        release,
      );
      expect(model?.text).toMatch(/staging.*doesn.t carry.*release.*commits/u);
      expect(model?.text).not.toMatch(/CI (passed|running|failed)|passed CI/u);
      expect(model).not.toHaveProperty("check");
      expect(
        placeStandingLine({ kind: "stage", standing: uncovered, addresses: [] }, board)?.text,
      ).toMatch(new RegExp(verdict, "u"));
    }
  }
});

// witness: packages/client-runtime/src/zerops/work/placeLine.ts | ? operationFailureWords(failure, "release") → ? failure.code
it("WSA86: Places word a structured operation failure through the operation's own reason", () => {
  const failure = { step: "create", code: "zerops_platform_error", origin: "zerops_process", at };
  const line = production({
    tag,
    outcome: { kind: "failed", error: "Internal platform trace" },
    failure,
  });
  expect(line.reason).toBe(operationFailureWords(failure, "release"));
  expect(line.text).not.toContain("Internal platform trace");
  expect(line.details).toBe("Internal platform trace");
});

// witness: packages/client-runtime/src/zerops/work/placeLine.ts | const address = addressLink(firstAddress(place.addresses, { kind: "application" })); → const address = addressLink(place.addresses.findLast(({ open }) => open));
it("WSA152: A place's line stands at the address its projection marks as where people open it, a stage's as production's; breaks: Places and the navigation show one stage at two different addresses", () => {
  const at = (url: string, place: "production" | "stage", open = true): AppAddress => ({
    ...(url === "https://storefront.example/" ? { frontDoor: true as const } : {}),
    key: url,
    host: url.replace(/^https:\/\//u, ""),
    url,
    place,
    kind: place,
    part: "web",
    state: "live",
    answers: open ? "serves" : "stopped",
    open,
    listed: open,
    tab: url,
    line: [],
    versionKey: undefined,
  });
  // `applicationPlaces` order, its front door's first, and the one it marks as where people open it.
  const urls = [
    "https://stopped.example/",
    "https://storefront.example/",
    "https://api.example/",
    "https://app-1234.prg1.zerops.app",
  ];
  const addressesOf = (place: "production" | "stage") =>
    urls.map((url, index) => at(url, place, index > 0));
  const line = placeStandingLine(
    {
      kind: "production",
      standing: { chip: { state: "ok", version: tag } },
      addresses: addressesOf("production"),
    },
    board,
  );
  expect(line?.address).toEqual({ url: "https://storefront.example/", host: "storefront.example" });
  const stageLine = placeStandingLine(
    { kind: "stage", standing: { kind: "same", place, tag }, addresses: addressesOf("stage") },
    board,
  );
  expect(stageLine?.address).toEqual({
    url: "https://storefront.example/",
    host: "storefront.example",
  });
});

// witness: packages/client-runtime/src/zerops/work/stageLine.ts | job.service === repo && → true &&
it("WSA90: Merged Work reads a Git Stage check only for its own repository and commit", () => {
  const flow = gitFlow(push("running", "watching"), []);
  const work = { state: "merged", mine: true } as const;
  const reader = { mateName: "Wren", person: () => undefined };
  const stage = stageStanding(flow, undefined);
  const step = (repo: string, mergedSha: string, stage: StageStanding | undefined) => {
    const changeEvidence = {
      repos: [{ repo }],
      merge: {
        id: "merge",
        version: 1,
        by: "dana",
        state: "merged",
        repos: [{ repo, via: "hq", state: "merged", mergedSha }],
      },
    } as const;
    return workStep({ ...work, changeEvidence, stage }, reader);
  };
  const repo = "issues";
  const change = {
    repos: [{ repo, mergedSha: sha }],
    work: { key: "c:1", title: "Work title", state: work.state, stands: null },
  };
  const attributed = workStageStanding(flow, change, undefined, undefined);
  expect(step(repo, sha, attributed)).toMatchObject({ cell: "M1g", tone: "busy" });
  expect(step(repo, sha, stage)).toMatchObject({ cell: "M1g", tone: "busy" });
  for (const [other, commit] of [
    ["app", sha],
    [repo, "b".repeat(40)],
  ] as const) {
    const answer = step(other, commit, stage);
    expect(answer.cell).toBe("M15");
    expect(answer.stage).toBeUndefined();
  }
});
