import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import {
  hqAppDeploysFamily,
  hqAppsScope,
  hqBirthsScope,
  hqOrganizationScope,
  hqStatusScope,
  hqStructuresScope,
  placementFamily,
  placementsScope,
  hqAppDeploysScope,
  type HqAppDeploysValue,
  type HqPersonFacts,
  type HqStructureValue,
} from "../families/hqNavigation.ts";
import { emptyAccount, linkKeys, type AccountState, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { projectsScope } from "../families/project.ts";
import { liveProjects } from "../__fixtures__/account.ts";
import { gitEnvironment } from "../__fixtures__/hqWire.ts";
import { recorded } from "../__fixtures__/recorded.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { appEnvironments } from "./appEnvironments.ts";
import { projectMatesOf } from "./mate/projectMates.ts";
import {
  accessAsksOf,
  MENU_LOADING,
  menuMateVisibilities,
  menuPlacedProjectIds,
  menuTree,
  type MenuEnvironment,
  type MenuGroup,
  type MenuMember,
} from "./menuTree.ts";

const ORG = "org";
const NAV: ReadonlyArray<ScopeKey> = [
  hqOrganizationScope(ORG),
  hqStatusScope(ORG),
  hqAppsScope(ORG),
  hqAppDeploysScope(ORG),
  hqStructuresScope(ORG),
  placementsScope(ORG),
  hqBirthsScope(ORG),
];
const revision = { kind: "hq", incarnation: "i", revision: 1 } as const;
const unentered = { mine: true, ownerUserId: null };
const person = { ...unentered, entry: "operates" } as const;

const stream = (key: ScopeKey | ReturnType<typeof linkKeys.hq>, event: StreamEvent) =>
  ({ kind: "stream", key, now: 0, event }) satisfies AccountInput;
const apply = (state: AccountState, inputs: ReadonlyArray<AccountInput>) =>
  inputs.reduce((next, input) => reduceAccount(next, input).state, state);
const generations = NAV.map((scope) => ({ scope, generation: 1 }));

/** HQ's navigation said these records, and the roster of `user` lists these projects. */
function readOf(
  records: ReadonlyArray<Row>,
  roster: ReadonlyArray<{ readonly id: string }> = [],
  then: ReadonlyArray<AccountInput> = [],
) {
  const state = apply(emptyAccount, [
    stream(linkKeys.hq(ORG), { kind: "demand", demanded: true }),
    ...NAV.flatMap((scope) => [
      stream(scope, { kind: "demand", demanded: true }),
      stream(scope, { kind: "attempt" }),
      stream(scope, { kind: "handshake" }),
    ]),
    stream(linkKeys.hq(ORG), { kind: "handshake" }),
    stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
    {
      kind: "delivery",
      via: "hq-stream",
      scopes: generations,
      reset: true,
      rows: [
        ...(records.some((row) => row.family === "hqOrganization") ? [] : [org([])]),
        {
          family: "hqStatus",
          id: ORG,
          revision,
          value: { parts: { db: "up", git: "open", keys: "ok" } },
        },
        ...records,
      ],
      removals: [],
    },
    { kind: "hq-ready", scopes: generations },
    ...NAV.map((scope) => stream(scope, { kind: "baseline-committed" })),
    ...liveProjects(ORG, roster),
    ...membershipInputs("BASIC_USER"),
    ...then,
  ]);
  return readsOfState(state);
}

const treeOf = (...args: Parameters<typeof readOf>) => menuTree.derive(readOf(...args), ORG);

/** One Mate as HQ lists it, an application's (`mates`) or one in none (`ungroupedMates`). */
const listing = (
  key: string,
  projectId: string | null,
  bornAt: string,
  more: { readonly birthId?: string; readonly automated?: boolean; readonly chief?: true } = {},
) => ({
  key,
  projectId,
  automated: more.automated ?? false,
  coming: more.birthId !== undefined,
  bornAt,
  ...(more.birthId === undefined ? {} : { birthId: more.birthId }),
  ...(more.chief === undefined ? {} : { chief: more.chief }),
});

/** The organization's record, listing these Mates in no application (`ungroupedMates`). */
function org(ungroupedMates: ReadonlyArray<ReturnType<typeof listing>>): Row {
  return {
    family: "hqOrganization",
    id: ORG,
    revision,
    value: { build: "b1", viewer: { firstSignedInAt: null, founder: false }, ungroupedMates },
  };
}

/**
 * An application as navigation sends it: its `app:`, `deploys:` and `structure:` records,
 * `structure` over the latter.
 */
const app = (
  id: string,
  createdAt: string,
  environments: NonNullable<HqAppDeploysValue["environments"]> = [],
  mates: HqStructureValue["mates"] = [],
  structure: object = {},
): ReadonlyArray<Row> => [
  {
    family: "hqApp",
    id,
    revision,
    value: { id, name: id },
  },
  {
    family: "hqAppDeploys",
    id,
    revision,
    value: { id, environments },
  },
  {
    family: "hqStructure",
    id,
    revision,
    value: {
      id,
      createdAt,
      contents: { empty: false, deletingProjectIds: [] },
      projectIds: [],
      births: [],
      mates,
      ...structure,
    },
  },
];

const placed = (
  projectId: string,
  appId: string | null,
  bornAt: string,
  birthId?: string,
  chief?: "mine" | "another",
): Row => ({
  family: "placement",
  id: projectId,
  revision,
  value: {
    projectId,
    appId,
    name: projectId,
    kind: "mate",
    mate: {
      face: "",
      madeBy: null,
      standupRequestedBy: null,
      bornAt,
      ...(birthId === undefined ? {} : { birthId }),
    },
    person: chief === undefined ? person : { ...person, chief },
  },
});

const birth = (
  id: string,
  projectId: string | null,
  chief?: { readonly madeBy: string; readonly chiefRegistered: boolean },
): Row => ({
  family: "hqBirth",
  id,
  revision,
  value: {
    id,
    face: "",
    projectId,
    startedAt: "2026-11-01T10:00:00.000Z",
    operation: {
      kind: "birth",
      phase: "accepted",
      at: "2026-11-01T10:00:00.000Z",
      acceptedAt: "2026-11-01T10:00:00.000Z",
    },
    state: "running",
    offers: [],
    ...(chief === undefined ? {} : { chief: true, ...chief }),
  },
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | placement?.mate == null || placement.person?.chief === "mine" → placement?.mate != null
it("PJ-UNREADMATE: A Mate HQ lists that this build cannot read keeps its row, drawn from its placement, in its application or in none, and the reader's own Chief gets none; breaks: a person's Mate is missing from the menu, or shows as a project with No Mate yet", () => {
  const born = "2026-11-01T10:00:00.000Z";
  const none = org([listing("ann", "ann", born)]);
  const tree = treeOf([
    ...app("shop", born, [], [listing("zed", "zed", born)], { unreadMates: ["bea"] }),
    placed("zed", "shop", born),
    placed("bea", "shop", born),
    placed("ann", null, born),
    placed("quinn", null, born),
    placed("chief", null, born, undefined, "mine"),
    { ...none, value: { ...(none.value as object), unreadMates: ["quinn", "chief"] } } as Row,
  ]);
  const drawn = (members: ReadonlyArray<MenuMember>) =>
    members.map((member) => [member.kind, member.key]);
  expect({
    grouped: drawn(tree.groups[0]?.members ?? []),
    ungrouped: drawn(tree.ungrouped),
  }).toEqual({
    grouped: [
      ["mate", "zed"],
      ["mate", "bea"],
    ],
    ungrouped: [
      ["mate", "ann"],
      ["mate", "quinn"],
    ],
  });
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | structure?.unreadMates?.length || →
it("PJ-UNREADCONTENTS: A Mate this build cannot read and HQ places nowhere yet still says the menu is not empty; breaks: the first run starts for a person who has a Mate", () => {
  const born = "2026-11-01T10:00:00.000Z";
  const none = org([]);
  const inApp = treeOf(app("shop", born, [], [], { unreadMates: ["b1"] }));
  const alone = treeOf([
    { ...none, value: { ...(none.value as object), unreadMates: ["b1"] } } as Row,
  ]);
  expect([inApp.contents, inApp.undrawn, alone.contents]).toEqual(["present", [], "present"]);
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | key: mate.key, → key: mate.projectId ?? mate.key,
it("PJ113: A birth and the Mate born of it are one member under the birth's id, before and after the hello; breaks: a new Mate's row is drawn twice or changes key", () => {
  const born = "2026-11-01T10:02:00.000Z";
  const keys = (tree: ReturnType<typeof treeOf>) =>
    tree.ungrouped.map((member) => [member.key, member.projectId, member.placement !== null]);
  const started = "2026-11-01T10:00:00.000Z";
  // Its birth alone, before Zerops made its project.
  expect(
    keys(treeOf([birth("b1", null), org([listing("b1", null, started, { birthId: "b1" })])])),
  ).toEqual([["b1", null, false]]);
  // The hello: HQ places its project while its birth is still open.
  expect(
    keys(
      treeOf([
        birth("b1", "quinn"),
        placed("quinn", null, born, "b1"),
        org([listing("b1", "quinn", started, { birthId: "b1" })]),
      ]),
    ),
  ).toEqual([["b1", "quinn", true]]);
  // Its birth ended: the Mate alone, under the same key.
  expect(
    keys(treeOf([placed("quinn", null, born, "b1"), org([listing("b1", "quinn", born)])])),
  ).toEqual([["b1", "quinn", true]]);
});

// witness: packages/client-runtime/src/data/projections/mate/mateName.ts | return nameUnderApp(intent?.placement.name ?? placement?.name ?? MATE_WORD, appName); → return intent?.placement.name ?? placement?.name ?? MATE_WORD;
it("PJ277: A Mate HQ is still making goes by the name its birth asked for, read under its application's name; breaks: the menu, the Mates tab and the coming page name a new Mate by its project's whole name", () => {
  const making = birth("b-quinn", null).value as object;
  const asked = {
    ...making,
    intent: {
      projectName: "orchard - Quinn",
      recipe: { kind: "none" },
      agents: ["claude-code"],
      standUp: true,
      automated: false,
      placement: { role: "dev", name: "orchard - Quinn", chief: false },
      location: null,
      userRoles: [],
    },
  };
  const orchard = app(
    "orchard",
    "2026-10-01T00:00:00.000Z",
    [],
    [listing("b-quinn", null, "2026-11-01T10:00:00.000Z", { birthId: "b-quinn" })],
    { births: [asked] },
  );
  const records = [...orchard, { ...birth("b-quinn", null), value: asked }] as ReadonlyArray<Row>;
  const member = treeOf(records).groups[0]?.members[0];
  expect(member?.kind === "mate" ? member.name : undefined).toBe("Quinn");
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | (right.createdAt ?? "").localeCompare(left.createdAt ?? "") || → (left.createdAt ?? "").localeCompare(right.createdAt ?? "") ||
it("PJ114: Groups are HQ's applications in their creation order and members keep HQ's order from the first frame; breaks: the menu reorders when the roster or a Mate arrives", () => {
  const records = [
    ...app(
      "alpha",
      "2026-10-02T00:00:00.000Z",
      [],
      [listing("bea", "bea", "2026-10-05T00:00:00.000Z")],
    ),
    ...app(
      "beta",
      "2026-10-01T00:00:00.000Z",
      [],
      [
        listing("zed", "zed", "2026-10-03T00:00:00.000Z"),
        listing("ann", "ann", "2026-10-04T00:00:00.000Z"),
      ],
    ),
    placed("zed", "beta", "2026-10-03T00:00:00.000Z"),
    placed("ann", "beta", "2026-10-04T00:00:00.000Z"),
    placed("bea", "alpha", "2026-10-05T00:00:00.000Z"),
  ];
  const order = (tree: ReturnType<typeof treeOf>) =>
    tree.groups.map((group) => [group.id, group.members.map((member) => member.key)]);
  const first = order(treeOf(records));
  expect(first).toEqual([
    ["alpha", ["bea"]],
    ["beta", ["zed", "ann"]],
  ]);
  // The roster arriving, in its own order, moves nothing.
  expect(order(treeOf(records, [{ id: "bea" }, { id: "ann" }, { id: "zed" }]))).toEqual(first);
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | ungroupedMates.filter((mate) => mate.chief !== true), → ungroupedMates.filter((mate) => mate.chief !== true && read.fact("project", mate.projectId ?? "").kind === "known"),
it("PJ116: A member HQ sends stays drawn until HQ removes it. The roster lacking its project, the person's membership, or an absence being verified never takes it away; breaks: a just-made Mate vanishes until search lists it, or rows leave, return and leave during a demotion", () => {
  const records = [
    placed("quinn", null, "2026-11-01T10:02:00.000Z"),
    org([listing("quinn", "quinn", "2026-11-01T10:02:00.000Z")]),
  ];
  const justMade = treeOf(records, [{ id: "ada" }]);
  expect(justMade.ungrouped.map((member) => [member.key, member.projectId])).toEqual([
    ["quinn", "quinn"],
  ]);
  expect([...menuPlacedProjectIds(justMade)]).toEqual(["quinn"]);

  // A demotion to No access as it arrived live: the person's membership, the roster's empty
  // answer, the two by-id reads of the project refused; then HQ's no-access removal.
  const roster = projectsScope(ORG);
  const steps: ReadonlyArray<ReadonlyArray<AccountInput>> = [
    membershipInputs("NO_ACCESS", false, 2),
    [
      stream(roster, { kind: "attempt" }),
      stream(roster, { kind: "handshake" }),
      { kind: "baseline-begin", scope: roster, generation: 2 },
      {
        kind: "baseline-commit",
        scope: roster,
        generation: 2,
        via: "zerops-realtime",
        members: [],
        rows: [],
      },
      stream(roster, { kind: "baseline-committed" }),
    ],
    [{ kind: "access", family: "project", id: "quinn", access: "denied" }],
    [{ kind: "access", family: "project", id: "quinn", access: "denied" }],
  ];
  const members = (then: ReadonlyArray<AccountInput>) =>
    treeOf(records, [{ id: "quinn" }], then).ungrouped.map((member) => member.key);
  const replayed = steps.map((_, index) => members(steps.slice(0, index + 1).flat()));
  expect(replayed).toEqual(steps.map(() => ["quinn"]));

  const removal: AccountInput = {
    kind: "delivery",
    via: "hq-stream",
    scopes: generations,
    reset: false,
    rows: [{ ...org([]), revision: { ...revision, revision: 2 } }],
    removals: [{ family: "placement", id: "quinn" }],
  };
  expect(members([...steps.flat(), removal])).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | ungroupedMates.filter((mate) => mate.chief !== true), → ungroupedMates,
it("PJ275: The Mates in no application are those HQ lists there, but the reader's own Chief HQ marks among them, which the menu's header draws; breaks: the own Chief is listed beside the header, or the menu draws a Mate HQ does not list", () => {
  const tree = treeOf([
    placed("own", null, "2026-10-01T00:00:00.000Z", undefined, "mine"),
    placed("theirs", null, "2026-10-02T00:00:00.000Z", undefined, "another"),
    birth("b-left", "left", { madeBy: "colleague", chiefRegistered: false }),
    org([
      listing("own", "own", "2026-10-01T00:00:00.000Z", { chief: true }),
      listing("b-left", "left", "2026-11-01T10:00:00.000Z", { birthId: "b-left" }),
    ]),
  ]);
  expect(tree.ungrouped.map((member) => member.key)).toEqual(["b-left"]);
  expect([...menuPlacedProjectIds(tree)]).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | !targets.has(projectId) && !held.has(projectId) && !listedUngrouped.has(projectId), → !targets.has(projectId) && !held.has(projectId),
it("PJ280: The reader's own Chief that an application places is no member of that application's group: HQ lists it among the Mates in no application, marked, for the menu's header alone; breaks: the menu draws the Chief twice, its header and a row in its application's group", () => {
  const tree = treeOf([
    ...app("chiefs", "2026-10-01T00:00:00.000Z"),
    ...app(
      "work",
      "2026-10-02T00:00:00.000Z",
      [],
      [listing("ada", "ada", "2026-10-03T00:00:00.000Z")],
    ),
    placed("own", "chiefs", "2026-10-01T00:00:00.000Z", undefined, "mine"),
    placed("ada", "work", "2026-10-03T00:00:00.000Z"),
    org([listing("own", "own", "2026-10-01T00:00:00.000Z", { chief: true })]),
  ]);
  expect(tree.groups.map((group) => [group.id, group.members.map((member) => member.key)])).toEqual(
    [["work", ["ada"]]],
  );
  expect(tree.ungrouped).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | app.word === "empty" || app.word === "birth" → app.word === "birth"
it("PJ118: The tree lists a confirmed empty application as undrawn and leaves a drawn one out of that list; breaks: an empty project's page waits forever", () => {
  const tree = treeOf([
    ...app("seen", "2026-10-02T00:00:00.000Z"),
    ...app("nothing", "2026-10-01T00:00:00.000Z"),
    placed("bea", "seen", "2026-10-05T00:00:00.000Z"),
  ]);
  expect(tree.groups.map((group) => group.id)).toEqual(["seen"]);
  expect(tree.undrawn).toEqual(["nothing"]);
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | deploys?.unreadEnvironments?.length || → false ||
it("PJ-UNREADSTAGE: A Git Stage keeps its application in the menu after HQ clears the push evidence; breaks: the first run replaces the person's only project", () => {
  const stage = {
    ...gitEnvironment,
    id: "git-stage",
    name: "stage",
    tier: "stage",
    sources: ["main"],
    jobs: gitEnvironment.jobs.map((job) => ({
      ...job,
      cause: "merge",
      ref: "refs/heads/main",
      evidence: null,
      steps: [],
    })),
  };
  const deploys = (environments: readonly unknown[], at: number): Row => ({
    family: "hqAppDeploys",
    id: "app",
    revision: { ...revision, revision: at },
    value: hqAppDeploysFamily.hq!.decode({ id: "app", environments }, "deploys:app")!,
  });
  const records = app("app", "2026-10-01T00:00:00Z").filter((row) => row.family !== "hqAppDeploys");
  for (const present of [true, false]) {
    const read = readOf(
      [...records, deploys(present ? [] : [stage], 1)],
      [],
      [
        {
          kind: "delivery",
          via: "hq-stream",
          scopes: generations,
          reset: false,
          rows: [deploys(present ? [stage] : [], 2)],
          removals: [],
        },
      ],
    );
    const places = appEnvironments.derive(read, { orgId: ORG, appId: "app" });
    expect(places.unread.map((place) => place.id)).toEqual(present ? ["git-stage"] : []);
    const tree = menuTree.derive(read, ORG);
    expect(tree.contents).toBe(present ? "present" : "empty");
    expect(tree.undrawn).toEqual(present ? [] : ["app"]);
    expect(tree.groups.map((group) => group.members)).toEqual(present ? [[]] : []);
  }
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | deploys?.environments === undefined || → false ||
it("PJ-MEMBERSHIP: Only a complete read can leave an application out of the menu for good; breaks: an unread list starts the first run or tells the project page that the application is empty", () => {
  const empty = app("app", "2026-10-01T00:00:00Z");
  for (const missing of ["hqAppDeploys", "hqStructure"] as const) {
    const pending = empty.filter((row) => row.family !== missing);
    const tree = treeOf(pending);
    expect(tree.contents).toBe("not-known");
    expect(tree.undrawn).toEqual([]);
    expect(projectMatesOf(tree, "app")).toBeUndefined();
    const complete = treeOf(
      pending,
      [],
      [
        {
          kind: "delivery",
          via: "hq-stream",
          scopes: generations,
          reset: false,
          rows: empty.filter((row) => row.family === missing),
          removals: [],
        },
      ],
    );
    expect(complete.contents).toBe("empty");
    expect(projectMatesOf(complete, "app")).toEqual([]);
  }
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | structure?.operation?.kind === "app_deletion" → false
it("PJ155: The menu keeps a group for a visible member, a hidden environment or a deletion that HQ still shows; breaks: a project whose Mates were deleted stays in the menu as No Mate yet, or a project whose deletion stopped leaves the menu with its failure.", () => {
  const setupOnly = (structure: object) => app("A", "2026-10-04T00:00:00.000Z", [], [], structure);
  const stage = placed("stage", "C", "2026-10-02T00:00:00.000Z");
  const tree = treeOf([
    ...setupOnly({ contents: { empty: true, deletingProjectIds: [] } }),
    ...app("B", "2026-10-03T00:00:00.000Z"),
    ...app("C", "2026-10-02T00:00:00.000Z", [
      {
        id: HqEnvironmentId.make("env-stage"),
        target: { kind: "zerops", projectId: ProjectId.make("stage") },
        tier: "stage",
        name: "stage",
        sources: [],
        order: 1,
        keyHeld: false,
        keyInvalid: false,
        services: [],
        delta: null,
        inFlight: false,
        creationsFailed: [],
        release: null,
        birth: null,
      },
    ]),
    ...app("D", "2026-10-01T00:00:00.000Z", [], [], {
      hiddenEnvironments: [{ id: "hidden-production", tier: "production" }],
    }),
    { ...stage, value: { ...(stage.value as object), kind: "plain", mate: null } },
  ] as ReadonlyArray<Row>);
  expect(tree.groups.map((group) => group.id)).toEqual(["C", "D"]);
  expect(tree.undrawn).toEqual(["A", "B"]);
  expect(tree.contents).toBe("present");

  const deletion = {
    id: "op",
    kind: "app_deletion",
    phase: "deleting",
    at: "2026-11-23T10:00:00Z",
    acceptedAt: "2026-11-23T10:00:00Z",
  };
  const failure = { step: "delete", code: "refused", at: deletion.at, origin: "hq" };
  for (const [operation, expected] of [
    [deletion, ["A"]],
    [{ ...deletion, failure, continueBy: "maker" }, ["A"]],
    [{ ...deletion, failure }, ["A"]],
    [{ ...deletion, kind: "environment" }, []],
  ] as const) {
    expect(treeOf(setupOnly({ operation })).groups.map((group) => group.id)).toEqual(expected);
  }
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | !refused && appsComplete → appsComplete
it("PJ-REFUSED-MENU: If HQ refuses a later read, the menu keeps its rows but an earlier empty list cannot start first run", () => {
  for (const key of [linkKeys.hq(ORG), hqAppsScope(ORG)]) {
    const refusal = stream(key, {
      kind: "fault",
      fault: { outcome: "definitive-refusal", code: "zerops_refused", message: "Refused" },
      jitter: 0,
    });
    expect(treeOf([], [], [refusal]).contents).toBe("not-known");
    const at = "2026-11-01T10:02:00.000Z";
    const rows = [placed("mate", null, at), org([listing("mate", "mate", at)])];
    expect(treeOf(rows, [], [refusal]).ungrouped.map((mate) => mate.key)).toEqual(["mate"]);
  }
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | placements.length === 0 && → read.members(projectsScope(orgId)).ids.length === 0 &&
it("PJ122: HQ listing nothing for the person is their first run, and it moves only with HQ's frames: the roster emptied by a demotion before HQ's word, or still empty when HQ lists the person's Mates again after access is given back, never decides it; breaks: the menu hides at a demotion before HQ removes its rows, or stays behind the first run after a give-back", () => {
  const records = [
    placed("quinn", null, "2026-11-01T10:02:00.000Z"),
    org([listing("quinn", "quinn", "2026-11-01T10:02:00.000Z")]),
  ];
  const roster = projectsScope(ORG);
  // HQ's answer to the subscribe Zerops' access event makes: its reset of the person's navigation
  // at a newer revision, removing what the person no longer sees of the keys the web knew, then
  // its ready.
  const hqAnswer = (
    at: number,
    rows: ReadonlyArray<Row>,
    removals: ReadonlyArray<{ readonly family: "placement"; readonly id: string }> = [],
  ): ReadonlyArray<AccountInput> => {
    const revisionAt = { ...revision, revision: at };
    return [
      {
        kind: "delivery",
        via: "hq-stream",
        scopes: generations,
        reset: true,
        rows: [
          ...(rows.some((row) => row.family === "hqOrganization")
            ? []
            : [{ ...org([]), revision: revisionAt }]),
          {
            family: "hqStatus",
            id: ORG,
            revision: revisionAt,
            value: { parts: { db: "up", git: "open", keys: "ok" } },
          },
          ...rows.map((row) => ({ ...row, revision: revisionAt })),
        ],
        removals,
      },
      { kind: "hq-ready", scopes: generations },
    ];
  };
  // Membership before and after, Zerops' roster and by-id reads, and HQ's frames: Zerops' word
  // before HQ's each way, the order in which the first run hid the menu.
  const steps: ReadonlyArray<ReadonlyArray<AccountInput>> = [
    // Demoted to No access: Zerops says it first.
    [
      ...membershipInputs("NO_ACCESS", false, 2),
      stream(roster, { kind: "attempt" }),
      stream(roster, { kind: "handshake" }),
      { kind: "baseline-begin", scope: roster, generation: 2 },
      {
        kind: "baseline-commit",
        scope: roster,
        generation: 2,
        via: "zerops-realtime",
        members: [],
        rows: [],
      },
      stream(roster, { kind: "baseline-committed" }),
      { kind: "access", family: "project", id: "quinn", access: "denied" },
    ],
    // HQ's word on the demotion: nothing of the organization is the person's.
    hqAnswer(2, [], [{ family: "placement", id: "quinn" }]),
    // Access given back: Zerops' membership says it; its roster is not read again yet.
    membershipInputs("BASIC_USER", false, 3),
    // HQ's first answer after it lists the person's Mate again.
    hqAnswer(3, records),
  ];
  const seen = (then: ReadonlyArray<AccountInput>) => {
    const tree = treeOf(records, [{ id: "quinn" }], then);
    return [tree.contents, tree.ungrouped.map((member) => member.key)];
  };
  expect(steps.map((_, index) => seen(steps.slice(0, index + 1).flat()))).toEqual([
    ["present", ["quinn"]],
    ["empty", []],
    ["empty", []],
    ["present", ["quinn"]],
  ]);
  // Before HQ answered there is no first run to say.
  expect(MENU_LOADING.contents).toBe("not-known");
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | membership.every((app) => app.word === "empty") → membership.length === 0
it("PJ174: An organization with only empty applications starts at first run even with Platform projects. A placement, birth, hidden environment, deletion or partial list rules it out; breaks: a person whose only project holds nothing finds an empty Overview with nothing to create, or the first run hides the menu of a person who has a Chief or a Mate on its way", () => {
  const empty = app("kept", "2026-10-01T00:00:00.000Z");
  const holding = (structure: object) => app("kept", "2026-10-01T00:00:00.000Z", [], [], structure);
  const platform = [{ id: "platform-project" }];
  const at = "2026-11-23T10:00:00Z";
  const openBirth = birth("b-open", null).value as NonNullable<HqStructureValue["births"]>[number];
  // A delivery that says it lists only part of the scope.
  const partOfIt: AccountInput = {
    kind: "delivery",
    via: "hq-stream",
    scopes: generations,
    reset: false,
    partial: true,
    rows: empty.map((row) => ({ ...row, revision: { ...revision, revision: 2 } })),
    removals: [],
  };
  const cases: ReadonlyArray<
    readonly [string, ReadonlyArray<Row>, ReadonlyArray<AccountInput>, string, number]
  > = [
    ["an application with no member", empty, [], "empty", 0],
    [
      "the own Chief's placement",
      [...empty, placed("chief", null, "2026-10-01T00:00:00.000Z", undefined, "mine")],
      [],
      "present",
      0,
    ],
    [
      "an open birth in the application",
      holding({
        births: [openBirth],
        mates: [listing("b-open", null, openBirth.startedAt, { birthId: "b-open" })],
      }),
      [],
      "present",
      1,
    ],
    ["an open birth in no application", [...empty, birth("b-loose", null)], [], "present", 0],
    [
      "the own Chief's birth in the application",
      holding({ births: [{ ...openBirth, chief: true, madeBy: "user" }] }),
      [],
      "present",
      0,
    ],
    [
      "a hidden environment",
      holding({ hiddenEnvironments: [{ id: "hidden-production", tier: "production" }] }),
      [],
      "present",
      1,
    ],
    [
      "a deletion of it that HQ still shows",
      holding({
        operation: { id: "op", kind: "app_deletion", phase: "deleting", at, acceptedAt: at },
      }),
      [],
      "present",
      1,
    ],
    ["applications not read whole", empty, [partOfIt], "not-known", 0],
  ];
  for (const [name, records, then, contents, groups] of cases) {
    const tree = treeOf(records, platform, then);
    expect({
      name,
      state: tree.state,
      contents: tree.contents,
      groups: tree.groups.length,
      platform: tree.platform.map((project) => project.id),
    }).toEqual({ name, state: "known", contents, groups, platform: ["platform-project"] });
  }
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | member.environment.target.kind !== "outside" → true
it("PJ125: An application whose stages and productions the person reaches none of asks read access for each one HQ names hidden, and one with a reachable stage or production, or none hidden, asks none; breaks: a person who sees nothing of an application finds no way to ask from its page, or a person with a stage is asked again on top of Who has access", () => {
  const h1 = { id: "p-hidden-prod", tier: "production" } as const;
  const h2 = { id: "p-hidden-stage", tier: "stage" } as const;
  const member = (environment: MenuEnvironment["environment"]): MenuEnvironment => ({
    kind: "environment",
    key: environment.id,
    environment,
    projectId: environment.target.kind === "zerops" ? environment.target.projectId : null,
    placement: null,
  });
  const mate: MenuMember = {
    kind: "mate",
    key: "p-mate",
    projectId: "p-mate",
    bornAt: "2026-10-01T00:00:00.000Z",
    birth: null,
    intent: undefined,
    placement: null,
    name: "Mate",
    automated: false,
    visibility: "open",
  };
  const outside = member({
    id: HqEnvironmentId.make("env-outside"),
    tier: "production",
    name: "production",
    target: { kind: "outside", address: null, setBy: "u1", setAt: "2026-10-01T00:00:00.000Z" },
  });
  const stage = member({
    id: HqEnvironmentId.make("env-stage"),
    target: { kind: "zerops", projectId: ProjectId.make("p-stage") },
    tier: "stage",
    name: "stage",
    sources: [],
    order: 1,
    keyHeld: false,
    keyInvalid: false,
    jobs: [],
    release: null,
    birth: null,
  });
  const group = (
    members: ReadonlyArray<MenuMember>,
    hiddenEnvironments: MenuGroup["hiddenEnvironments"],
  ): MenuGroup => ({
    id: "shop",
    name: "shop",
    createdAt: "2026-10-01T00:00:00.000Z",
    hiddenEnvironments,
    members,
  });
  expect(
    [
      group([], [h1, h2]),
      group([mate], [h1]),
      group([outside], [h1]),
      group([stage], [h2]),
      group([], []),
    ].map(accessAsksOf),
  ).toEqual([[h1, h2], [h1], [h1], [], []]);
});

// witness: packages/client-runtime/src/zerops/mateAccess.ts | entry === undefined ? "unknown" : mateConversationOffers(entry).read ? "open" : "listed"; → entry === undefined ? "unknown" : "open";
it("PJ127: A Mate member of the menu opens when HQ's entry says the person operates or watches it, is only listed when HQ says read only or none, is judged neither way until the entry arrives, and stays a member whatever it says; breaks: a Read-only person is offered Open, or a Mate leaves the menu on the web's verdict", () => {
  const entered = (entry: HqPersonFacts["entry"] | undefined) => {
    const row = placed("quinn", null, "2026-11-01T10:02:00.000Z");
    return {
      ...row,
      value: {
        ...(row.value as object),
        person: entry === undefined ? unentered : { ...unentered, entry },
      },
    } as Row;
  };
  const seen = (entry: HqPersonFacts["entry"] | undefined) => {
    const tree = treeOf([
      entered(entry),
      org([listing("quinn", "quinn", "2026-11-01T10:02:00.000Z")]),
    ]);
    return [
      tree.ungrouped.map((member) => [member.key, member.visibility]),
      menuMateVisibilities(tree).get("quinn"),
    ];
  };
  expect(seen("operates")).toEqual([[["quinn", "open"]], "open"]);
  expect(seen("watches")).toEqual([[["quinn", "open"]], "open"]);
  expect(seen("read_only")).toEqual([[["quinn", "listed"]], "listed"]);
  expect(seen("none")).toEqual([[["quinn", "listed"]], "listed"]);
  expect(seen(undefined)).toEqual([[["quinn", "unknown"]], undefined]);

  // HQ's own frame: the project it places for the person, with the entry it recorded.
  const frame = recorded("scope-reset", "mate-hq/navigation.scope-reset");
  const raw = frame.values.find(({ key }) => key === "project:v2")?.value;
  const value = placementFamily.hq!.decode(raw, "project:v2")!;
  const tree = treeOf([{ family: "placement", id: "v2", revision, value }]);
  expect(menuMateVisibilities(tree).get("v2")).toBe("open");
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | : (placements.find(({ id, value }) => id === mate.projectId && value.mate != null)?.value ?? → : (placements.find(({ id }) => id === mate.projectId)?.value ??
it("PJ140: An open birth on a project HQ holds with no Mate is that project's member, drawn from its birth with no placement, and no plain row stands beside it; breaks: a setup stopped early reads as No Mate yet and its Continue and Delete cannot be reached", () => {
  const held = placed("plain", "shop", "2026-11-01T10:02:00.000Z");
  const records = [
    ...app(
      "shop",
      "2026-10-01T00:00:00.000Z",
      [],
      [listing("b1", "plain", "2026-11-01T10:00:00.000Z", { birthId: "b1" })],
      { births: [birth("b1", "plain").value] },
    ),
    { ...held, value: { ...(held.value as object), kind: "plain", mate: null } },
  ] as ReadonlyArray<Row>;
  const members = treeOf(records).groups[0]?.members ?? [];
  expect(members.map((member) => [member.kind, member.key, member.placement === null])).toEqual([
    ["mate", "b1", true],
  ]);
});

// witness: packages/client-runtime/src/data/projections/menuTree.ts | automated: mate.automated, → automated: placement?.mate?.automated === true,
it("PJ252: A project's Mates are HQ's list in HQ's order, a Mate still being made included, and its automated Mates are members, marked by HQ's mark; breaks: an automated Mate being made reads as a person's", () => {
  const records = [
    ...app(
      "orchard",
      "2026-10-01T00:00:00.000Z",
      [],
      [
        listing("b-auto", null, "2026-10-02T00:00:00.000Z", { birthId: "b-auto", automated: true }),
        listing("theo", "theo", "2026-10-03T00:00:00.000Z"),
        listing("auto", "auto", "2026-10-04T00:00:00.000Z", { automated: true }),
      ],
    ),
    { ...birth("b-auto", null), value: { ...(birth("b-auto", null).value as object) } },
    placed("theo", "orchard", "2026-10-03T00:00:00.000Z"),
    placed("auto", "orchard", "2026-10-04T00:00:00.000Z"),
  ] as ReadonlyArray<Row>;
  const members = treeOf(records).groups[0]?.members ?? [];
  expect(
    members.flatMap((member) => (member.kind === "mate" ? [[member.key, member.automated]] : [])),
  ).toEqual([
    ["b-auto", true],
    ["theo", false],
    ["auto", true],
  ]);
});
