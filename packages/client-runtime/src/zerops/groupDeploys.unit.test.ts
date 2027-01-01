import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import type { HqNavigationEnvironment, HqNavigationJob } from "@t3tools/shared/hqStream";
import { expect, it } from "vite-plus/test";

import { recordedValue } from "../data/__fixtures__/recorded.ts";
import { releaseCandidate } from "./release.ts";
import { mergedChangesHere } from "./groupRows.ts";
import {
  canonicalGroupStopsOf,
  appRecipeOf,
  canonicalEnvironmentRowInputsOf,
} from "./groupDeploys.ts";
import { readNavigationEnvironments } from "./hq/environments.ts";

// witness: packages/client-runtime/src/zerops/groupDeploys.ts | refused: stand === "refused", → refused: stand === "failed",
it("ZV188: A release's creation HQ refused is told apart from one Zerops failed or left unresolved, by HQ's job state alone; breaks: a person is told Zerops could not create a service HQ never asked Zerops for.", () => {
  const job: HqNavigationJob = {
    id: "job-1",
    kind: "delta",
    service: null,
    sha: null,
    state: "refused",
    cause: "release",
    ref: "v0.1.0",
    reason: "The setup is missing",
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: "2026-11-25T21:13:49Z",
    endedAt: "2026-11-25T21:13:49Z",
    supersededBy: null,
    services: ["app"],
  };
  const environment: HqNavigationEnvironment = {
    id: HqEnvironmentId.make("production"),
    target: { kind: "zerops", projectId: ProjectId.make("project") },
    tier: "production",
    name: "production",
    sources: ["release"],
    order: 1,
    keyHeld: true,
    keyInvalid: false,
    jobs: [],
    release: null,
    birth: null,
  };
  const rows = [
    ["refused", { state: "failed", refused: true }],
    ["failed", { state: "failed" }],
    [
      "unresolved",
      {
        state: "not-known",
        reason: "It isn't known how this deploy ended. Check it in Platform, or run it again.",
      },
    ],
    [
      "unknown",
      {
        state: "not-known",
        reason:
          "How this deploy stands could not be read by this version of Mate. Reload to update it.",
      },
    ],
    ["live", { state: "created" }],
  ] as const;
  for (const [state, expected] of rows) {
    const [row] = canonicalEnvironmentRowInputsOf({
      environments: [{ ...environment, jobs: [{ ...job, state }] }],
      projectNames: new Map(),
      services: [],
      versions: new Map(),
    });
    if (expected.state === "not-known")
      expect(row?.creationFailures).toEqual([{ tag: "v0.1.0", ...expected, services: ["app"] }]);
    expect(row?.releaseCreations).toEqual([
      {
        tag: "v0.1.0",
        reason: "The setup is missing",
        ...expected,
        services: ["app"],
        at: "2026-11-25T21:13:49Z",
        endedAt: "2026-11-25T21:13:49Z",
      },
    ]);
  }
});

// witness: packages/client-runtime/src/zerops/groupDeploys.ts |       const releaseJobs = environment.jobs.filter((job) => named.has(job.id)); →       const releaseJobs = environment.jobs.filter((job) => job.cause === "release");
it("ZV-RELEASE-JOBS: A production's release reads the jobs HQ names for it, by id, a Run again HQ reads in place of its failed deploy included, and no job HQ does not name or the environment no longer lists; breaks: a release sheet keeps the first failure after Run again, or draws a job of another release", () => {
  const job = (
    id: string,
    service: string,
    cause: HqNavigationJob["cause"],
    state: HqNavigationJob["state"],
  ): HqNavigationJob => ({
    id,
    kind: "deploy",
    service,
    sha: "a".repeat(40),
    state,
    cause,
    ref: cause === "release" ? "v1.4.0" : null,
    reason: null,
    appVersionId: null,
    processId: null,
    requestedBy: null,
    at: "2026-12-17T11:39:00Z",
    endedAt: null,
    supersededBy: null,
  });
  const jobs = [
    job("41", "api", "release", "failed"),
    job("42", "web", "release", "live"),
    job("43", "api", "run_again", "building"),
    job("44", "worker", "release", "live"),
  ];
  const environment: HqNavigationEnvironment = {
    id: HqEnvironmentId.make("production"),
    target: { kind: "zerops", projectId: ProjectId.make("project") },
    tier: "production",
    name: "production",
    sources: ["release"],
    order: 1,
    keyHeld: true,
    keyInvalid: false,
    jobs,
    release: {
      id: "7",
      tag: "v1.4.0",
      endedAt: null,
      leftOut: [],
      jobs: ["42", "43", "45"],
      requestedBy: "user-1",
      state: "rolling",
      failed: [],
      steps: [],
    },
    birth: null,
  };
  const read = (release: HqNavigationEnvironment["release"]) =>
    canonicalEnvironmentRowInputsOf({
      environments: [{ ...environment, release }],
      projectNames: new Map(),
      services: [],
      versions: new Map(),
    })[0]?.releaseJobs?.map(({ id }) => id);
  expect(read(environment.release)).toEqual(["42", "43"]);
  expect(read(environment.release === null ? null : { ...environment.release, jobs: [] })).toBe(
    undefined,
  );
});

