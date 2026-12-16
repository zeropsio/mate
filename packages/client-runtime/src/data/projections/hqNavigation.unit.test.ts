import type { ReleaseRollout } from "@t3tools/shared/hqRelease";
import { expect, it } from "vite-plus/test";

import {
  hqAppFamily,
  hqAppsScope,
  hqOrganizationScope,
  hqStatusScope,
  mateInventoryFamily,
  matePartsFamily,
  placementFamily,
  placementsScope,
} from "../families/hqNavigation.ts";
import { scopeOf } from "../families/spec.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { emptyAccount, linkKeys, type AccountState, type ScopeKey } from "../model.ts";
import { reduceAccount, type AccountInput, type Row } from "../reducer.ts";
import { readsOfState } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { liveProjects } from "../__fixtures__/account.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { boardWaits } from "./boardWaits.ts";
import { projectRelease, releaseWaits } from "./project/index.ts";
import { releaseWaitsOf } from "./project/projectRelease.ts";
import { waitingReleases } from "./project/releaseWaits.ts";
import { sameValue } from "./equal.ts";
import { hqAppChanges, hqAppMateWork, hqNavigation, hqNavigationAnswered } from "./hqNavigation.ts";
import { hqMateIdentities } from "./hqMateIdentity.ts";
import { membersScope } from "../families/organizationMembers.ts";
import { failedThenRefused } from "../../zerops/__fixtures__/failedThenRefused.ts";

const ORG = "org";
const NAV: ReadonlyArray<ScopeKey> = [
  hqOrganizationScope(ORG),
  hqStatusScope(ORG),
  hqAppsScope(ORG),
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
} as const;
const person = {
  mine: true,
  ownerUserId: null,
  waitsOnViewer: false,
  unseen: null,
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
    value: { parts: { quarantined: [] } },
  },
  {
    family: "hqApp",
    id: "shop",
    revision,
    value: {
      id: "shop",
      name: "Shop",
      contents: { empty: false, deletingProjectIds: [] },
      projectIds: ["ada", "stage"],
      births: [],
      environments: [],
      changes: [CHANGE],
      releaseOffer: null,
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

const read = apply(demanded, [
  stream(linkKeys.hq(ORG), { kind: "handshake" }),
  stream(linkKeys.hq(ORG), { kind: "baseline-committed" }),
  { kind: "delivery", via: "hq-stream", scopes: generations, reset: true, rows, removals: [] },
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

const navigation = (state: AccountState) => hqNavigation.derive(readsOfState(state), ORG);

// witness: packages/client-runtime/src/data/projections/boardWaits.ts | if (release !== undefined && rolloutFailed(release) && release.requestedBy === viewer) → if (release !== undefined && release.requestedBy === viewer)
it("PJ198: A production release HQ says failed or refused asks the requester even when it created no delivery jobs, a failed deploy followed by a refused attempt too; breaks: the Board asks about a release still on its way or live", () => {
  const withoutRequester = {
    id: "rollout",
    tag: "v1.0.0",
    state: "failed",
    endedAt: "2026-12-03T08:00:00Z",
    leftOut: [],
  } satisfies ReleaseRollout;
  const failed = { ...withoutRequester, requestedBy: "user" };
  const { state: _unsaid, ...older } = failed;
  const cases: ReadonlyArray<readonly [ReleaseRollout, boolean]> = [
    [failed, true],
    [{ ...failed, failed: failedThenRefused.failed }, true],
    [{ ...failed, state: "refused" }, true],
    [{ ...failed, requestedBy: "colleague" }, false],
    [{ ...failed, state: "rolling", endedAt: null }, false],
    [{ ...failed, state: "planned", endedAt: null }, false],
    [{ ...failed, state: "live" }, false],
    [older, false],
    [withoutRequester, false],
  ];
  for (const [release, asksReader] of cases) {
    const app = hqAppFamily.hq!.decode(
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
            jobs: [],
            release,
            birth: null,
          },
        ],
      },
      "app:shop",
    )!;
    const state = apply(read, [
      ...membershipInputs("BASIC_USER"),
      {
        kind: "delivery",
        via: "hq-stream",
        scopes: generations,
        reset: false,
        rows: [{ family: "hqApp", id: "shop", value: app, revision: { ...revision, revision: 2 } }],
        removals: [],
      },
    ]);
    expect(
      boardWaits
        .derive(readsOfState(state), ORG)
        .items.map(({ kind, appId, key }) => [kind, appId, key]),
    ).toEqual(asksReader ? [["release-failed", "shop", "release:v1.0.0"]] : []);
  }
});

// witness: packages/client-runtime/src/data/projections/project/projectRelease.ts |       : { ...UNREAD, failed, rolledOut, putLiveBy, hidden }; →       : { ...UNREAD, rolledOut, putLiveBy, hidden };
it("PJ276: A failed release reads failed to everyone who sees the project, whoever pressed it and whether or not a next release is offered; breaks: the pill hides a failed release from a colleague, or once HQ offers nothing to release", () => {
  const release = {
    id: "rollout",
    tag: "v1.0.0",
    state: "failed",
    endedAt: "2026-12-03T08:00:00Z",
    leftOut: [],
    requestedBy: "colleague",
  } satisfies ReleaseRollout;
  const app = hqAppFamily.hq!.decode(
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
          jobs: [],
          release,
          birth: null,
        },
      ],
    },
    "app:shop",
  )!;
  const state = apply(read, [
    ...membershipInputs("BASIC_USER"),
    {
      kind: "delivery",
      via: "hq-stream",
      scopes: generations,
      reset: false,
      rows: [{ family: "hqApp", id: "shop", value: app, revision: { ...revision, revision: 2 } }],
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

// witness: packages/client-runtime/src/data/families/hqNavigation.ts | const Parts = navigationRecord(partsBesideWork); → const Parts = navigationRecord(HqMateParts.fields);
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
  const app = hqAppFamily.hq!.decode(
    {
      id: "shop",
      name: "Shop",
      contents: { empty: false, deletingProjectIds: [] },
      environments: [],
      changes: [],
      releaseOffer: null,
      projectIds: ["ada", "stage"],
      births: [],
      ...(people === undefined
        ? {}
        : { mergers: { people, setBy: "owner", setAt: "2026-11-12T09:00:00.000Z" } }),
    },
    "app:shop",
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
        rows: [{ family: "hqApp", id: "shop", value: app, revision: { ...revision, revision: 2 } }],
        removals: [],
      },
    ]),
  ).structure?.apps[0];
};

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | ...(app.mergers == null ? {} : { mergers: app.mergers }), →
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

