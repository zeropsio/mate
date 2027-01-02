import { readyNext } from "../../zerops/__fixtures__/nextRelease.ts";
import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "vite-plus/test";

import { changeNoticeLiterals } from "../../zerops/standingLiterals.ts";
import { mountRoster } from "../../zerops/testing/accountRoster.ts";
import type { CanonicalHqEnvironment, HqJob } from "../../zerops/hq/environments.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { detailScopeOf } from "../demand.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { liveWorkId, liveWorkOwner } from "../families/hqLiveWork.ts";
import {
  hqAppDeploysScope,
  hqAppReleasesFamily,
  hqAppReleasesScope,
} from "../families/hqNavigation.ts";
import type { OperationReceipt } from "../model.ts";
import { readsOfState } from "../store.ts";
import { environmentById } from "./appEnvironments.ts";
import { projectFlow } from "./projectFlow.ts";
import { placeLineOf } from "./place/placeLine.ts";
import { releaseOfProject } from "./project/projectRelease.ts";
import { sitesOfApplication } from "./project/projectSites.ts";
import { mateBarRelease } from "../../zerops/mateBar.ts";
import { mergedGateOf, mergedGateView } from "../../zerops/work/mergedGate.ts";
import { appWorkRecordId, hqAppWorkFamily, hqAppWorkScope } from "../families/hqAppWork.ts";

const key = {
  orgId: "org",
  appId: "shop",
  hqAddress: "https://hq.test",
  viewer: { id: "org", name: "Org", membershipId: "owner", roleCode: "OWNER" },
};

/** Production "prod" of application "shop" running web at v1.2.3, beside an application "other". */
function fixture(
  productionTag = "v1.2.3",
  releaseOffers?: Parameters<typeof seedHqNavigation>[2]["releaseOffers"],
  standing: "standing" | "removing" | "absent" = "standing",
  first?: {
    readonly places: ReadonlyArray<object>;
    readonly next: object;
    readonly keyless?: true;
  },
) {
  const registry = AtomRegistry.make();
  const store = mountRoster(
    registry,
    "org",
    [{ id: "prod", name: "Shop - Production", status: "ACTIVE" }],
    {
      services: [
        {
          id: "web",
          activeAppVersion:
            first === undefined ? { id: "v1", name: productionTag, source: "GIT" } : null,
          projectId: "prod",
          name: "web",
          status: "ACTIVE",
          isSystem: false,
          serviceStackTypeInfo: {
            serviceStackTypeName: "Node.js",
            serviceStackTypeCategory: "USER",
          },
          base: "nodejs@24",
        },
      ],
    },
  );
  seedHqNavigation(store, "org", {
    ...(releaseOffers === undefined ? {} : { releaseOffers }),
    ...(first === undefined ? {} : { nextReleases: { shop: first.next as never } }),
    structure: {
      ungrouped: [],
      apps: [
        {
          id: "shop",
          name: "Shop",
          projects: [{ projectId: "prod", name: "Production", kind: "production", mate: null }],
          environments: [
            {
              name: "production",
              tier: "production" as const,
              id: HqEnvironmentId.make("prod"),
              target: { kind: "zerops" as const, projectId: ProjectId.make("prod") },
              sources: ["release"],
              order: 1,
              keyHeld: first?.keyless !== true,
              keyInvalid: false,
              jobs: [],
              release: null,
              birth: null,
              ...(standing === "removing"
                ? {
                    operation: {
                      id: "removal",
                      kind: "production_removal",
                      phase: "delete_requested",
                      at: "2026-11-23T10:00:05Z",
                      acceptedAt: "2026-11-23T10:00:00Z",
                    },
                  }
                : {}),
            },
          ].filter(() => standing !== "absent"),
          ...(first === undefined ? {} : { places: first.places as never }),
        },
        { id: "other", name: "Other", projects: [] },
      ],
    },
  });
  return { registry, store, read: () => projectFlow.derive(readsOfState(store.state()), key) };
}