const stageCreation = (over: Partial<HqNavigationJob>): HqNavigationJob => ({
  id: "1",
  kind: "delta",
  service: null,
  sha: null,
  state: "refused",
  cause: "merge",
  ref: null,
  reason: null,
  appVersionId: null,
  processId: null,
  requestedBy: null,
  at: "2026-12-23T10:00:00Z",
  endedAt: "2026-12-23T10:00:01Z",
  supersededBy: null,
  services: ["mailer"],
  ...over,
});
const selected = (repo: string, sha: string, cause = "merge") => ({
  repo,
  sha,
  cause,
  by: null,
  at: "2026-12-23T10:00:00Z",
  sourceSha: sha,
  behind: false,
});
const stageRow = (
  jobs: ReadonlyArray<HqNavigationJob>,
  recipe = "a",
  gone?: ReadonlyArray<string>,
) =>
  canonicalEnvironmentRowInputsOf({
    gone: gone === undefined ? undefined : { stage: gone },
    environments: [
      {
        id: HqEnvironmentId.make("stage"),
        target: { kind: "zerops", projectId: ProjectId.make("project") },
        tier: "stage",
        name: "stage",
        sources: ["main"],
        order: 1,
        keyHeld: true,
        keyInvalid: false,
        jobs,
        release: null,
        birth: null,
        stage: {
          source: { kind: "main" },
          follow: { afterMerge: "every-push", may: [] },
          selection: [selected("api", "c"), selected("group", recipe)],
          may: [],
        },
      },
    ],
    projectNames: new Map(),
    services: [],
    versions: new Map(),
  })[0];

// witness: packages/client-runtime/src/zerops/groupDeploys.ts | job.state === "unknown" ? { unread: true } : {} → job.state === "unresolved" ? { unread: true } : {}
it("ZV-STAGEADDUNREAD: A Stage's service whose newest creation stands in a state newer than this build says so; breaks: the page offers Add over a creation under way", () => {
  expect(stageRow([stageCreation({ state: "unknown", endedAt: null })])?.stageNotCreated).toEqual([
    {
      service: "mailer",
      jobId: "1",
      state: "not-known",
      refused: false,
      reason:
        "How this deploy stands could not be read by this version of Mate. Reload to update it.",
      unread: true,
    },
  ]);
});