// witness: packages/client-runtime/src/data/projections/hqNavigation.ts | navigation.read === "read" || → navigation.read !== "unread" ||
it("PJ77: HQ's navigation has answered once it is read, refused, capped in its retries or told to update, never while its first read is still under way", () => {
  const reading = { read: "reading", refusal: null, capped: false, updateRequired: false } as const;
  expect(hqNavigationAnswered(reading)).toBe(false);
  expect(hqNavigationAnswered({ ...reading, read: "unread" })).toBe(false);
  expect(hqNavigationAnswered({ ...reading, read: "read" })).toBe(true);
  expect(hqNavigationAnswered({ ...reading, refusal: "HQ refused" })).toBe(true);
  expect(hqNavigationAnswered({ ...reading, capped: true })).toBe(true);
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
            family: "hqApp",
            id: "shop",
            revision: { ...revision, revision: 2 },
            value: {
              id: "shop",
              name: "Shop",
              contents: { empty: false, deletingProjectIds: ["stage", "gone"] },
              projectIds: ["ada", "stage", "prod"],
              births: [],
              environments: [],
              changes: [],
              releaseOffer: null,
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
    const app = hqAppFamily.hq!.decode(
      {
        id: "shop",
        name: "Shop",
        contents: { empty: false, deletingProjectIds: [] },
        environments: [],
        changes: [],
        releaseOffer: null,
        projectIds: projects.map(([id]) => id),
        births: [],
      },
      "app:shop",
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
            { family: "hqApp", id: "shop", value: app, revision: next },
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
                ...(offered ? { offers: ["set_up_mate"] } : {}),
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
    family: "hqApp" as const,
    id,
    revision: { ...revision, revision: 2 },
    value: hqAppFamily.hq!.decode(
      {
        id,
        name: id,
        createdAt: "2026-11-01T00:00:00.000Z",
        contents: { empty: false, deletingProjectIds: [] },
        environments: [],
        changes,
        releaseOffer: null,
        projectIds: [],
        births: [],
      },
      `app:${id}`,
    )!,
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
it("PJ370: A Put it live that runs names its maker as the one releasing to everyone who sees the project, and one stopped or ended at its review names nobody; breaks: the release sheet says a role releases while a named person puts the project live, or still names them after it stopped", () => {
  const putLive = (extra: Record<string, unknown>) =>
    hqAppFamily.hq!.decode(
      {
        id: "shop",
        name: "Shop",
        asks: {},
        environments: [],
        operation: {
          id: "op",
          kind: "put_live",
          phase: "project_created",
          at: "2026-12-09T23:34:36.923Z",
          acceptedAt: "2026-12-09T23:34:36.400Z",
          madeBy: "karel",
          ...extra,
        },
      },
      "app:shop",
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
            rows: [{ family: "hqApp", id: "shop", value, revision: { ...revision, revision: 2 } }],
            removals: [],
          },
        ]),
      ),
      { orgId: ORG, appId: "shop" },
    ).putLiveBy;
  expect(of(putLive({}))).toBe("karel");
  expect(of(putLive({ needs: "release_review" }))).toBeNull();
  expect(
    of(
      putLive({
        failure: { code: "token_expired", step: "key", origin: "hq", at: "2026-12-09T23:35:00Z" },
      }),
    ),
  ).toBeNull();
});