const SHA = "1234567890123456789012345678901234567890";
const OTHER_SHA = "aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa";
const job = (service: string, sha: string, id: string): HqJob => ({
  id,
  kind: "deploy",
  service,
  sha,
  state: "live",
  cause: "merge",
  ref: "main",
  reason: null,
  appVersionId: `v-${service}`,
  processId: null,
  requestedBy: null,
  at: "2026-10-13T00:00:00Z",
  endedAt: "2026-10-13T00:01:00Z",
  supersededBy: null,
});
const runtimeEnvironment: CanonicalHqEnvironment = {
  id: HqEnvironmentId.make("environment-stage"),
  target: { kind: "zerops", projectId: ProjectId.make("project-stage") },
  tier: "stage",
  name: "Stage",
  sources: ["main"],
  order: 2,
  keyHeld: true,
  keyInvalid: false,
  jobs: [job("api", SHA, "job-api"), job("worker", OTHER_SHA, "job-worker")],
  release: null,
  birth: null,
};
const gitEnvironment: CanonicalHqEnvironment = {
  ...runtimeEnvironment,
  id: HqEnvironmentId.make("git-id-is-a-real-project"),
  target: { kind: "git", branch: "main", delivery: "direct" },
  order: 1,
  name: "Git",
  jobs: [],
};

// witness: packages/client-runtime/src/data/projections/projectFlow.ts | ? [environment.target.projectId] : [] → ? [environment.id] : []
it("PJ50: An environment's id never opens a Zerops project", () => {
  const registry = AtomRegistry.make();
  const store = mountRoster(registry, "org", [
    { id: "git-id-is-a-real-project", name: "Decoy", status: "ACTIVE" },
    { id: "project-stage", name: "Shop - Stage", status: "ACTIVE" },
  ]);
  seedHqNavigation(store, "org", {
    structure: {
      ungrouped: [],
      apps: [
        {
          id: "shop",
          name: "Shop",
          projects: [
            {
              projectId: "git-id-is-a-real-project",
              name: "Decoy",
              kind: "production",
              mate: null,
            },
          ],
          environments: [runtimeEnvironment, gitEnvironment],
        },
      ],
    },
  });
  const reads = readsOfState(store.state());
  const projectsRead: string[] = [];
  const tracked: typeof reads = {
    ...reads,
    fact: (family, id) => {
      if (family === "project") projectsRead.push(id);
      return reads.fact(family, id);
    },
  };
  const flow = projectFlow.derive(tracked, key)!;
  expect([...new Set(projectsRead)]).toEqual(["project-stage"]);
  expect(flow.environments.map((row) => ({ id: row.id, target: row.target }))).toEqual([
    { id: "git-id-is-a-real-project", target: { kind: "git", branch: "main", delivery: "direct" } },
    { id: "environment-stage", target: { kind: "zerops", projectId: "project-stage" } },
  ]);
  expect(flow.environments.every((row) => !Object.hasOwn(row, "projectId"))).toBe(true);
  expect(
    environmentById.derive(tracked, { ...key, id: HqEnvironmentId.make("environment-stage") })
      ?.target,
  ).toEqual({ kind: "zerops", projectId: "project-stage" });
  expect(
    environmentById.derive(tracked, { ...key, id: HqEnvironmentId.make("project-stage") }),
  ).toBeUndefined();
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/projectFlowJoin.ts | compareReleaseTags(landed, deployedBy) > 0 → false
it("PJ-ONE-COMMIT-TWICE: Until its releases are read, Production is named by the last release HQ says landed where its parts were deployed by an older one, and a branch or a newer name stays; breaks: one commit released twice reads v1.2.3 on its card and v1.2.4 a moment later", () => {
  const nameOf = (running: string) => {
    const { registry, store, read } = fixture(running);
    const scope = hqAppWorkScope("org", "shop");
    for (const event of [
      { kind: "demand", demanded: true },
      { kind: "attempt" },
      { kind: "handshake" },
    ] as const)
      store.dispatch({ kind: "stream", key: scope, now: 0, event });
    const id = appWorkRecordId("shop", "work");
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation: 1,
      via: "hq-stream",
      members: [id],
      rows: [
        {
          family: "hqAppWork",
          id,
          revision: { kind: "hq", incarnation: "test", revision: 1 },
          value: hqAppWorkFamily.hq!.decode(
            {
              phases: { making: [], checked: [], live: null },
              notStarted: [],
              release: {
                candidate: null,
                carries: [],
                gate: "closed",
                reason: "nothing-new",
                tag: null,
                inFlight: null,
                outside: 0,
              },
              live: { tag: "v1.2.4", at: "2026-12-22T02:54:00Z" },
            },
            "work",
            { orgId: "org", ownerId: "shop" },
          )!,
        },
      ],
    });
    const label = read()?.environments[0]?.version.label;
    registry.dispose();
    return label;
  };
  expect(["v1.2.3 1234567", "v1.2.5 1234567", "main 1234567"].map(nameOf)).toEqual([
    "v1.2.4",
    "v1.2.5",
    "1234567",
  ]);
});

