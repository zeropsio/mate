import type { ReleaseRollout } from "@t3tools/shared/hqRelease";
import * as Effect from "effect/Effect";
import { it } from "@effect/vitest";
import { expect } from "vite-plus/test";

import {
  hqAppChangesFamily,
  hqAppChangesScope,
  hqAppDeploysFamily,
  hqAppReleasesFamily,
  hqAppReleasesScope,
  hqAppDeploysScope,
  hqAppsScope,
  hqStructureFamily,
  hqStructuresScope,
  hqOrganizationScope,
  hqStatusScope,
  mateInventoryFamily,
  matePartsFamily,
  placementFamily,
  placementsScope,
} from "../families/hqNavigation.ts";
import { detailScopeOf } from "../demand.ts";
import { projectsScope, ROUTE_PROJECT } from "../families/project.ts";
import { scopeOf } from "../families/spec.ts";
import { emptyAccount, linkKeys, type AccountState, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { liveProjects, pastGrace, projectValue, zeropsVersion } from "../__fixtures__/account.ts";
import { accountOf } from "../__fixtures__/operations.ts";
import { admitPlatformOperation } from "../operations/executors/platformAdmission.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { projectRelease, releaseWaits } from "./project/index.ts";
import { productionOfProject } from "./project/projectProduction.ts";
import { sameValue } from "./equal.ts";
import { hqAppChanges, hqAppMateWork, hqNavigation, hqNavigationAnswered } from "./hqNavigation.ts";
import { pressOn } from "./projectPress.ts";
import { hqMateIdentities } from "./hqMateIdentity.ts";
import { boardOffers } from "./boardOffers.ts";
import { appLinks } from "./hqArtifacts.ts";
import { projectOperator } from "./permissionFacts.ts";
import { platformCapabilities, platformMembership } from "./platformCapabilities.ts";
import { platformInventory } from "./platformInventory.ts";
import { offersOfProject } from "./project/projectOffers.ts";
import { projectSummary } from "./projectFlow.ts";
import { listedProject, organizationProjects, projectStanding } from "./projects.ts";
import { menuTree } from "./menuTree.ts";
import { membersScope } from "../families/organizationMembers.ts";

const ORG = "org";
const NAV: ReadonlyArray<ScopeKey> = [
  hqOrganizationScope(ORG),
  hqStatusScope(ORG),
  hqAppsScope(ORG),
  hqStructuresScope(ORG),
  hqAppChangesScope(ORG),
  hqAppReleasesScope(ORG),
  hqAppDeploysScope(ORG),
  placementsScope(ORG),
  scopeOf(mateInventoryFamily, ORG),
];
const revision = { kind: "hq", incarnation: "i", revision: 1 } as const;

const CHANGE = {
  repos: [{ repo: "app", hasHead: true }],
  number: 7,
  mateProjectId: "ada",
  title: "Quicker checkout",
  state: "open",
  updatedAt: "2026-10-06T00:00:00.000Z",
  mergeability: "clean",
  standing: { draft: null, change: null },
  may: [],
  asks: false,
  open: null,
} as const;
const person = {
  mine: true,
  ownerUserId: null,
};
const mate = {
  face: "",
  madeBy: null,
  standupRequestedBy: null,
};
const rows: ReadonlyArray<Row> = [
  {
    family: "hqOrganization",
    id: ORG,
    revision,
    value: { build: "b1", viewer: { firstSignedInAt: null, founder: false } },
  },
  {
    family: "hqStatus",
    id: ORG,
    revision,
    value: { parts: { db: "up", git: "open", keys: "ok" } },
  },
  {
    family: "hqApp",
    id: "shop",
    revision,
    value: { id: "shop", name: "Shop" },
  },
  {
    family: "hqAppDeploys",
    id: "shop",
    revision,
    value: { id: "shop", environments: [] },
  },
  {
    family: "hqAppChanges",
    id: "shop",
    revision,
    value: { id: "shop", changes: [CHANGE] },
  },
  {
    family: "hqAppReleases",
    id: "shop",
    revision,
    value: { id: "shop", releaseOffer: null, problems: [] },
  },
  {
    family: "hqStructure",
    id: "shop",
    revision,
    value: {
      id: "shop",
      contents: { empty: false, deletingProjectIds: [] },
      projectIds: ["ada", "stage"],
      births: [],
    },
  },
  {
    family: "placement",
    id: "ada",
    revision,
    value: {
      projectId: "ada",
      appId: "shop",
      name: "Ada",
      kind: "mate",
      mate,
      person,
    },
  },
  {
    family: "placement",
    id: "stage",
    revision,
    value: {
      projectId: "stage",
      appId: "shop",
      name: "Stage",
      kind: "stage",
      mate: null,
      person,
    },
  },
  {
    family: "placement",
    id: "lone",
    revision,
    value: {
      projectId: "lone",
      appId: null,
      name: "Lone",
      kind: "mate",
      mate,
      person,
    },
  },
];

const stream = (
  key: ScopeKey | ReturnType<typeof linkKeys.hq>,
  event: StreamEvent,
  now = 0,
): AccountInput => ({
  kind: "stream",
  key,
  now,
  event,
});
const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((next, input) => reduceAccount(next, input).state, state);
const generations = NAV.map((scope) => ({ scope, generation: 1 }));

const demanded = apply(emptyAccount, [
  stream(linkKeys.hq(ORG), { kind: "demand", demanded: true }),
  ...NAV.flatMap((scope) => [
    stream(scope, { kind: "demand", demanded: true }),
    stream(scope, { kind: "attempt" }),
    stream(scope, { kind: "handshake" }),
  ]),
]);

/** Navigation read whole, these records its first delivery. */
const readOf = (delivered: ReadonlyArray<Row>) =>
  apply(demanded, [
    stream(linkKeys.hq(ORG), { kind: "handshake" }),
    stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
    {
      kind: "delivery",
      via: "hq-stream",
      scopes: generations,
      reset: true,
      rows: delivered,
      removals: [],
    },
    { kind: "hq-ready", scopes: generations },
    ...NAV.map((scope) => stream(scope, { kind: "baseline-committed" })),
    // The organization's member list names HQ's user ids (`GET /client/{id}/user/list`).
    stream(membersScope(ORG), { kind: "demand", demanded: true }),
    stream(membersScope(ORG), { kind: "attempt" }),
    stream(membersScope(ORG), { kind: "handshake" }),
    { kind: "baseline-begin", scope: membersScope(ORG), generation: 1 },
    {
      kind: "baseline-commit",
      scope: membersScope(ORG),
      generation: 1,
      via: "zerops-read",
      members: [ORG],
      rows: [
        {
          family: "organizationMembers",
          id: ORG,
          value: [{ id: "cu1", userId: "u1", user: { id: "u1", fullName: "Jan" } }],
          revision: { kind: "zerops", version: null },
        },
      ],
    },
  ]);
const read = readOf(rows);

const navigation = (state: AccountState) => hqNavigation.derive(readsOfState(state), ORG);

// witness: packages/client-runtime/src/data/projections/project/projectRelease.ts |       : { ...UNREAD, failed, ...failedUnknown, rolledOut, putLiveBy, hidden }; →       : { ...UNREAD, rolledOut, putLiveBy, hidden };
it("PJ276: A failed release reads failed to everyone who sees the project, whoever pressed it and whether or not a next release is offered; breaks: the pill hides a failed release from a colleague, or once HQ offers nothing to release", () => {
  const release = {
    id: "rollout",
    tag: "v1.0.0",
    state: "failed",
    standing: { word: "failed", at: null, why: null, parts: [] },
    endedAt: "2026-12-03T08:00:00Z",
    leftOut: [],
    requestedBy: "colleague",
    failed: [],
    steps: [],
    jobs: [],
  } satisfies ReleaseRollout;
  const app = hqAppDeploysFamily.hq!.decode(
    {
      id: "shop",
      name: "Shop",
      asks: {},
      environments: [
        {
          id: "prod",
          tier: "production",
          name: "Production",
          target: { kind: "zerops", projectId: "prod" },
          sources: ["release"],
          order: 1,
          keyHeld: true,
          keyInvalid: false,
          services: [],
          inFlight: false,
          creationsFailed: [],
          release,
          birth: null,
        },
      ],
    },
    "deploys:shop",
  )!;
  const state = apply(read, [
    ...membershipInputs("BASIC_USER"),
    {
      kind: "delivery",
      via: "hq-stream",
      scopes: generations,
      reset: false,
      rows: [
        { family: "hqAppDeploys", id: "shop", value: app, revision: { ...revision, revision: 2 } },
      ],
      removals: [],
    },
  ]);
  expect(projectRelease.derive(readsOfState(state), { orgId: ORG, appId: "shop" }).failed).toBe(
    "v1.0.0",
  );
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | return [[id, { work, linked }]]; → return [[id, { work: value.person?.mine === true ? work : { ...work, lines: work.lines.filter((line) => line.change !== undefined) }, linked }]];
it("PJ188: HQ's work report keeps all its lines and their times when the separate person facts are absent; breaks: the Mate's owner loses the entry for their unattached work", () => {
  const at = "2026-10-06T00:00:00.000Z";
  const workspace = {
    repo: "app",
    head: "abc",
    host: "apppool-1",
    branch: "new-work",
    kind: "lease" as const,
    unsaved: 3,
    unpushed: 0,
    address: "https://workspace.example.test",
    at: "2026-10-05T23:59:00.000Z",
  };
  const attached = {
    ...workspace,
    branch: "draft",
    change: 7,
    address: "https://draft.example.test",
    at,
  };
  const work = { at, lines: [workspace, attached] };
  const selected = {
    key: "c:7",
    state: "checked",
    standing: null,
    title: "Update the shop",
    liveTag: null,
    busy: [],
    failed: [],
  };
  for (const fields of [{}, { work: selected }, { work: null }]) {
    // The project's record and its Mate's, each read by its family as HQ's adapter does.
    const record = {
      projectId: "ada",
      appId: "shop",
      name: "Ada",
      kind: "mate",
      mate: { ...mate, ...fields },
    };
    const value = placementFamily.hq!.decode(record, "project:ada");
    const inventory = mateInventoryFamily.hq!.decode({ inventoryWork: work }, "mate:ada");
    expect(value).not.toBeNull();
    const state = apply(read, [
      {
        kind: "delivery",
        via: "hq-stream",
        scopes: generations,
        reset: false,
        removals: [],
        rows: [
          {
            family: "placement",
            id: "ada",
            revision: { ...revision, revision: 2 },
            value: value!,
          },
          {
            family: "mateInventory",
            id: "ada",
            revision: { ...revision, revision: 2 },
            value: inventory!,
          },
        ],
      },
    ]);
    expect(
      hqAppMateWork.derive(readsOfState(state), { orgId: ORG, appId: "shop" }).ada?.work,
    ).toEqual(work);
  }
});

// witness: packages/client-runtime/src/data/projections/projectPress.ts | { may: mayWithin(row.value.may, organizationMay(read, key.orgId)) }, → row.value,
it("PJ-NAV-ORG-CARRIES: What the organization refuses a reader everywhere reaches each project and Mate in it; breaks: a reader without the right sees Rename and Hand over grey for an answer that never comes", () => {
  const state = apply(read, [
    {
      kind: "delivery",
      via: "hq-stream",
      scopes: generations,
      reset: false,
      rows: [
        {
          family: "hqOrganization",
          id: ORG,
          revision: { ...revision, revision: 2 },
          value: {
            build: "b1",
            viewer: { firstSignedInAt: null, founder: false },
            may: [
              { act: "structure", not: "not_structure_writer" },
              { act: "hand_over", not: "not_owner_or_admin" },
            ],
          },
        },
        {
          family: "hqStructure",
          id: "shop",
          revision: { ...revision, revision: 2 },
          value: {
            id: "shop",
            contents: { empty: false, deletingProjectIds: [] },
            projectIds: ["ada", "stage"],
            births: [],
            may: [],
          },
        },
        {
          family: "placement",
          id: "ada",
          revision: { ...revision, revision: 2 },
          value: {
            projectId: "ada",
            appId: "shop",
            name: "Ada",
            kind: "mate",
            mate: { ...mate, may: [] },
            person,
          },
        },
      ],
      removals: [],
    },
  ]);
  const app = navigation(state).structure?.apps[0];
  expect(app?.may).toContainEqual({ act: "app_rename", not: "not_structure_writer" });
  expect(app?.projects.find(({ projectId }) => projectId === "ada")?.mate?.may).toContainEqual({
    act: "mate_handover",
    not: "not_owner_or_admin",
  });
  const reads = readsOfState(state);
  expect(pressOn.derive(reads, { orgId: ORG, appId: "shop", act: "app_rename" }).kind).toBe(
    "absent",
  );
  expect(pressOn.derive(reads, { orgId: ORG, projectId: "ada", act: "mate_handover" }).kind).toBe(
    "absent",
  );
});

// witness: packages/client-runtime/src/data/families/hqNavigation.ts | const Parts = navigationRecord({ ...partsBesideWork, waits: Waits }); → const Parts = navigationRecord({ ...HqMateParts.fields, waits: Waits });
it("PJ200: A Mate's `mate:` record whose work inventory alone moved leaves its other parts as they were, and only its inventory moves; breaks: every surface that reads who signs a Mate in or what runs for it draws again on each save its crew makes", () => {
  const line = {
    repo: "app",
    head: "abc",
    host: "apppool-1",
    branch: "crew/builder",
    kind: "crew-copy" as const,
    unsaved: 1,
    unpushed: 0,
    at: "2026-10-06T00:00:00.000Z",
  };
  const record = (unsaved: number) => ({
    everSignedIn: { "claude-code": "ada-owner" },
    runs: { at: "2026-10-06T00:00:00.000Z", runs: [] },
    inventoryWork: { at: "2026-10-06T00:00:00.000Z", lines: [{ ...line, unsaved }] },
  });
  const read = (unsaved: number) => ({
    parts: matePartsFamily.hq!.decode(record(unsaved), "mate:ada"),
    inventory: mateInventoryFamily.hq!.decode(record(unsaved), "mate:ada"),
  });
  const before = read(1);
  const after = read(4);
  expect({
    parts: sameValue(before.parts, after.parts),
    inventory: sameValue(before.inventory, after.inventory),
  }).toEqual({ parts: true, inventory: false });
});

/** The shop limiting who merges to `people`, read by a Basic user whose Zerops user id is `user`. */
const shop = (people: ReadonlyArray<string> | undefined) => {
  const structure = hqStructureFamily.hq!.decode(
    {
      id: "shop",
      contents: { empty: false, deletingProjectIds: [] },
      projectIds: ["ada", "stage"],
      births: [],
      ...(people === undefined
        ? {}
        : { mergers: { people, setBy: "owner", setAt: "2026-11-12T09:00:00.000Z" } }),
    },
    "structure:shop",
  )!;
  return navigation(
    apply(read, [
      ...liveProjects(ORG, [{ id: "ada" }, { id: "stage" }, { id: "lone" }]),
      ...membershipInputs("BASIC_USER"),
      {
        kind: "delivery",
        via: "hq-stream",
        scopes: generations,
        reset: false,
        rows: [
          {
            family: "hqStructure",
            id: "shop",
            value: structure,
            revision: { ...revision, revision: 2 },
          },
        ],
        removals: [],
      },
    ]),
  ).structure?.apps[0];
};

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | ...(structure.mergers == null ? {} : { mergers: structure.mergers }), →
it("PJ10: The people a project names reach its surfaces as HQ's navigation holds them", () => {
  expect(shop(["ada-k", "sam-r"])?.mergers?.people).toEqual(["ada-k", "sam-r"]);
  expect(shop(undefined)?.mergers).toBeUndefined();
});

// witness: packages/client-runtime/src/data/reducer.ts | access: "denied", removed: true }, → access: "allowed", removed: true },
it("PJ38: A project HQ removed, deleted or withheld leaves the navigation", () => {
  const removed = apply(read, [
    {
      kind: "delivery",
      via: "hq-stream",
      scopes: generations,
      reset: false,
      rows: [],
      removals: [
        { family: "placement", id: "lone" },
        { family: "placement", id: "stage" },
      ],
    },
  ]);
  const { structure } = navigation(removed);
  expect(structure?.apps[0]?.projects.map(({ name }) => name)).toEqual(["Ada"]);
  expect(structure?.ungrouped).toEqual([]);
});

// witness: packages/shared/src/zeropsPermissions.ts | if (!administers(roleOn(facts, member, projectId))) return refuse("not_project_admin"); → if (!reads(roleOn(facts, member, projectId))) return refuse("not_project_admin");
it("PJ39: A read-only person is offered no Mate record on a placeable project", () => {
  const placeable = (role: string) =>
    navigation(
      apply(read, [
        ...liveProjects(ORG, [{ id: "ada" }, { id: "stage" }, { id: "lone" }, { id: "free" }]),
        ...membershipInputs(role),
      ]),
    ).structure?.placeable;
  expect(placeable("ADMIN")?.free?.create_mate_record?.allow).toBe(true);
  expect(placeable("READ_ONLY")?.free?.create_mate_record?.allow).toBe(false);
});

const key = { orgId: ORG, projectId: "ada" };
const appKey = { orgId: ORG, appId: "shop" };
const ownScope = detailScopeOf(ORG, { family: "project", listing: "project", ownerId: "ada" });
const grant = (roleCode: string, clientId = ORG) =>
  projectValue({ id: "ada", clientId, userRoles: [{ clientUserId: "member", roleCode }] });
const ownProject = (clientId = ORG): AccountInput[] => [
  stream(ownScope, { kind: "demand", demanded: true }),
  stream(ownScope, { kind: "attempt" }),
  stream(ownScope, { kind: "handshake" }),
  { kind: "baseline-begin", scope: ownScope, generation: 1 },
  {
    kind: "baseline-commit",
    scope: ownScope,
    generation: 1,
    via: "zerops-read",
    members: ["ada"],
    rows: [
      {
        family: "project",
        id: "ada",
        value: grant("BASIC_USER", clientId),
        revision: { kind: "zerops", version: null },
      },
    ],
  },
  stream(ownScope, { kind: "baseline-committed" }),
];
const stage = { id: "stage", viewerRoleCode: "READ_ONLY" };
const guest = apply(read, membershipInputs("NO_ACCESS"));

// witness: packages/client-runtime/src/data/projections/permissionFacts.ts | decided(projectPermissionFacts(read, orgId), [projectId], (facts) => → decided(livePermissionFacts(read, orgId), [projectId], (facts) =>
it("PJ-PLACED-OPERATOR: A newly placed Mate's own grant lets its operator work before search lists it, whichever read answers first", () => {
  const roster = liveProjects(ORG, [stage]);
  const own = ownProject();
  for (const inputs of [
    [...roster, ...own],
    own,
    [...own, ...roster],
    [...own, ...liveProjects(ORG, [stage, { id: "ada" }])],
  ]) {
    const state = apply(guest, inputs);
    const reads = readsOfState(state);
    const viewer = platformMembership.derive(reads, ORG).viewer;
    expect(organizationProjects.derive(reads, ORG).projects.map(({ id }) => id)).toContain("ada");
    expect(projectStanding.derive(reads, key).kind).toBe("listed");
    expect(platformCapabilities.derive(reads, { ...key, viewer }).operate).toBe(true);
    expect({
      operator: projectOperator.derive(reads, key),
      observe: navigation(state).structure?.apps[0]?.projects[0]?.can?.observe_mate,
    }).toEqual({ operator: true, observe: { allow: true } });
  }
});

// witness: packages/client-runtime/src/data/projections/projects.ts | read.members(own).ids.includes(id) → fact.scope === own
it.effect(
  "PJ-PLACED-UPDATE: A new Mate's operator can request its own IPv4 once a grant makes them Admin, even before search lists it",
  () =>
    Effect.gen(function* () {
      const store = accountOf([
        ...membershipInputs("NO_ACCESS"),
        ...liveProjects(ORG, []),
        ...ownProject(),
      ]);
      const viewer = platformMembership.derive(readsOfState(store.state()), ORG).viewer;
      const admission = admitPlatformOperation({
        store,
        viewer,
        intent: { ...key, kind: "request-ipv4" },
        active: () => true,
        readDetail: async () => false,
      });
      expect((yield* Effect.result(admission))._tag).toBe("Failure");
      store.dispatch({
        kind: "rows",
        scope: projectsScope(ORG),
        generation: 1,
        via: "zerops-realtime",
        method: "push",
        rows: [{ family: "project", id: "ada", value: grant("ADMIN"), revision: zeropsVersion(2) }],
      });
      expect(projectOperator.derive(readsOfState(store.state()), key)).toBe(true);
      expect((yield* Effect.result(admission))._tag).toBe("Success");
      store.close();
    }),
);

// witness: packages/client-runtime/src/data/projections/platformCapabilities.ts | for (const { id: projectId } of roster.projects) → for (const { id: projectId } of roster.projects.filter((row) => row.listingNamesGrants))
it("PJ-PLACED-REACH: A Guest who works only in the newly placed Mate sees why Add a Mate is disabled", () => {
  const reads = readsOfState(apply(guest, [...liveProjects(ORG, [stage]), ...ownProject()]));
  const viewer = platformMembership.derive(reads, ORG).viewer;
  expect(platformCapabilities.derive(reads, { orgId: ORG, viewer }).reach).toBe("work");
});

// witness: packages/client-runtime/src/data/projections/permissionFacts.ts | return row.kind === "denied" || → return
it("PJ-PLACED-APP: A Guest who works in a new Mate can put tasks, publish links and comment before search lists it", () => {
  const reads = readsOfState(
    apply(guest, [
      ...liveProjects(ORG, [stage]),
      { kind: "access", family: "project", id: "stage", access: "denied" },
      ...ownProject(),
    ]),
  );
  expect(boardOffers.derive(reads, appKey)?.put).toBe(true);
  expect(appLinks.derive(reads, appKey).writes).toBe(true);
  expect(offersOfProject.derive(reads, appKey).app?.comment_change?.allow).toBe(true);
  expect(projectSummary.derive(reads, appKey).changesRefused).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/permissionFacts.ts | row.kind === "denied" || row.kind === "deleted" → row.kind !== "verifying"
it("PJ-PLACED-UNREAD: A missing search result leaves the Mate's permission unknown until Zerops answers for it", () => {
  const waiting = apply(guest, liveProjects(ORG, [stage]));
  expect(projectOperator.derive(readsOfState(waiting), key)).toBeUndefined();
  expect(navigation(waiting).structure?.apps[0]?.projects[0]?.can).toBeUndefined();
  for (const answer of [
    { kind: "access", scope: ownScope, family: "project", id: "ada", access: "denied" },
    { kind: "proven-deletion", scope: ownScope, family: "project", id: "ada", evidence: "GET 404" },
  ] as const) {
    expect(projectOperator.derive(readsOfState(apply(waiting, [answer])), key)).toBe(false);
  }
});

// witness: packages/client-runtime/src/data/projections/projects.ts | if (project.clientId !== orgId) → if (project.clientId === undefined)
it("PJ-PLACED-ELSEWHERE: A project read in another organization supplies neither a project here nor an operator grant", () => {
  const reads = readsOfState(apply(guest, [...liveProjects(ORG, [stage]), ...ownProject("other")]));
  const viewer = platformMembership.derive(reads, ORG).viewer;
  expect(listedProject.derive(reads, key)).toBeNull();
  expect(platformCapabilities.derive(reads, { ...key, viewer }).operate).toBe(false);
  expect(projectOperator.derive(reads, key)).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/projects.ts | roster.set(id, "verifying") → roster.set(id, "listed")
it("PJ-PLACED-VERIFYING: A Mate stays listed while Zerops checks its departure and its offers wait until it returns", () => {
  const scope = projectsScope(ORG);
  const initial = apply(guest, liveProjects(ORG, [{ id: "ada", viewerRoleCode: "BASIC_USER" }]));
  const removed = apply(initial, [
    { kind: "membership", scope, generation: 1, delta: { add: [], remove: ["ada"] } },
  ]);
  const reads = readsOfState(removed);
  const viewer = platformMembership.derive(reads, ORG).viewer;
  expect(listedProject.derive(reads, key)?.id).toBe("ada");
  expect(platformInventory.derive(reads, { orgId: ORG, viewer }).projects).toMatchObject([
    { id: "ada" },
  ]);
  expect(platformCapabilities.derive(reads, { ...key, viewer })).toMatchObject({
    projectAccessKnown: false,
    operate: false,
  });
  expect(projectOperator.derive(reads, key)).toBeUndefined();
  const back = apply(removed, [
    { kind: "membership", scope, generation: 1, delta: { add: ["ada"], remove: [] } },
  ]);
  expect(projectOperator.derive(readsOfState(back), key)).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | const ownFacts = projectPermissionFacts(read, orgId); → const ownFacts = facts;
it("PJ-MATE-OWN-PROJECT: What a person may do with a Mate's record is known once its own project is read, before Zerops has listed every project of the organization, and stays unknown for a Mate whose project is not read; breaks: a Mate's Delete and Change face wait for the whole organization's project search", () => {
  const scope = detailScopeOf(ORG, { family: "project", listing: ROUTE_PROJECT, ownerId: "ada" });
  const { structure } = navigation(
    apply(read, [
      ...membershipInputs("ADMIN"),
      { kind: "stream", key: scope, now: 0, event: { kind: "demand", demanded: true } },
      { kind: "baseline-begin", scope, generation: 0 },
      {
        kind: "baseline-commit",
        scope,
        generation: 0,
        via: "zerops-read",
        members: ["ada"],
        rows: [
          {
            family: "project",
            id: "ada",
            value: projectValue({ id: "ada" }),
            revision: { kind: "zerops", version: null },
          },
        ],
      },
    ]),
  );
  const ada = structure?.apps[0]?.projects.find(({ projectId }) => projectId === "ada");
  expect(ada?.can?.edit_mate_record?.allow).toBe(true);
  expect(ada?.can?.set_up).toBeUndefined();
  expect(structure?.ungrouped.map(({ can }) => can)).toEqual([undefined]);
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | navigation.read === "read" || → navigation.read !== "unread" ||
it("PJ77: HQ's navigation has answered once it is read, refused, capped in its retries or told to update, never while its first read is still under way", () => {
  const reading = {
    read: "reading",
    refusal: null,
    capped: false,
    unreachable: false,
    updateRequired: false,
  } as const;
  expect(hqNavigationAnswered(reading)).toBe(false);
  expect(hqNavigationAnswered({ ...reading, read: "unread" })).toBe(false);
  expect(hqNavigationAnswered({ ...reading, read: "read" })).toBe(true);
  expect(hqNavigationAnswered({ ...reading, refusal: "HQ refused" })).toBe(true);
  expect(hqNavigationAnswered({ ...reading, capped: true })).toBe(true);
  expect(hqNavigationAnswered({ ...reading, unreachable: true })).toBe(true);
  expect(hqNavigationAnswered({ ...reading, updateRequired: true })).toBe(true);
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | roster.value.status === "DELETING" → roster.value.status === "ACTIVE"
it("PJ110: A held project HQ names no name for is named from the person's own Zerops list, and one that list shows deleting counts as deleting in its application", () => {
  const unnamed = (projectId: string, appId: string | null, kind: string) => ({
    family: "placement" as const,
    id: projectId,
    revision: { ...revision, revision: 2 },
    value: {
      projectId,
      appId,
      kind,
      mate: kind === "mate" ? mate : null,
      person,
    },
  });
  const { structure } = navigation(
    apply(read, [
      {
        kind: "delivery",
        via: "hq-stream",
        scopes: generations,
        reset: false,
        rows: [
          {
            family: "hqStructure",
            id: "shop",
            revision: { ...revision, revision: 2 },
            value: {
              id: "shop",
              contents: { empty: false, deletingProjectIds: ["stage", "gone"] },
              projectIds: ["ada", "stage", "prod"],
              births: [],
            },
          },
          unnamed("stage", "shop", "stage"),
          unnamed("prod", "shop", "production"),
          unnamed("lone", null, "mate"),
        ],
        removals: [],
      },
      ...liveProjects(ORG, [
        { id: "ada", name: "ada-in-zerops", status: "DELETING" },
        { id: "stage", name: "shop-stage", status: "DELETING" },
        { id: "lone", name: "lone-in-zerops" },
      ]),
    ]),
  );
  const shop = structure?.apps[0];
  expect(shop?.projects.map(({ projectId, name }) => [projectId, name])).toEqual([
    ["ada", "Ada"],
    ["stage", "shop-stage"],
    ["prod", undefined],
  ]);
  expect(structure?.ungrouped.map(({ name }) => name)).toEqual(["lone-in-zerops"]);
  expect(shop?.contents).toEqual({ empty: false, deletingProjectIds: ["stage", "gone", "ada"] });
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | !projects.some((row) => row.placement.mate != null && !offersSetUp(row.placement)); → projects.some((row) => row.placement.mate != null && !offersSetUp(row.placement));
it("PJ138: While HQ offers Set up Mate on a project and no other Mate stands in its application, the application names Set up as standing in for Add a Mate with its add_mate permission unchanged, and with another Mate there it does not; breaks: Add makes a second project beside the one to set up, a working project loses its Add, or another birth of the application loses its Delete", () => {
  const application = (projects: ReadonlyArray<readonly [string, string, boolean]>) => {
    const structure = hqStructureFamily.hq!.decode(
      {
        id: "shop",
        contents: { empty: false, deletingProjectIds: [] },
        projectIds: projects.map(([id]) => id),
        births: [],
      },
      "structure:shop",
    )!;
    const next = { ...revision, revision: 2 };
    return navigation(
      apply(read, [
        ...liveProjects(
          ORG,
          projects.map(([id]) => ({ id })),
        ),
        ...membershipInputs("ADMIN"),
        {
          kind: "delivery",
          via: "hq-stream",
          scopes: generations,
          reset: false,
          rows: [
            { family: "hqStructure", id: "shop", value: structure, revision: next },
            ...projects.map(([id, kind, offered]) => ({
              family: "placement" as const,
              id,
              revision: next,
              value: {
                projectId: id,
                appId: "shop",
                name: id,
                kind,
                mate: kind === "mate" ? mate : null,
                person,
                ...(offered ? { may: [{ act: "set_up_mate" }] } : {}),
              },
            })),
          ],
          removals: [],
        },
      ]),
    ).structure?.apps[0];
  };
  const said = (projects: ReadonlyArray<readonly [string, string, boolean]>) => {
    const app = application(projects);
    return { standsIn: app?.setUpOffered === true, addMate: app?.can?.add_mate?.allow };
  };
  const standsIn = { standsIn: true, addMate: true };
  const not = { standsIn: false, addMate: true };
  expect(said([["plain", "plain", true]])).toEqual(standsIn);
  expect(said([["kept", "mate", true]])).toEqual(standsIn);
  expect(
    said([
      ["kept", "mate", true],
      ["stage", "stage", false],
    ]),
  ).toEqual(standsIn);
  expect(
    said([
      ["kept", "mate", true],
      ["ada", "mate", false],
    ]),
  ).toEqual(not);
  expect(said([["plain", "plain", false]])).toEqual(not);
});

// witness: packages/shared/src/hqStream.ts | name: Schema.optionalKey(Schema.NonEmptyString), → name: Schema.optionalKey(Schema.String),
it("PJ142: A project HQ sends with a blank name or none holds no name, its other facts read, and one HQ names keeps it; breaks: HQ's blank reads as the project's name and hides the name in Zerops", () => {
  const sent = {
    projectId: "lone",
    appId: null,
    kind: "mate",
    mate,
    person,
  };
  const decoded = (frame: unknown) => placementFamily.hq!.decode(frame, "lone");
  expect(decoded({ ...sent, name: "" })?.name).toBeUndefined();
  expect(decoded({ ...sent, name: "" })?.kind).toBe("mate");
  expect(decoded(sent)?.name).toBeUndefined();
  expect(decoded({ ...sent, name: "Ada" })?.name).toBe("Ada");
});

// witness: packages/client-runtime/src/data/projections/hqMateIdentity.ts | zerops.value.name?.trim() → placement.name?.trim()
it("PJ143: A Mate HQ holds no name for takes its identity from the person's own Zerops list, and has none until that list names it; breaks: a Mate without an HQ name loses its name and face wherever its identity is read", () => {
  const placed = apply(read, [
    {
      kind: "delivery",
      via: "hq-stream",
      scopes: generations,
      reset: false,
      rows: [
        {
          family: "placement",
          id: "lone",
          revision: { ...revision, revision: 2 },
          value: {
            projectId: "lone",
            appId: null,
            kind: "mate",
            mate,
            person,
          },
        },
      ],
      removals: [],
    },
  ]);
  expect(hqMateIdentities.derive(readsOfState(placed), ORG).lone).toBeUndefined();
  const listed = apply(placed, liveProjects(ORG, [{ id: "lone", name: "lone-in-zerops" }]));
  expect(hqMateIdentities.derive(readsOfState(listed), ORG).lone?.name).toBe("lone-in-zerops");
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | value.changes === undefined ? [] : [[id, value.changes]], → [[id, value.changes]],
it("PJ171: An application whose navigation record carries no change list this build can read (HQ refused its read) is absent from the told changes, while the others stand; breaks: a refused change list takes every page down", () => {
  const app = (id: string, changes: unknown) => ({
    family: "hqAppChanges" as const,
    id,
    revision: { ...revision, revision: 2 },
    value: hqAppChangesFamily.hq!.decode({ id, changes }, `changes:${id}`)!,
  });
  const told = hqAppChanges.derive(
    readsOfState(
      apply(read, [
        {
          kind: "delivery",
          via: "hq-stream",
          scopes: generations,
          reset: false,
          rows: [app("shop", { refused: "zerops_unavailable" }), app("cafe", [CHANGE])],
          removals: [],
        },
      ]),
    ),
    ORG,
  );
  expect("shop" in told).toBe(false);
  expect(told.cafe?.map(({ number }) => number)).toEqual([7]);
});

// witness: packages/client-runtime/src/data/projections/project/projectRelease.ts |     operation?.kind === "put_live" && →     operation?.kind === "environment" &&
it("PJ370: A Put live that runs names its maker as the one releasing to everyone who sees the project, and one stopped or ended at its review names nobody; breaks: the release sheet says a role releases while a named person puts the project live, or still names them after it stopped", () => {
  const putLive = (extra: Record<string, unknown>) =>
    hqStructureFamily.hq!.decode(
      {
        id: "shop",
        places: [
          {
            name: "production",
            tier: "production",
            operation: {
              id: "op",
              kind: "put_live",
              phase: "project_created",
              at: "2026-12-09T23:34:36.923Z",
              acceptedAt: "2026-12-09T23:34:36.400Z",
              madeBy: "pavel",
              ...extra,
            },
          },
        ],
      },
      "structure:shop",
    )!;
  const of = (value: NonNullable<ReturnType<typeof putLive>>) =>
    projectRelease.derive(
      readsOfState(
        apply(read, [
          ...membershipInputs("BASIC_USER"),
          {
            kind: "delivery",
            via: "hq-stream",
            scopes: generations,
            reset: false,
            rows: [
              { family: "hqStructure", id: "shop", value, revision: { ...revision, revision: 2 } },
            ],
            removals: [],
          },
        ]),
      ),
      { orgId: ORG, appId: "shop" },
    ).putLiveBy;
  expect(of(putLive({}))).toBe("pavel");
  expect(of(putLive({ needs: "release_review" }))).toBeNull();
  expect(
    of(
      putLive({
        failure: { code: "token_expired", step: "key", origin: "hq", at: "2026-12-09T23:35:00Z" },
      }),
    ),
  ).toBeNull();
});

// witness: packages/client-runtime/src/data/projections/project/projectRelease.ts |   return release.firstProduction && release.putLive && release.putLiveBy === null && release.merged →   return release.firstProduction && release.putLive && release.putLiveBy === null
it("PJ-FIRST-RELEASE-WAITS: Before a first production, a release waits exactly where HQ's Put live verdict lets the reader put it live, said as one for its first production, though the offer counts none of its changes (merged outside production's setup); nothing waits for a reader HQ refuses, or where nothing is merged but the project's own setup; breaks: a new project's menu row says a release waits before anyone merged a change, or the menu says nothing while a merged change waits for the first production, or tells a reader a release waits that HQ will not let them make", () => {
  const waitsWith = (
    changeCount: number,
    putLive: { allow: boolean; reason?: string; code?: string },
    outside = 0,
  ) => {
    const releases = hqAppReleasesFamily.hq!.decode(
      {
        id: "shop",
        problems: [],
        releaseOffer: {
          head: "1234567890123456789012345678901234567890",
          suggestion: "v0.1.0",
          summary: { subjects: [], changeCount, total: changeCount, more: 0, atLeast: false },
          gate: {
            allow: false,
            reason: "No Production yet: putting the app live makes it.",
            code: "first-setup",
          },
          inFlight: null,
          releaser: { allow: true },
          fromRoot: false,
          repos: [
            { repo: "web", inProduction: true, changeCount },
            { repo: "api", inProduction: false, changeCount: outside },
          ],
        },
        putLive,
      },
      "releases:shop",
    )!;
    const state = apply(read, [
      ...membershipInputs("BASIC_USER"),
      {
        kind: "delivery",
        via: "hq-stream",
        scopes: generations,
        reset: false,
        rows: [
          {
            family: "hqAppReleases",
            id: "shop",
            value: releases,
            revision: { ...revision, revision: 2 },
          },
        ],
        removals: [],
      },
    ]);
    return releaseWaits.derive(readsOfState(state), ORG);
  };
  expect(waitsWith(1, { allow: true })).toEqual([["shop", { count: 1, first: true }]]);
  expect(waitsWith(0, { allow: true }, 1)).toEqual([["shop", { count: 0, first: true }]]);
  expect(waitsWith(0, { allow: true })).toEqual([]);
  expect(
    waitsWith(0, {
      allow: false,
      reason: "Nothing is merged to put live yet.",
      code: "nothing_merged",
    }),
  ).toEqual([]);
  const refused = {
    allow: false,
    reason: "Only the people who may merge this project's changes release it.",
    code: "not_app_merger",
  };
  expect(waitsWith(1, refused)).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/placeOperations.ts | gate.code === "production_elsewhere" → gate.code === "elsewhere"
it("PJ-PRODMOVED: A Production another organization has now reads as moved for the application's release and its cards, never as hidden from the reader; breaks: the Board asks an Owner here for access to a project this organization no longer has", () => {
  const releases = hqAppReleasesFamily.hq!.decode(
    {
      id: "shop",
      problems: [],
      releaseOffer: {
        head: "1234567890123456789012345678901234567890",
        suggestion: "v0.1.1",
        summary: { subjects: [], changeCount: 1, total: 1, more: 0, atLeast: false },
        gate: { allow: false, reason: "moved", code: "production_elsewhere" },
        inFlight: null,
        releaser: { allow: false, reason: "moved" },
        fromRoot: false,
        repos: [],
      },
    },
    "releases:shop",
  )!;
  const structure = {
    family: "hqStructure" as const,
    id: "shop",
    revision,
    value: {
      id: "shop",
      contents: { empty: false, deletingProjectIds: [] },
      projectIds: ["ada", "stage"],
      births: [],
      hiddenEnvironments: [{ id: "prod", tier: "production", elsewhere: true as const }],
    },
  };
  const state = apply(
    readOf([
      ...rows.filter(({ family }) => family !== "hqStructure" && family !== "hqAppReleases"),
      structure,
      { family: "hqAppReleases", id: "shop", revision, value: releases },
    ] as ReadonlyArray<Row>),
    membershipInputs("BASIC_USER"),
  );
  const key = { orgId: ORG, appId: "shop" };
  const { moved, hidden } = projectRelease.derive(readsOfState(state), key);
  expect({ moved, hidden, card: productionOfProject.derive(readsOfState(state), key) }).toEqual({
    moved: true,
    hidden: false,
    card: "moved",
  });
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | structure === undefined → false
it("PJ-STRUCTURE-AWAITED: An application's offer record waits for its `structure:` record: an application HQ lists whose structure is not read yet offers and refuses nothing, and it is decided once that is read; breaks: Git says a person has no access to a project whose structure is still on its way", () => {
  const offersOf = (delivered: ReadonlyArray<Row>) =>
    navigation(
      apply(readOf(delivered), [
        ...liveProjects(ORG, [{ id: "ada" }, { id: "stage" }]),
        ...membershipInputs("ADMIN"),
      ]),
    ).structure?.apps.find(({ id }) => id === "shop");
  const awaiting = offersOf(rows.filter(({ family }) => family !== "hqStructure"));
  expect(awaiting?.id).toBe("shop");
  expect(awaiting?.can).toBeUndefined();
  expect(offersOf(rows)?.can?.read_change).toEqual({ allow: true });
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | canBeforeProjects: applicationOffersBeforeProjects(ownFacts, appFacts) → canBeforeProjects: undefined
it("PJ-OFFERS-BEFORE-PROJECTS: Before Zerops lists the organization's projects, an application says what the membership alone decides on adding a Mate, and leaves it unknown for a Guest who may create projects; the whole record takes its place; breaks: an Overview card offers a Basic user Add a Mate, then refuses it and grows", () => {
  const appOf = (role: string, creates: boolean, listed = false) =>
    navigation(
      apply(read, [
        ...(listed ? liveProjects(ORG, [{ id: "ada" }, { id: "stage" }]) : []),
        ...membershipInputs(role, creates),
      ]),
    ).structure?.apps.find(({ id }) => id === "shop");
  const early = (role: string, creates: boolean) => {
    const app = appOf(role, creates);
    expect(app?.can).toBeUndefined();
    return app?.canBeforeProjects?.add_mate;
  };
  const refused = { allow: false, reason: "cannot_create_projects" };
  expect(early("BASIC_USER", false)).toEqual(refused);
  expect(early("BASIC_USER", true)).toEqual({ allow: true });
  expect(early("NO_ACCESS", false)).toEqual(refused);
  expect(early("NO_ACCESS", true)).toBeUndefined();
  const whole = appOf("BASIC_USER", false, true);
  expect(whole?.can?.add_mate).toEqual(refused);
  expect(whole?.canBeforeProjects).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | navigation.unreachable || →
it("PJ-HQ-FIRST-ANSWER-FAILING: HQ whose socket opens and closes before its first answer has answered as unreachable once a first try's grace ran out, as the menu says it, never only when its retries cap", () => {
  const link = linkKeys.hq(ORG);
  const scope = hqAppsScope(ORG);
  const at = (key: typeof link | ScopeKey, event: StreamEvent) =>
    ({ kind: "stream", key, now: 100, event }) satisfies AccountInput;
  const closing = apply(emptyAccount, [
    at(link, { kind: "demand", demanded: true }),
    at(scope, { kind: "demand", demanded: true }),
    at(link, { kind: "handshake" }),
    at(link, { kind: "fault", fault: { outcome: "transient", message: "closed" }, jitter: 0 }),
  ]);
  const within = hqNavigation.derive(readsOfState(closing), ORG);
  expect(within).toMatchObject({ read: "reading", unreachable: false, capped: false });
  expect(hqNavigationAnswered(within)).toBe(false);

  const past = hqNavigation.derive(readsOfState(pastGrace(closing)), ORG);
  expect(past).toMatchObject({ read: "reading", unreachable: true, capped: false });
  expect(hqNavigationAnswered(past)).toBe(true);
  expect(menuTree.derive(readsOfState(pastGrace(closing)), ORG).state).toBe("unreachable");
});