/**
 * An application before its first production, its first release carrying `changeCount`, under
 * HQ's Put it live verdict, with production's setup file as its detail says it, if read.
 */
const firstReleaseState = (
  changeCount: number,
  putLive: { allow: boolean; reason?: string; code?: string },
  production?: "present" | "absent",
) => {
  const app = hqAppFamily.hq!.decode(
    {
      id: "shop",
      name: "Shop",
      asks: {},
      environments: [],
      releaseOffer: {
        head: "1234567890123456789012345678901234567890",
        suggestion: "v0.1.0",
        summary: { subjects: [], changeCount, total: changeCount, more: 0, atLeast: false },
        gate: {
          allow: false,
          reason: "There is no production to release to.",
          code: "first-setup",
        },
        inFlight: null,
      },
      putLive,
    },
    "app:shop",
  )!;
  const tier = (state: "present" | "absent") =>
    state === "present"
      ? { state, importYaml: "services:\n  - hostname: app\n", mainHead: "a".repeat(40) }
      : { state };
  const recipe = (name: string, state: "present" | "absent"): Row =>
    ({
      family: "hqAppDetail",
      id: `shop/recipe:${name}`,
      revision,
      value: { kind: "recipe", value: tier(state) },
    }) as Row;
  return readsOfState(
    apply(read, [
      ...membershipInputs("BASIC_USER"),
      // Zerops lists the organization's projects: none yet, so HQ's offers are decided.
      ...liveProjects(ORG, []),
      {
        kind: "delivery",
        via: "hq-stream",
        scopes: generations,
        reset: false,
        rows: [{ family: "hqApp", id: "shop", value: app, revision: { ...revision, revision: 2 } }],
        removals: [],
      },
      ...(production === undefined
        ? []
        : [
            stream(hqAppDetailScope(ORG, "shop"), { kind: "demand", demanded: true }),
            stream(hqAppDetailScope(ORG, "shop"), { kind: "attempt" }),
            stream(hqAppDetailScope(ORG, "shop"), { kind: "handshake" }),
            {
              kind: "delivery" as const,
              via: "hq-stream" as const,
              scopes: [{ scope: hqAppDetailScope(ORG, "shop"), generation: 1 }],
              reset: false,
              rows: [recipe("stage", "present"), recipe("production", production)],
              removals: [],
            },
          ]),
    ]),
  );
};

// witness: packages/client-runtime/src/data/projections/project/projectRelease.ts |   return release.firstProduction && release.putLiveBy === null →   return release.firstProduction && release.putLiveBy === null && release.count > 0
it("PJ-FIRST-RELEASE-WAITS: Before a first production, its first release waits while no Put it live runs, said as one for its first production, though the offer counts none of its changes (merged outside production's setup); breaks: the menu says nothing while a merged change waits for the first production", () => {
  const waits = (changeCount: number) =>
    releaseWaitsOf(
      projectRelease.derive(firstReleaseState(changeCount, { allow: true }), {
        orgId: ORG,
        appId: "shop",
      }),
    );
  expect([waits(1), waits(0)]).toEqual([
    { count: 1, first: true },
    { count: 0, first: true },
  ]);
});

// witness: packages/client-runtime/src/data/projections/project/releaseWaits.ts |           ? firstReleaseWaits(waits, productionOfferOf(read, orgId, appId)) →           ? waits
it("PJ-FIRST-RELEASE-OFFERED: The menu's mark tells a first release only where the doors offer the reader Put it live, never where HQ refuses them, nothing is merged, or production's setup file is unread or absent, and holds the application's detail that says it while the release waits; breaks: the menu says Ready for the first production and its press opens a sheet that offers nothing", () => {
  const allowed = { allow: true };
  const mark = (state: ReturnType<typeof firstReleaseState>) => releaseWaits.derive(state, ORG);
  expect(mark(firstReleaseState(1, allowed, "present"))).toEqual([
    ["shop", { count: 1, first: true }],
  ]);
  const nothing = {
    allow: false,
    reason: "Nothing is merged to put live yet.",
    code: "nothing_merged",
  };
  const refused = {
    allow: false,
    reason: "Only the people who may merge this project's changes put it live.",
    code: "not_app_merger",
  };
  expect(
    [
      firstReleaseState(1, allowed),
      firstReleaseState(1, allowed, "absent"),
      firstReleaseState(0, nothing, "present"),
      firstReleaseState(1, refused, "present"),
    ].map(mark),
  ).toEqual([[], [], [], []]);
  expect(waitingReleases.demand?.(firstReleaseState(1, allowed), ORG)).toEqual([
    { family: "hqAppDetail", ownerId: "shop" },
  ]);
});