// witness: packages/client-runtime/src/data/projections/projectFlowJoin.ts | const inFlight = next?.inFlight ?? undefined; → const inFlight = next?.tag;
it("PJ51: Production is releasing exactly while HQ publishes the release on its way; an accepted release receipt, read again after HQ's rollout ended, never holds it", () => {
  const intent = {
    kind: "release" as const,
    orgId: "org",
    appId: "shop",
    tag: "v1.2.4",
    basis: "r1.x",
  };
  const f = fixture();
  const atom = f.store.data.project(projectFlow, key);
  const read = () => f.registry.get(atom)!.release;
  const receipt: OperationReceipt = {
    requestId: "release-request",
    operationId: "v1.2.4",
    executor: "hq",
    affected: [],
    handles: [],
    acceptance: { kind: "accepted", result: { tag: "v1.2.4", deploys: undefined } },
    outcome: { kind: "pending" },
  };
  const gateBefore = read().gate;
  f.store.dispatch({ kind: "operation-recorded", requestId: receipt.requestId, intent });
  f.store.dispatch({ kind: "operation-receipt", receipt });
  // The receipt is the press's answer, never the release's standing: HQ has said nothing yet.
  expect(read().inFlight).toBeUndefined();
  expect(read().gate).toEqual(gateBefore);
  const deploys = readsOfState(f.store.state()).fact("hqAppDeploys", "shop");
  if (deploys.kind !== "known" || !Array.isArray(deploys.value.environments))
    throw new Error("App fixture missing");
  const environments = deploys.value.environments;
  const publish = (ended: boolean) =>
    f.store.dispatch({
      kind: "delivery",
      via: "hq-stream",
      scopes: [hqAppDeploysScope("org"), hqAppReleasesScope("org")].map((scope) => ({
        scope,
        generation: f.store.state().streams.get(scope)!.generation,
      })),
      reset: false,
      removals: [],
      rows: [
        {
          family: "hqAppReleases",
          id: "shop",
          revision: { kind: "hq", incarnation: "seed", revision: ended ? 102 : 101 },
          value: {
            id: "shop",
            problems: [],
            next: ended
              ? readyNext
              : {
                  ...readyNext,
                  word: "releasing",
                  inFlight: "v1.2.4",
                  may: [
                    { act: "review_release", not: "release_running", line: "Releasing v1.2.4…" },
                  ],
                },
            releaseOffer: {
              head: "a".repeat(40),
              suggestion: "v1.2.5",
              summary: { total: 0, changeCount: 0, atLeast: false },
              gate: ended ? { allow: true } : { allow: false, reason: "Releasing v1.2.4…" },
              releaser: { allow: true },
              repos: [],
            },
          },
        },
        {
          family: "hqAppDeploys",
          id: "shop",
          revision: { kind: "hq", incarnation: "seed", revision: ended ? 102 : 101 },
          value: {
            ...deploys.value,
            environments: environments.map((environment) => ({
              ...environment,
              release: {
                id: "rollout",
                tag: "v1.2.4",
                state: ended ? "live" : "rolling",
                endedAt: ended ? "2026-10-25T00:00:00Z" : null,
                leftOut: [],
                requestedBy: "user-1",
                failed: [],
                steps: [],
                jobs: [],
              },
            })),
          },
        },
      ],
    });
  publish(false);
  expect(read().inFlight).toBe("v1.2.4");
  expect(read().gate).toEqual({ allowed: false, reason: "Releasing v1.2.4…" });
  publish(true);
  expect(read().inFlight).toBeUndefined();
  // The same receipt reduced again (a resumed request, a replay) brings nothing back.
  f.store.dispatch({ kind: "operation-receipt", receipt });
  f.store.dispatch({
    kind: "operation-receipt",
    receipt: { ...receipt, requestId: "release-request-again" },
  });
  expect(read().inFlight).toBeUndefined();
  f.registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/projectFlowJoin.ts | const inFlight = next?.inFlight ?? undefined; → const inFlight = releaseList[0]?.tag;
it("PJ-HQ-LIVE: A recorded success ends the release even when Production has no matching service", () => {
  const f = fixture();
  const atom = f.store.data.project(projectFlow, key);
  const read = () => f.registry.get(atom)!;
  f.store.dispatch({
    kind: "baseline-commit",
    scope: hqAppDetailScope(key.orgId, key.appId),
    generation: 0,
    via: "hq-stream",
    members: ["shop/releases"],
    rows: [
      {
        family: "hqAppDetail",
        id: "shop/releases",
        revision: { kind: "hq", incarnation: "seed", revision: 1 },
        value: {
          kind: "releases",
          value: [
            {
              tag: "v1.2.4",
              sha: SHA,
              // Production's services are read running none of it yet (no `api` there at all).
              entries: [{ service: "api", sha: SHA }],
              by: "ada",
              at: "2026-10-25T00:00:00Z",
              state: "approved",
              reason: null,
              rollbackOf: null,
              effects: [],
              tags: [],
              standing: { word: "live", at: null, why: null, parts: [] },
            },
          ],
        },
      },
    ],
  });
  const deploys = readsOfState(f.store.state()).fact("hqAppDeploys", "shop");
  if (deploys.kind !== "known" || !Array.isArray(deploys.value.environments))
    throw new Error("App fixture missing");
  const environments = deploys.value.environments;
  f.store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: [hqAppDeploysScope("org"), hqAppReleasesScope("org")].map((scope) => ({
      scope,
      generation: f.store.state().streams.get(scope)!.generation,
    })),
    reset: false,
    removals: [],
    rows: [
      {
        family: "hqAppReleases",
        id: "shop",
        revision: { kind: "hq", incarnation: "seed", revision: 101 },
        value: {
          id: "shop",
          problems: [],
          releaseOffer: {
            head: "a".repeat(40),
            suggestion: "v1.2.5",
            summary: { total: 0, changeCount: 0, atLeast: false },
            gate: { allow: true },
            releaser: { allow: true },
            repos: [],
          },
        },
      },
      {
        family: "hqAppDeploys",
        id: "shop",
        revision: { kind: "hq", incarnation: "seed", revision: 101 },
        value: {
          ...deploys.value,
          environments: environments.map((environment) => ({
            ...environment,
            release: {
              id: "rollout",
              tag: "v1.2.4",
              state: "live",
              endedAt: "2026-10-25T00:01:00Z",
              leftOut: [],
              requestedBy: "user-1",
              failed: [],
              steps: [],
              jobs: [],
            },
          })),
        },
      },
    ],
  });
  expect(read().releases[0]?.word).toBe("Went live");
  expect(read().productionRelease).toBeUndefined();
  expect(read().release.inFlight).toBeUndefined();
  expect(read().productionRelease?.inFlight).toBeUndefined();
  f.registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/projectFlow.ts | permissions: new Map([[appId, permission]]), → permissions: new Map(key.review === undefined ? [] : [[appId, permission]]),
it("PJ173: A flow read without planning a release carries HQ's answer to whether the person may release; breaks: Review release is offered on no page but the release's own review", () => {
  const offered = fixture("v1.2.3", {
    shop: {
      gate: { allow: true },
      releaser: { allow: true },
      head: SHA,
      suggestion: "v1.2.4",
      summary: { total: 0, changeCount: 0, atLeast: false },
      repos: [],
    },
  });
  expect(offered.read()?.release.permission).toEqual({ allowed: true });
  expect(fixture().read()?.release.permission).toBeUndefined();
});

// witness: packages/client-runtime/src/data/families/hqNavigation.ts | row.releaseOffer === undefined → row.releaseOffer === null
it("PJ374: A missing next answer withdraws the act even when navigation retains the offer", () => {
  const { registry, store } = fixture("v0.1.0");
  const atom = store.data.project(projectFlow, key);
  const read = () => registry.get(atom)!;
  const change = changeNoticeLiterals.merged;
  const scope = hqAppReleasesScope(key.orgId);
  const deliverReleases = (raw: unknown, revision: number) => {
    const value = hqAppReleasesFamily.hq!.decode(raw, "releases:shop");
    if (value === null) throw new Error("Unreadable releases fixture");
    store.dispatch({
      kind: "delivery",
      via: "hq-stream",
      scopes: [{ scope, generation: store.state().streams.get(scope)!.generation }],
      reset: false,
      removals: [],
      rows: [
        {
          family: "hqAppReleases",
          id: "shop",
          revision: { kind: "hq", incarnation: "seed", revision },
          value,
        },
      ],
    });
  };
  const offer = {
    gate: { allow: true },
    releaser: { allow: true },
    head: change.repos[0]!.mergedSha,
    suggestion: "v0.1.1",
    summary: { total: 1, changeCount: 1, atLeast: false },
    repos: [],
  };
  deliverReleases(
    { id: "shop", problems: [], releaseOffer: offer, next: { ...readyNext, changes: 1 } },
    2,
  );
  const expected = {
    gate: { allowed: true },
    permission: { allowed: true },
    suggestion: "v0.1.1",
    summary: { changeCount: 1 },
  };
  expect(read().release).toMatchObject(expected);

  const detailScope = hqAppDetailScope(key.orgId, key.appId);
  store.dispatch({
    kind: "baseline-commit",
    scope: detailScope,
    generation: 0,
    via: "hq-stream",
    members: ["shop/changes"],
    rows: [
      {
        family: "hqAppDetail",
        id: "shop/changes",
        revision: { kind: "hq", incarnation: "seed", revision: 1 },
        value: { kind: "changes", value: [change], unread: 0 },
      },
    ],
  });
  expect(read().merged).toHaveLength(1);
  expect(read().release).toMatchObject(expected);

  deliverReleases({ id: "shop", problems: [] }, 3);
  expect(readsOfState(store.state()).fact("hqAppReleases", "shop")).toMatchObject({
    value: { problems: [] },
  });
  expect(read().merged).toHaveLength(1);
  expect(read().release).toMatchObject({ ...expected, gate: { allowed: false } });

  deliverReleases({ id: "shop", problems: [], releaseOffer: null }, 4);
  expect(read().release.gate.allowed).toBe(false);
  registry.dispose();
});

// witness: packages/client-runtime/src/data/projections/projectFlow.ts | rollbackBlocked: new Map(rollbackBlocked === undefined ? [] : [[appId, rollbackBlocked]]), → rollbackBlocked: new Map(),
it("PJ-ROLLBACKLESS: No earlier release is offered to roll back to, and the roll back says why, while Production is being removed or there is none; breaks: Roll back is offered beside Production being removed", () => {
  const release = (tag: string, at: string) => ({
    tag,
    sha: SHA,
    entries: [{ service: "web", sha: tag === "v1.2.3" ? OTHER_SHA : SHA }],
    by: "ada",
    at,
    state: "approved" as const,
    reason: null,
    rollbackOf: null,
    effects: [],
    tags: [],
    standing: { word: tag === "v1.2.3" ? "live" : "was_live", at: null, why: null, parts: [] },
    may: tag === "v1.2.3" ? [] : [{ act: "rollback" }],
  });
  const said = (standing: "standing" | "removing" | "absent") => {
    const f = fixture("v1.2.3", undefined, standing);
    f.store.dispatch({
      kind: "baseline-commit",
      scope: hqAppDetailScope(key.orgId, key.appId),
      generation: 0,
      via: "hq-stream",
      members: ["shop/releases"],
      rows: [
        {
          family: "hqAppDetail",
          id: "shop/releases",
          revision: { kind: "hq", incarnation: "seed", revision: 1 },
          value: {
            kind: "releases",
            value: [
              release("v1.2.3", "2026-10-25T00:00:00Z"),
              release("v1.2.2", "2026-10-24T00:00:00Z"),
            ],
          },
        },
      ],
    });
    const flow = f.read()!;
    f.registry.dispose();
    return {
      offered: flow.releases.filter(({ rollBack }) => rollBack).map(({ tag }) => tag),
      permission: flow.release.rollback.permission,
    };
  };
  expect(said("standing").offered).toEqual(["v1.2.2"]);
  expect(said("removing")).toEqual({
    offered: [],
    permission: { allowed: false, reason: "Production is being removed." },
  });
  expect(said("absent")).toEqual({
    offered: [],
    permission: { allowed: false, reason: "The app has no Production to roll back." },
  });
});

// witness: packages/client-runtime/src/data/projections/place/placeLine.ts | productionBeingMade: release.next?.word === "first_making", → productionBeingMade: false,
it("PJ-ONE-WAIT: A first release that waits for its maker moves nowhere and one that runs moves everywhere, whichever of HQ's answers came first; breaks: the head says production is being made while the project's page waits for a person", () => {
  const surfaces = (word: string, waits: boolean) => {
    const operation = {
      id: "op",
      kind: "put_live",
      phase: "project_created",
      at: "2026-12-09T23:34:36.923Z",
      acceptedAt: "2026-12-09T23:34:36.400Z",
      madeBy: "ana",
      ...(waits ? { continueBy: "ana" } : {}),
    };
    const places = [{ name: "production", tier: "production" as const, operation }];
    const next = { ...readyNext, word, moving: word === "first_making", may: [] };
    const offer = {
      gate: { allow: true as const },
      releaser: { allow: true as const },
      head: SHA,
      suggestion: "v0.1.0",
      summary: { total: 1, changeCount: 1, atLeast: false },
      repos: [],
    };
    const { store } = fixture("v1.2.3", { shop: offer }, "standing", { places, next });
    const read = readsOfState(store.state());
    const application = {
      organization: { organizationId: "org" } as never,
      appId: "shop",
      hqAddress: key.hqAddress,
      viewer: key.viewer,
    };
    const gate = mergedGateOf(
      releaseOfProject.derive(read, { orgId: "org", appId: "shop" }),
      undefined,
    );
    const view = mergedGateView(gate, 0, "24-hour");
    return [
      mateBarRelease(gate, view, {})?.look,
      placeLineOf(read, application).production?.state,
      sitesOfApplication(read, application).tag?.word,
    ];
  };
  expect(surfaces("first_stopped", false)).toEqual(surfaces("first_stopped", true));
  expect(surfaces("first_making", true)).toEqual(surfaces("first_making", false));
  expect(surfaces("first_stopped", true)).toEqual(["rest", "unverified", undefined]);
  expect(surfaces("first_making", false)).toEqual(["releasing", "creating", "Being created"]);
});

// witness: packages/client-runtime/src/data/projections/placeOperations.ts | !FIRST_UNDER_WAY.has(next?.word ?? "") → true
it("PJ-MAKING-KEY: A first production HQ makes, or whose making stopped, is said by that making while its deploy key is yet to come, and one that stands without its key says the key; breaks: Production reads No deploy key for the minute its own creation makes that key, and its maker's Continue is gone", () => {
  const offer = {
    gate: { allow: true as const },
    releaser: { allow: true as const },
    head: SHA,
    suggestion: "v0.1.0",
    summary: { total: 1, changeCount: 1, atLeast: false },
    repos: [],
  };
  const said = (word: string) => {
    const next = { ...readyNext, word, moving: word === "first_making", may: [] };
    const { store } = fixture("v1.2.3", { shop: offer }, "standing", {
      places: [],
      next,
      keyless: true,
    });
    const read = readsOfState(store.state());
    const application = {
      organization: { organizationId: "org" } as never,
      appId: "shop",
      hqAddress: key.hqAddress,
      viewer: key.viewer,
    };
    return [
      releaseOfProject.derive(read, { orgId: "org", appId: "shop" }).next?.word,
      placeLineOf(read, application).production?.state,
    ];
  };
  expect(said("first_making")).toEqual(["first_making", "creating"]);
  expect(said("first_stopped")[0]).toBe("first_stopped");
  expect(said("first_failed")[0]).toBe("first_failed");
  expect(said("ready")).toEqual(["held", "missing-key"]);
});

// witness: packages/client-runtime/src/data/projections/projectFlow.ts | [...detail.releases, ...older] → detail.releases
it("PJ-OLDERRELEASES: A Production's flow lists the releases read beyond the detail's ten as rows of their own after them, and only for who asked; breaks: Show older reads a page and the list stays at ten", () => {
  const f = fixture();
  const release = (n: number) => ({
    tag: `v1.0.${String(n)}`,
    sha: SHA,
    entries: [{ service: "web", sha: SHA }],
    by: "ada",
    at: "2026-10-25T00:00:00Z",
    state: "approved" as const,
    reason: null,
    rollbackOf: null,
    effects: [],
    tags: [],
    standing: {
      word: n === 20 ? ("live" as const) : ("was_live" as const),
      at: null,
      why: null,
      parts: [],
    },
  });
  f.store.dispatch({
    kind: "baseline-commit",
    scope: hqAppDetailScope(key.orgId, key.appId),
    generation: 0,
    via: "hq-stream",
    members: ["shop/releases"],
    rows: [
      {
        family: "hqAppDetail",
        id: "shop/releases",
        revision: { kind: "hq", incarnation: "seed", revision: 1 },
        value: { kind: "releases", value: Array.from({ length: 10 }, (_, at) => release(20 - at)) },
      },
    ],
  });
  const owner = liveWorkOwner({ appId: "shop", of: "releases", before: "v1.0.11" });
  const id = liveWorkId("org", owner);
  f.store.dispatch({
    kind: "baseline-commit",
    scope: detailScopeOf("org", { family: "hqLiveWork", ownerId: owner }),
    generation: 0,
    via: "hq-stream",
    members: [id],
    rows: [
      {
        family: "hqLiveWork",
        id,
        revision: { kind: "hq", incarnation: "seed", revision: 1 },
        value: { of: "releases", releases: [release(10), release(9)], more: false },
      },
    ],
  });
  const rows = (older?: { readonly after: ReadonlyArray<string> }) =>
    f.registry
      .get(f.store.data.project(projectFlow, { ...key, older }))!
      .releases.map(({ tag }) => tag);
  expect({ plain: rows().length, asked: rows({ after: ["v1.0.11"] }).slice(9) }).toEqual({
    plain: 10,
    asked: ["v1.0.11", "v1.0.10", "v1.0.9"],
  });
  f.registry.dispose();
});