// witness: packages/client-runtime/src/zerops/groupDeploys.ts |       if (seen.has(service)) continue; →       if (false) continue;
it("ZV-STAGENOTCREATED: A Stage's service is not created by its newest creation alone, with why in a person's words; breaks: a service added since still reads as refused, or a refused one says nothing or HQ's own text", () => {
  const unresolved = stageCreation({ state: "unresolved", reason: "Internal reason" });
  expect(stageRow([unresolved])?.stageNotCreated).toEqual([
    {
      service: "mailer",
      jobId: "1",
      state: "not-known",
      refused: false,
      reason: "It isn't known how this deploy ended. Check it in Platform, or run it again.",
    },
  ]);
  const refused = stageCreation({ reason: "HQ cannot build mailer" });
  const said = [
    {
      service: "mailer",
      jobId: "1",
      state: "failed",
      refused: true,
      reason: "Mate can't build mailer from what the setup files say.",
    },
  ];
  expect(stageRow([refused])?.stageNotCreated).toEqual(said);
  const now =
    "Cannot build mailer (it names no setup); a service built from code needs this application's repository and a setup";
  expect(stageRow([stageCreation({ reason: now })])?.stageNotCreated).toEqual(said);
  const added = stageCreation({ id: "2", state: "live", at: "2026-12-23T11:00:00Z" });
  expect(stageRow([refused, added])?.stageNotCreated).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/groupDeploys.ts | find(({ repo }) => repo === RECIPE_REPO) → find(() => true)
it("ZV-STAGELEFTOUT: A service a creation left out says why on its own, also where the rest was made, until a newer creation names it, and whether the Stage took other setup files since; breaks: a part-made Stage says nothing of the service it lacks, or offers an Add HQ refuses again", () => {
  const part = stageCreation({
    state: "live",
    services: ["api"],
    unbuildable: [
      { hostname: "mailer", why: "foreign_build", address: "https://user:token@git.test/mailer" },
    ],
    recipe: "a",
  });
  const lacks = {
    service: "mailer",
    jobId: "1",
    state: "failed",
    refused: true,
    reason:
      "Mate can't build mailer from git.test/mailer. The setup files need one of this project's repositories there.",
  };
  expect(stageRow([part], "a")?.stageNotCreated).toEqual([{ ...lacks, setup: "same" }]);
  expect(stageRow([part], "b")?.stageNotCreated).toEqual([{ ...lacks, setup: "changed" }]);
  const added = stageCreation({ id: "2", state: "live", at: "2026-12-23T11:00:00Z" });
  expect(stageRow([part, added], "b")?.stageNotCreated).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/groupDeploys.ts |     for (const left of job.unbuildable ?? []) { →     for (const left of [] as NonNullable<typeof job.unbuildable>) {
it("ZV-STAGERECORDED: What HQ's own stream says of a Stage is read whole: a service left out of a creation that made the rest, one left out of a creation that made nothing, and the change that holds its Update; breaks: the Stage's page is silent where HQ answers", () => {
  const read = (name: "left-out" | "not-created" | "update-held") => {
    const frame = recordedValue("scope-reset", `mate-hq/navigation.stage.${name}`) as {
      readonly values: ReadonlyArray<{ readonly key: string; readonly value: object }>;
    };
    const { environments, unread } = readNavigationEnvironments(
      frame.values.flatMap(({ key, value }) =>
        key.startsWith("deploys:")
          ? // The recorder replaces the closed words of a service's jobs, so none of them decodes.
            (Reflect.get(value, "environments") as object[]).map((sent) => ({
              ...sent,
              services: [],
            }))
          : [],
      ),
    );
    expect(unread).toEqual([]);
    const stage = environments.find(({ tier }) => tier === "stage")!;
    return {
      left: stageRow([stage.delta!], stage.delta!.recipe!)?.stageNotCreated?.map(
        ({ service, refused, setup }) => ({ service, refused, setup }),
      ),
      held: "stage" in stage ? stage.stage?.held : undefined,
    };
  };
  expect([read("left-out"), read("not-created"), read("update-held")]).toEqual([
    { left: [{ service: "v32", refused: true, setup: "same" }], held: null },
    { left: [{ service: "v31", refused: true, setup: "same" }], held: null },
    { left: [{ service: "v32", refused: true, setup: "same" }], held: { change: 3 } },
  ]);
});

// witness: packages/client-runtime/src/zerops/groupDeploys.ts |   return said.replace(/\/\/[^/@\s]+@/gu, "//"); →   return said;
it("ZV-CREATIONREASONSIGNIN: A creation's reason never shows the sign-in inside a build address; breaks: a token in a setup file is read on the Stage's page", () => {
  const row = stageRow([
    stageCreation({ reason: "Import of mailer failed (https://user:token@git.test/mailer)" }),
  ]);
  expect(row?.stageNotCreated?.[0]?.reason).toBe(
    "Import of mailer failed (https://git.test/mailer)",
  );
});

// witness: packages/client-runtime/src/zerops/hq/environments.ts | deploy: over ? runs : deploy, left → deploy, left
it("ZV-STAGE-LEFT-DEPLOY: A Stage's service whose newest deploy ended without a version, of a commit HQ says the Stage has left, stands by what it runs, while one HQ does not say so of, one under way and one HQ could not follow still show; breaks: after a deploy fails and its Stage goes back, the page offers Run again of a commit the Stage does not want", () => {
  const deployOf = (id: string, state: HqNavigationJob["state"], left = false) =>
    stageCreation({
      id,
      kind: "deploy",
      service: "api",
      services: [],
      sha: id,
      state,
      ...(left ? { left } : {}),
    });
  const read = (jobs: ReadonlyArray<HqNavigationJob>) => {
    const service = stageRow(jobs)?.services.find(({ hostname }) => hostname === "api");
    return [service?.deploy?.latest.id, service?.left];
  };
  const live = deployOf("1", "live");
  for (const state of ["failed", "refused", "skipped"] as const) {
    expect(read([deployOf("2", state, true), live])).toEqual(["1", true]);
    expect(read([deployOf("2", state), live])).toEqual(["2", undefined]);
    expect(read([deployOf("2", state, true)])).toEqual([undefined, true]);
  }
  expect(read([deployOf("2", "building"), live])).toEqual(["2", undefined]);
  expect(read([deployOf("2", "unresolved", true), live])).toEqual(["2", true]);
});

// witness: packages/client-runtime/src/zerops/hq/environments.ts | const left = latest.left === true; → const left = latest.state === "failed";
it("ZV-STAGE-OWN-REPO: A Stage keeps its service's failed deploy and its Run again when main's recipe has moved that service to another repository; breaks: production maps web to another repository and the Stage's failure disappears", () => {
  const row = canonicalEnvironmentRowInputsOf({
    environments: [
      {
        id: HqEnvironmentId.make("stage"),
        target: { kind: "zerops", projectId: ProjectId.make("project") },
        tier: "stage",
        name: "stage",
        sources: ["main"],
        order: 1,
        keyHeld: true,
        keyInvalid: false,
        jobs: [
          stageCreation({
            id: "2",
            kind: "deploy",
            service: "web",
            services: [],
            sha: "a",
            state: "failed",
          }),
        ],
        release: null,
        birth: null,
        stage: {
          source: { kind: "main" },
          follow: { afterMerge: "every-push", may: [] },
          selection: [selected("shop", "a"), selected("web", "b")],
          may: [],
        },
      },
    ],
    projectNames: new Map(),
    services: [],
    versions: new Map(),
  })[0];
  expect(row?.services).toMatchObject([
    { hostname: "web", deploy: { latest: { id: "2", state: "failed" } } },
  ]);
  expect(row?.services[0]?.left).toBeUndefined();
});

// witness: packages/client-runtime/src/zerops/groupDeploys.ts | if (service.role !== "app") continue; → if (service.role === "managed") continue;
it("ZV-PJ-SOURCE: A public or foreign repository with a project repository's name supplies neither a release entry nor a setup", () => {
  const importYaml =
    "services:\n  - hostname: tool\n    buildFromGit: https://github.com/example/api.git\n  - hostname: other\n    buildFromGit: https://example.test/other/api.git\n  - hostname: web\n    buildFromGit: https://example.test/app/api.git\n    zeropsSetup: site";
  const service = { type: "nodejs@22", available: false, copies: 1 };
  const tierFacts = {
    corePackage: "LIGHT",
    services: [
      { ...service, hostname: "tool", role: "public" },
      { ...service, hostname: "other", role: "unbuildable" },
      { ...service, hostname: "web", role: "app", repo: "api", setup: "site" },
    ],
  } as const;
  const recipe = appRecipeOf({
    stage: { state: "absent" },
    production: { state: "present", mainHead: "head", importYaml, tierFacts },
  })!;
  expect([...recipe.productionSetups]).toEqual([["web", "site"]]);
  expect([
    ...releaseCandidate({
      productionRepositories: recipe.productionRepositories,
      repos: [{ name: "api", mainHead: "head" }] as never,
    }).candidate,
  ]).toEqual([["web", "head"]]);
});

// witness: packages/client-runtime/src/zerops/groupDeploys.ts | recipe?.stageRepositories → recipe?.productionRepositories
it("ZV-TIER-REPOS: Stage and Production show the merged changes of their own repositories when both call a service web", () => {
  const tier = (repo: string) =>
    ({
      state: "present",
      mainHead: "head",
      importYaml: `services: [{hostname: web, buildFromGit: https://example.test/app/${repo}.git}]`,
      tierFacts: {
        corePackage: "LIGHT",
        services: [
          {
            hostname: "web",
            type: "nodejs@22",
            available: false,
            copies: 1,
            role: "app",
            repo,
            setup: "web",
          },
        ],
      },
    }) as const;
  const projects = (["stage", "production"] as const).map((name) => ({
    name,
    projectId: ProjectId.make(name),
    services: [{ serviceId: name, hostname: "web" }],
  }));
  const { environments } = canonicalGroupStopsOf({
    recipe: appRecipeOf({ stage: tier("site"), production: tier("store") }),
    projects,
    versions: new Map(),
    environments: projects.map(({ name, projectId }, order) => ({
      id: HqEnvironmentId.make(name),
      name,
      tier: name,
      order,
      target: { kind: "zerops", projectId },
      sources: name === "stage" ? ["main"] : ["release"],
      keyHeld: true,
      keyInvalid: false,
      jobs: [],
      release: null,
      birth: null,
    })),
  });
  const changes = ["site", "store"].map((repo) => ({ repos: [{ repo }] }));
  expect(environments.map(({ services }) => services[0]?.repository)).toEqual(["site", "store"]);
  expect(environments.map(({ services }) => mergedChangesHere(changes, services))).toEqual([
    [changes[0]],
    [changes[1]],
  ]);
});

// witness: packages/client-runtime/src/zerops/groupDeploys.ts | !gone.has(hostname) && → true &&
// witness: packages/client-runtime/src/zerops/groupDeploys.ts | filter((name) => !neverCreated.has(name)) → filter(() => true)
it("ZV-SERVICE-GONE: A service removed from Zerops is in no row, so its old failure is nobody's, and one Zerops never created keeps its failure; breaks: a Stage reads Deploy failed for a part it no longer has, and its page asks to run it again", () => {
  const failed = stageCreation({
    kind: "deploy",
    service: "api",
    services: [],
    sha: "a",
    state: "failed",
  });
  const names = (jobs: ReadonlyArray<HqNavigationJob>, gone: ReadonlyArray<string>) =>
    stageRow(jobs, "a", gone)?.services.map(({ hostname }) => hostname);
  expect(names([failed], [])).toEqual(["api"]);
  expect(names([failed], ["api"])).toEqual([]);
  const never = stageCreation({ id: "2", services: ["api"] });
  expect(names([never, failed], ["api"])).toEqual(["api"]);
});

// witness: packages/client-runtime/src/zerops/groupDeploys.ts | Date.parse(creation.at) > Date.parse(held.at) → false
// witness: packages/client-runtime/src/zerops/groupDeploys.ts | Date.parse(latest.at) > Date.parse(at); → false;
it("ZV-SERVICE-GONE-PROD: A Production's service that a later release created or deployed is in no row once it is removed from Zerops, whatever older creations HQ still lists, and one no release created keeps its failure; breaks: an open project reads Not known over a Production that runs, and Live again once its page closes", () => {
  const creation = (id: string, state: HqNavigationJob["state"], at: string) =>
    stageCreation({ id, state, at, cause: "release", ref: `v${id}`, services: ["api"] });
  const deploy = (id: string, state: HqNavigationJob["state"], at: string, ran: boolean) =>
    stageCreation({
      id,
      kind: "deploy",
      service: "api",
      services: [],
      sha: "a",
      cause: "release",
      ref: `v${id}`,
      state,
      at,
      appVersionId: ran ? id : null,
    });
  const names = (jobs: ReadonlyArray<HqNavigationJob>) =>
    canonicalEnvironmentRowInputsOf({
      gone: { production: ["api"] },
      environments: [
        {
          id: HqEnvironmentId.make("production"),
          target: { kind: "zerops", projectId: ProjectId.make("project") },
          tier: "production",
          name: "production",
          sources: ["release"],
          order: 1,
          keyHeld: true,
          keyInvalid: false,
          jobs,
          release: null,
          birth: null,
        },
      ],
      projectNames: new Map(),
      services: [],
      versions: new Map(),
    })[0]?.services.map(({ hostname }) => hostname);
  const first = creation("1", "unresolved", "2026-12-23T10:00:00Z");
  const refused = deploy("2", "refused", "2026-12-23T10:01:00Z", false);
  const made = creation("3", "live", "2026-12-24T10:00:00Z");
  const broke = deploy("4", "failed", "2026-12-24T10:01:00Z", true);
  expect(names([broke])).toEqual([]);
  expect(names([first, refused, made])).toEqual([]);
  expect(names([first, broke])).toEqual([]);
  expect(names([first, refused])).toEqual(["api"]);
});
