import {
  type ConversationRow,
  EnvironmentId,
  MATE_ATTENTION_IDS_MAX,
  ThreadId,
  TurnId,
  ZeropsUserId,
} from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import type { HqNavigationAppReleases, HqReleaseRequest, HqWait } from "@t3tools/shared/hqStream";
import { Schema } from "effect";
import { AtomRegistry } from "effect/reactivity";
import { expect, it, onTestFinished } from "vite-plus/test";

import {
  changeDetailLiteral,
  cutoverPreviewBuild,
  failedDraftTold,
  navigationStandingLiteral,
  standingLiterals,
} from "../../zerops/standingLiterals.ts";
import { mateBar } from "../../zerops/mateBar.ts";
import { currentWorkLine } from "../../zerops/mateLine.ts";
import { namedWorkRow, workStep } from "../../zerops/work/workStep.ts";
import { handDecline } from "@t3tools/shared/__fixtures__/changeOffers";
import {
  HqNavigationMate,
  HqNavigationOrgWaits,
  readHqMateSummary,
} from "@t3tools/shared/hqStream";
import { liveProjects } from "../__fixtures__/account.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { seedMembers } from "../__fixtures__/hqProjectPeople.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { engineRowsScope, engineFactId } from "../families/mateEngine.ts";
import { engineRow } from "../__fixtures__/mateEngine.ts";
import {
  hqAppChangesScope,
  hqAppReleasesScope,
  hqAppsScope,
  hqAppWaitsScope,
  hqOrgWaitsScope,
  mateInventoryFamily,
  matePartsScope,
  placementsScope,
  type HqAppChangesValue,
  type HqAppValue,
} from "../families/hqNavigation.ts";
import { scopeOf } from "../families/spec.ts";
import type { ScopeKey } from "../model.ts";
import type { Row } from "../reducer.ts";
import { crewFeedDelivery } from "../__fixtures__/mateCrew.ts";
import { crewSnapshotFixture } from "../../zerops/crew/testing/fixtures.ts";
import { makeAccountStore, readsOfState, type AccountStore, type Projection } from "../store.ts";
import { changeWaitsOnYou, crewWaits, appNeedsYou, needsYou, releaseWait } from "./viewer/index.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { mateTurnsAtWork } from "./work/atWork.ts";
import { appsChangesNamed, draftMark, draftMarks, mateWorkMarks } from "./work/index.ts";

const orgId = "org";
const appId = "shop";
/** The application's Draft `number`, as a run names one. */
const d = (number: number) => ({ appId, number });
const projectId = "wren";
const at = "2026-12-03T08:00:00Z";
const viewer = ZeropsUserId.make("user");
const colleague = ZeropsUserId.make("colleague");
const presence = { online: true, since: at, overview: "live" } as const;
const main = ThreadId.make("main");
const revision = { kind: "hq", incarnation: "test", revision: 1 } as const;

function account() {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  onTestFinished(() => {
    store.close();
    registry.dispose();
  });
  const waits = store.data.project(needsYou, orgId);
  return { store, read: () => registry.get(waits), registry };
}

function baseline(store: AccountStore, scope: ScopeKey, rows: ReadonlyArray<Row>) {
  for (const event of [
    { kind: "demand", demanded: true },
    { kind: "attempt" },
    { kind: "handshake" },
  ] as const)
    store.dispatch({ kind: "stream", key: scope, event, now: 0 });
  store.dispatch({
    kind: "baseline-commit",
    scope,
    generation: store.state().streams.get(scope)?.generation ?? 0,
    via: "hq-stream",
    members: rows.map(({ id }) => id),
    rows,
  });
  store.dispatch({ kind: "stream", key: scope, event: { kind: "baseline-committed" }, now: 0 });
}

let waitsRevision = 100;
/** What HQ says waits for the reader in the application, over what it said before. */
function waits(store: AccountStore, rows: ReadonlyArray<HqWait>) {
  baseline(store, hqAppWaitsScope(orgId), [
    {
      family: "hqAppWaits",
      id: appId,
      revision: { ...revision, incarnation: "seed", revision: ++waitsRevision },
      value: { id: appId, rows },
    },
  ]);
}

function app(
  store: AccountStore,
  { changes, asks, ...input }: Partial<HqAppValue> & Omit<HqAppChangesValue, "id">,
  rows: ReadonlyArray<HqWait> = [],
) {
  waits(store, rows);
  baseline(store, hqAppsScope(orgId), [
    { family: "hqApp", id: appId, revision, value: { id: appId, ...input } },
  ]);
  baseline(store, hqAppChangesScope(orgId), [
    {
      family: "hqAppChanges",
      id: appId,
      revision,
      value: {
        id: appId,
        ...(changes === undefined ? {} : { changes }),
        ...(asks === undefined ? {} : { asks }),
      },
    },
  ]);
}

const person = {
  entry: "operates",
  mine: true,
  ownerUserId: viewer,
  unseen: null,
  waitsOnViewer: true,
} as const;

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | ...(row.repo === undefined ? {} : { repo: row.repo }), →
it("PJ204: Needs you lists exactly the work HQ's rows name, each with the title and Mate navigation says, and not a change HQ's rows leave out though navigation still says it asks; breaks: a tab that heard an ask counts one more than the next one, or than HQ", () => {
  const { store, read } = account();
  const change = (number: number, title: string) =>
    ({
      repos: [{ repo: "api", hasHead: true }],
      number,
      title,
      mateProjectId: projectId,
      state: "open",
      standing: { draft: { kind: "ready" }, change: null },
      asks: true,
      may: ["review", "accept"],
      next: { move: "accept", who: [viewer] },
      updatedAt: at,
      open: null,
    }) as const;
  const ask = { kind: "accept", since: at } as const;
  app(
    store,
    {
      asks: { "c:1": { ...ask, title: "Its task's title" }, "c:2": ask, "c:3": ask },
      changes: [change(1, "Checkout"), change(2, "Footer"), change(3, "Logo")],
    },
    [
      { kind: "work", key: "c:1", need: "accept", since: at },
      { kind: "work", key: "c:3", need: "reconnect", since: at, repo: "api" },
    ],
  );
  const items = [
    {
      kind: "work",
      appId,
      projectId,
      sourceKey: "c:1",
      ask,
      title: "Its task's title",
      draft: true,
    },
    {
      kind: "work",
      appId,
      projectId,
      sourceKey: "c:3",
      ask: { kind: "reconnect", since: at },
      title: "Logo",
      repo: "api",
      draft: true,
    },
  ];
  expect(read()).toEqual({
    items,
    countStanding: "unread",
    count: null,
    byMate: { [projectId]: { items, count: 2, changes: [1, 3] } },
    releases: [],
  });
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | if (read.fact("hqAppWaits", appId).kind !== "known") return "unread"; → if (false) return "unread";
it("PJ-WAITSUNREAD: What waits is not known until HQ said it of every application the reader opens; breaks: the number counts up while the page loads, or an HQ that says no rows reads as nothing waits", () => {
  const { store, read } = account();
  for (const scope of [
    placementsScope(orgId),
    matePartsScope(orgId),
    hqAppChangesScope(orgId),
    hqAppReleasesScope(orgId),
  ])
    baseline(store, scope, []);
  baseline(store, hqAppsScope(orgId), [
    { family: "hqApp", id: appId, revision, value: { id: appId } },
  ]);
  expect(read().count).toBeNull();
  baseline(store, hqAppWaitsScope(orgId), []);
  expect(read().count).toBeNull();
  waits(store, []);
  expect(read().count).toBe(0);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | if (!isAsk(row.need) || row.since === undefined) return null; → if (row.since === undefined) return null;
it("PJ-WAITSLATER: A row of a kind or a need this build does not know leaves the others; breaks: one row HQ added later empties Needs you", () => {
  const { store, read } = account();
  app(store, {}, [
    { kind: "later", key: "x" },
    { kind: "work", key: "c:8", need: "later", since: at },
    { kind: "work", key: "c:9", need: "accept", since: at },
  ]);
  expect(read().items.map(({ sourceKey }) => sourceKey)).toEqual(["c:9"]);
});

/** A question of a task a schedule made, which has a change already. */
const LINKED = {
  key: "c:7",
  ask: { kind: "answer", since: at, task: "nightly", basis: "asked-1" },
} as const;
const ofApp = ({ store, registry }: ReturnType<typeof account>) => {
  const view = store.data.project(appNeedsYou, { orgId, appId });
  return () => registry.get(view);
};

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | ? [[task, { at: item.ask.since, basis: item.basis }]] → ? [[item.sourceKey, { at: item.ask.since, basis: item.basis }]]
it("PJ-SOURCECOUNT: The question of a scheduled task that has a change is one row for whom HQ asks, about the task and at its Work; breaks: it counts twice, once as the task and once as its change, or its row opens the change, where nothing is answered", () => {
  const made = account();
  app(made.store, { asks: { [LINKED.key]: LINKED.ask } }, [
    { kind: "work", key: LINKED.key, need: "answer", since: at },
  ]);
  const { items, tasks, questions } = ofApp(made)();
  expect({ keys: items.map(({ sourceKey }) => sourceKey), tasks, questions }).toEqual({
    keys: ["c:7"],
    tasks: ["nightly"],
    questions: { nightly: { at, basis: "asked-1" } },
  });
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | const rows = waits.value.rows ?? []; → const rows = waits.value.rows?.length ? waits.value.rows : Object.entries(knownAppChanges(read, appId)?.asks ?? {}).map(([key, ask]) => ({ kind: "work", key, need: ask.kind, since: ask.since }));
it("PJ-SOURCEADOPT: Once HQ moves a scheduled task's question to a new maker, the former one's open list lets it go, and gets it back when HQ asks them again; breaks: the former maker is still asked", () => {
  const made = account();
  const row = { kind: "work", key: LINKED.key, need: "answer", since: at } as const;
  app(made.store, { asks: { [LINKED.key]: LINKED.ask } }, [row]);
  const read = ofApp(made);
  const asked = () => read().tasks;
  expect(asked()).toEqual(["nightly"]);
  waits(made.store, []);
  expect(asked()).toEqual([]);
  waits(made.store, [row]);
  expect(asked()).toEqual(["nightly"]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | turnId: question?.turnId ?? null, → turnId: null,
it("PJ206: Needs you lists each keyed conversation question even when Mate reports a longer waiting count", () => {
  const { store, read } = account();
  const turn = TurnId.make("asked");
  const others = Array.from({ length: MATE_ATTENTION_IDS_MAX - 1 }, (_, index) =>
    ThreadId.make(`chat-${index + 2}`),
  );
  seedHqNavigation(store, orgId, {
    person,
    mates: { [projectId]: { presence } },
    waits: {
      [projectId]: [
        { kind: "mate", key: main, need: "approval" },
        ...others.map((key) => ({ kind: "mate", key, need: "input" })),
      ],
    },
    attention: {
      [projectId]: {
        source: {
          environmentId: EnvironmentId.make("env"),
          epoch: 1,
          incarnation: "mate",
          revision: 1,
        },
        mainThreadId: main,
        lastThreadId: main,
        working: 0,
        waiting: MATE_ATTENTION_IDS_MAX + 1,
        results: [],
        questions: [
          { threadId: main, kind: "approval", turnId: turn },
          ...others.map((threadId) => ({ threadId, kind: "input" as const, turnId: null })),
        ],
        truncated: true,
      },
    },
  });
  const { count, items, byMate } = read();
  expect(count).toBe(MATE_ATTENTION_IDS_MAX);
  expect(items.map(({ sourceKey }) => sourceKey)).toEqual([main, ...others]);
  expect(items[0]).toEqual({
    kind: "mate",
    projectId,
    sourceKey: main,
    question: "approval",
    turnId: turn,
  });
  expect(byMate[projectId]).toEqual({ items, count, changes: [] });
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | crewNameKey("ready", → crewNameKey("chat",
it("PJ207: Needs you shows the crew question and the ready task once each", () => {
  const { store, read } = account();
  const mate: MateLiveView = {
    presence,
    crew: {
      status: "applied",
      personLands: true,
      crewmates: [
        {
          handle: "lead",
          displayName: "Lead",
          tint: "slate",
          lead: true,
          threadId: main,
          threadKind: "input",
          loginKey: null,
        },
      ],
      attention: [
        { id: "question", kind: "question", handle: "lead" },
        { id: "ready:piece", kind: "ready-to-land", handle: "lead" },
      ],
      readyTasks: [{ id: "piece", owner: "lead" }],
    },
  };
  seedHqNavigation(store, orgId, {
    person,
    mates: { [projectId]: mate },
    waits: {
      [projectId]: [
        { kind: "crew", key: "question", need: "attention" },
        { kind: "crew", key: "piece", need: "ready" },
      ],
    },
  });
  const items = [
    {
      kind: "crew",
      projectId,
      sourceKey: "question",
      handle: "lead",
      name: "Lead",
      need: "attention",
      code: "question",
    },
    { kind: "crew", projectId, sourceKey: "piece", handle: "lead", name: "Lead", need: "ready" },
  ];
  expect(read()).toEqual({
    items,
    countStanding: "live",
    count: 2,
    byMate: { [projectId]: { items, count: 2, changes: [] } },
    releases: [],
  });
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts |       if (mate?.presence.overview === "live") heard[projectId] = []; →       if (mate?.presence.overview === "live" && mate.crew?.status === "applied" && mate.crew.crews !== undefined) heard[projectId] = [];
it("PJ-CREWATREST: A crew's ask is the bell's while its Mate's word is of now, though none of its crews has a run on, and a Mate whose word is not of now has none known; breaks: a stopped run's piece or a builder's question outside a run stays silent, then rings with every other old ask once a run starts", () => {
  const { store, registry } = account();
  const crew = {
    status: "applied",
    personLands: true,
    crewmates: [
      {
        handle: "lead",
        displayName: "Lead",
        tint: "slate",
        lead: true,
        threadId: main,
        threadKind: "idle",
        loginKey: null,
      },
    ],
    attention: [{ id: "question", kind: "question", handle: "lead" }],
    readyTasks: [],
  } as const;
  const mates: Readonly<Record<string, MateLiveView>> = {
    [projectId]: { presence, crew },
    kite: { presence: { ...presence, overview: "stored" }, crew },
  };
  const question = { kind: "crew", key: "question", need: "attention" };
  seedHqNavigation(store, orgId, {
    person,
    mates,
    waits: { [projectId]: [question], kite: [question] },
  });
  expect(registry.get(store.data.project(crewWaits, orgId))).toEqual({
    [projectId]: [
      {
        kind: "crew",
        projectId,
        sourceKey: "question",
        handle: "lead",
        name: "Lead",
        need: "attention",
        code: "question",
      },
    ],
  });
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |     ...digest.readyTasks.map(({ id, owner, title }) => ({ →     ...(digest.personLands ? digest.readyTasks : []).map(({ id, owner, title }) => ({
it("PJ-READYEACH: Needs you lists each finished piece the Mate sends as waiting on the person, whatever the landing of the run of the crew it shows; breaks: a piece another crew's stopped run left, or one its lead did not take, waits on the person while Needs you and the bell say nothing", () => {
  const { store, read } = account();
  const mate: MateLiveView = {
    presence,
    crew: {
      status: "applied",
      personLands: false,
      crewmates: [
        {
          handle: "lead",
          displayName: "Lead",
          tint: "slate",
          lead: true,
          threadId: main,
          threadKind: "idle",
          loginKey: null,
        },
      ],
      attention: [{ id: "ready-to-land:piece", kind: "ready-to-land", handle: "lead" }],
      readyTasks: [{ id: "piece", owner: "lead" }],
    },
  };
  seedHqNavigation(store, orgId, {
    person,
    mates: { [projectId]: mate },
    waits: { [projectId]: [{ kind: "crew", key: "piece", need: "ready", mate: projectId }] },
  });
  expect(read().items).toEqual([
    { kind: "crew", projectId, sourceKey: "piece", handle: "lead", name: "Lead", need: "ready" },
  ]);
});

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | const key = kind === "ready-to-land" ? task : id; → const key = id;
it("PJ-CREWKEYS: Needs you names a finished piece and a chat of any crew and says which crew each is of, two chats where one crewmate sits in two crews; breaks: the row reads Crew, or a press on it opens the first crew", () => {
  const { store, read } = account();
  const wait = { handle: "builder", crew: "second", since: at };
  const mate: MateLiveView = {
    presence,
    crew: {
      status: "applied",
      personLands: false,
      crewmates: [
        {
          handle: "lead",
          displayName: "Lead",
          tint: "slate",
          lead: true,
          threadId: main,
          threadKind: "idle",
          loginKey: null,
        },
        {
          handle: "builder",
          displayName: "Builder",
          tint: "sky",
          lead: false,
          threadId: null,
          threadKind: "input",
          loginKey: null,
          turnId: TurnId.make("turn"),
        },
      ],
      attention: [],
      readyTasks: [],
      waits: [
        {
          ...wait,
          id: "second/ready-to-land:piece",
          kind: "ready-to-land",
          task: "second/piece",
          title: "Sort by date",
        },
        { ...wait, id: "builder", crew: "main", kind: "chat" },
        { ...wait, id: "second/builder", kind: "chat" },
      ],
    },
  };
  seedHqNavigation(store, orgId, {
    person,
    mates: { [projectId]: mate },
    waits: {
      [projectId]: [
        { kind: "crew", key: "second/piece", need: "ready" },
        { kind: "crew", key: "builder", need: "chat" },
        { kind: "crew", key: "second/builder", need: "chat" },
      ],
    },
  });
  const base = { kind: "crew", projectId, name: "Builder", handle: "builder" };
  expect(read().items).toEqual([
    { ...base, sourceKey: "second/piece", crewId: "second", need: "ready", title: "Sort by date" },
    { ...base, sourceKey: "builder", crewId: "main", need: "chat", turnId: "turn" },
    { ...base, sourceKey: "second/builder", crewId: "second", need: "chat" },
  ]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | row.need === "first-sign-in" || row.need === "sign-in-again" → row.need === "first-sign-in"
it("PJ208: Needs you lists a Mate's sign-in as HQ's rows ask it, on its application's value or on its own, and none while they ask none; breaks: a sign-in only a colleague can do counts for the reader", () => {
  const { store, read } = account();
  const row = (need: string) => ({ kind: "sign-in", key: projectId, need, mate: projectId });
  app(store, {}, [row("sign-in-again")]);
  const item = { kind: "sign-in", projectId, sourceKey: projectId };
  expect(read().items).toEqual([{ ...item, need: "sign-in-again" }]);
  waits(store, []);
  expect(read()).toEqual({
    items: [],
    countStanding: "unread",
    count: null,
    byMate: {},
    releases: [],
  });
  const alone = account();
  seedHqNavigation(alone.store, orgId, {
    mates: { [projectId]: { presence } },
    waits: { [projectId]: [row("first-sign-in")] },
  });
  expect(alone.read().items).toEqual([{ ...item, need: "first-sign-in" }]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | tag: row.key.slice("release:".length), → tag: row.key,
it("PJ209: Needs you lists a release that failed, by its tag, once HQ's rows say so", () => {
  const { store, read } = account();
  app(store, {}, [{ kind: "release-failed", key: "release:v1.0.0" }]);
  expect(read()).toEqual({
    countStanding: "unread",
    count: null,
    byMate: {},
    releases: [appId],
    items: [{ kind: "release-failed", appId, sourceKey: "release:v1.0.0", tag: "v1.0.0" }],
  });
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | item.kind === "release-asked" || → "appId" in item ||
it("PJ-RELEASESWAITING: An application's release waits on the reader while Needs you lists that somebody asked for it or that it failed, and for no other ask; breaks: the menu shows a ready release nobody asked for in the orange of what waits for the reader", () => {
  const { store, read } = account();
  const releases = (...rows: ReadonlyArray<HqWait>) => {
    app(store, { asks: { "c:1": { kind: "accept", since: at, title: "Checkout" } } }, rows);
    return read().releases;
  };
  const work = { kind: "work", key: "c:1", need: "accept", since: at };
  expect([
    releases(),
    releases(work),
    releases(work, { kind: "release-asked", key: "release", since: at }),
    releases({ kind: "release-failed", key: "release:v1.0.0" }),
  ]).toEqual([[], [], [appId], [appId]]);
  releases(work);
  expect(read().items).toHaveLength(1);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | ask?.kind === row.need && ask.decline → false
it("PJ-ASKDECLINE: An ask that can be declined keeps its Not now in Needs you; breaks: a merge somebody asked for cannot be put off from the place that lists it", () => {
  const { store, read } = account();
  const ask = handDecline("asked-again");
  app(store, { asks: { "c:1": ask } }, [{ kind: "work", key: "c:1", need: "merge", since: at }]);
  expect(read().items).toMatchObject([{ ask: { kind: "merge", decline: ask.decline } }]);
});

const unknownRelease = { kind: "release-unknown", key: "release:v1.0.0" };

function releaseAccount() {
  const { store, registry, read } = account();
  const wait = store.data.project(releaseWait, { orgId, appId });
  seedHqNavigation(store, orgId, {
    structure: { apps: [{ id: appId, name: "Shop", projects: [] }], ungrouped: [] },
    waits: { [appId]: [unknownRelease] },
  });
  return { store, read, release: () => registry.get(wait) };
}

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | item.kind === "release-unknown" || →
it("PJ-NY-RELEASE-UNKNOWN: An unknown end counts once and opens its release", () => {
  const { read, release } = releaseAccount();
  expect(read().count).toBe(1);
  expect(release()).toBe("waits");
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | kind: row.kind, → kind: "release-failed",
it("PJ-NY-RELEASE-CHANGED: A corrected end replaces the same wait", () => {
  const { store, read, release } = releaseAccount();
  const key = unknownRelease.key;
  expect(read().count).toBe(1);
  waits(store, [{ kind: "release-failed", key }]);
  expect(read()).toMatchObject({
    count: 1,
    items: [{ kind: "release-failed", appId, sourceKey: key, tag: "v1.0.0" }],
  });
  waits(store, [unknownRelease]);
  expect(read().items).toEqual([{ kind: "release-unknown", appId, sourceKey: key, tag: "v1.0.0" }]);
  waits(store, []);
  expect(read()).toMatchObject({ count: 0, items: [] });
  expect(release()).toBe("none");
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts |     items.sort(newestFirst); →     items.sort((left, right) => newestFirst(right, left));
it("PJ216: Needs you lists what waits newest first, by when each began to ask; breaks: a Mate's oldest Draft leads its rows while the pill leads with its newest", () => {
  const { store, read } = account();
  const row = (key: string, need: string, time: string) =>
    ({ kind: "work", key, need, since: `2026-12-03T${time}:00Z` }) as const;
  app(store, {}, [
    row("c:1", "accept", "08:00"),
    row("c:2", "merge", "09:00"),
    row("t:label", "answer", "08:30"),
  ]);
  expect(read().items.map(({ sourceKey }) => sourceKey)).toEqual(["c:2", "t:label", "c:1"]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | projectId: row.mate ?? told?.mateProjectId ?? null, → projectId: row.mate ?? null,
it("PJ233: Needs you lists a waiting change that no ask names a Mate for with its Mate from navigation's change; breaks: the change waits in the count but on no Mate's row, card or conversation", () => {
  const { store, read } = account();
  const ask = { kind: "reconnect", since: at } as const;
  app(
    store,
    {
      asks: { "c:1": ask },
      changes: [
        {
          repos: [{ repo: "api", hasHead: true }],
          number: 1,
          title: "Faster checkout",
          mateProjectId: projectId,
          state: "open",
          standing: { draft: { kind: "ready" }, change: null },
          asks: true,
          may: ["review", "accept"],
          updatedAt: at,
          open: null,
        },
      ],
    },
    [{ kind: "work", key: "c:1", need: "reconnect", since: at, repo: "api" }],
  );
  const item = {
    kind: "work",
    appId,
    projectId,
    sourceKey: "c:1",
    ask,
    title: "Faster checkout",
    repo: "api",
    draft: true,
  };
  expect(read().items).toEqual([item]);
  expect(read().byMate[projectId]).toEqual({ items: [item], count: 1, changes: [1] });
});

/**
 * Wren's Drafts #3 and #4, each asking the reader for its Accept, and its main conversation's row,
 * which `turn` sets; none of its records held. HQ's rows ask both all along: `waits` moves them.
 */
function wrenAsks({ detail = true } = {}) {
  const { store, read } = account();
  const environmentId = EnvironmentId.make("wren-environment");
  const seed = (conversations?: MateLiveView["conversations"]) =>
    seedHqNavigation(store, orgId, {
      structure: {
        apps: [
          {
            id: appId,
            name: "Shop",
            projects: [{ projectId, name: "Wren", kind: "mate", mate: { face: "wren" } }],
          },
        ],
        ungrouped: [],
      },
      mates: {
        [projectId]: {
          presence,
          identity: {
            environmentId,
            serverVersion: "0.16.400",
            signIn: "not-needed",
            runsWithoutSignIn: false,
          },
          ...(conversations === undefined ? {} : { conversations }),
        },
      },
      person,
      waits: { [appId]: [row(3), row(4)] },
    });
  const row = (number: number): HqWait => ({
    kind: "work",
    key: `c:${String(number)}`,
    need: "accept",
    since: at,
    mate: projectId,
  });
  seed();
  const ask = { kind: "accept", since: at } as const;
  const draft = (number: number) => {
    // Navigation's record of a change carries no Work verdict: only the application's detail does.
    const { work, ...listed } = navigationStandingLiteral(
      number,
      `Draft ${String(number)}`,
      standingLiterals.ready,
    );
    return {
      ...listed,
      ...(detail ? { work } : {}),
      repos: [{ repo: "api", hasHead: true }],
      mateProjectId: projectId,
      updatedAt: at,
    };
  };
  const changes: HqAppChangesValue["changes"] = [draft(3), draft(4)];
  const scopes = [hqAppChangesScope(orgId)].map((scope) => ({
    scope,
    generation: store.state().streams.get(scope)?.generation ?? 0,
  }));
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes,
    reset: false,
    removals: [],
    rows: [
      {
        family: "hqAppChanges",
        id: appId,
        revision: { ...revision, incarnation: "seed", revision: 9 },
        value: {
          id: appId,
          changes,
          asks: { "c:3": ask, "c:4": ask },
        },
      },
    ],
  });
  const turn = (state: ConversationRow["state"], seq: number, pause?: ConversationRow["pause"]) =>
    store.dispatch({
      kind: "delivery",
      via: "mate-direct",
      scopes: [
        {
          scope: engineRowsScope(environmentId),
          generation: store.state().streams.get(engineRowsScope(environmentId))?.generation ?? 0,
        },
      ],
      reset: false,
      removals: [],
      rows: [
        {
          family: "mateEngineRow",
          id: engineFactId(environmentId, main),
          value: {
            ...engineRow(environmentId, main, { state, ...(pause === undefined ? {} : { pause }) }),
            environmentId,
          },
          revision: { kind: "mate-conversation", environmentId, epoch: 1, seq },
        },
      ],
    });
  /** Wren's own link: a page holds it and it is live, it was cut, or no page holds it any more. */
  const link = (now: "live" | "cut" | "let go") => {
    for (const event of {
      live: [
        { kind: "demand", demanded: true },
        { kind: "attempt" },
        { kind: "handshake" },
        { kind: "baseline-committed" },
      ],
      cut: [{ kind: "parent-lost" }],
      "let go": [{ kind: "demand", demanded: false }],
    }[now] as ReadonlyArray<StreamEvent>)
      store.dispatch({ kind: "stream", key: engineRowsScope(environmentId), event, now: 0 });
  };
  /** HQ's relay of Wren's main conversation's row, as navigation carries it off its own link. */
  const relay = (state: ConversationRow["state"]) => {
    const { conversationId, activeRunId, latestRun, subject, snippet, at, askedAt } = engineRow(
      environmentId,
      main,
      { state },
    );
    seed([
      {
        conversationId,
        agent: null,
        state,
        activeRunId,
        latestRun,
        subject,
        snippet,
        at,
        askedAt,
      },
    ]);
  };
  /** HQ's report of Wren's copies: the main conversation's copy bound to each Draft named. */
  const copies = (numbers: ReadonlyArray<number>, revision: number) => {
    const scope = scopeOf(mateInventoryFamily, orgId);
    const inventory = mateInventoryFamily.hq!.decode(
      {
        inventoryWork: {
          at,
          lines: numbers.map((change) => ({
            repo: "api",
            host: "apidev",
            branch: `mate/draft-${String(change)}`,
            head: "abc1234",
            kind: "lease",
            unsaved: 0,
            unpushed: 0,
            holder: { conversationId: main },
            at,
            change,
          })),
        },
      },
      `mate:${projectId}`,
    );
    store.dispatch({
      kind: "delivery",
      via: "hq-stream",
      scopes: [{ scope, generation: store.state().streams.get(scope)?.generation ?? 0 }],
      reset: false,
      removals: [],
      rows: [
        {
          family: "mateInventory",
          id: projectId,
          revision: { kind: "hq", incarnation: "seed", revision },
          value: inventory!,
        },
      ],
    });
  };
  const waiting = () => read().items.map(({ sourceKey }) => sourceKey);
  /** What each conversation at work works on and holds, as every Draft's card and sheet read it. */
  const atWork = (directOnly = false) =>
    mateTurnsAtWork(
      readsOfState(store.state()),
      { orgId, appId, mateProjectId: projectId },
      directOnly,
    ).map(({ known, held }) => ({
      known: known.map((draft) => draft.number),
      held: held.map((draft) => draft.number),
    }));
  /** The word each Draft's mark carries, and whether its Mate is at work on it. */
  const marks = () =>
    [3, 4].map((number) => {
      const mark = readsOfState(store.state()).derived(draftMark, { orgId, appId, number });
      return { number, word: mark?.word, now: mark?.named?.status.display?.word };
    });
  /** The Drafts whose card a turn at work does not hold: a press on it reaches the reader now. */
  const free = () =>
    marks().flatMap(({ number, now }) => (now?.startsWith("ready-") ? [] : [number]));
  /** Which Drafts' cards wear the reader's mark on their stop (`changeWaitsOnYou`). */
  const cardWaits = () =>
    [3, 4].filter((number) =>
      readsOfState(store.state()).derived(changeWaitsOnYou, { orgId, appId, number }),
    );
  link("live");
  return {
    turn,
    link,
    relay,
    copies,
    waiting,
    waits: (...numbers: ReadonlyArray<number>) => waits(store, numbers.map(row)),
    atWork,
    marks,
    free,
    cardWaits,
  };
}

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | const rows = waits.value.rows ?? []; → const rows = read.fact("mateEngineRow", encodeURIComponent('["wren-environment","main"]')).kind !== "known" ? (waits.value.rows ?? []) : [];
it("PJ307: Needs you counts what HQ's rows name whatever this tab hears of the Mate: a Draft whose copy a running conversation holds, one a running turn or a paused one is about, and one whose turn finished all stay until HQ moves its row, with the application's detail read and without it; breaks: the tab beside a Mate at work counts another number than the tab next to it", () => {
  for (const detail of [true, false]) {
    const { turn, copies, waiting, waits } = wrenAsks({ detail });
    const working = { kind: "working", since: 0, waitsOnHelpers: false } as const;
    copies([3], 1);
    turn(working, 1);
    expect(waiting(), "its copy held").toEqual(["c:3", "c:4"]);
    turn({ ...working, about: [d(3)] }, 2);
    expect(waiting(), "running").toEqual(["c:3", "c:4"]);
    waits(4);
    expect(waiting(), "HQ took its row").toEqual(["c:4"]);
    turn({ kind: "paused" }, 3, { about: [d(3)], resetsAt: null });
    expect(waiting(), "paused").toEqual(["c:4"]);
    turn({ kind: "idle" }, 4);
    expect(waiting(), "finished, HQ has not said so yet").toEqual(["c:4"]);
    waits(3, 4);
    expect(waiting(), "HQ gave it back").toEqual(["c:3", "c:4"]);
  }
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | item.appId === appId && item.sourceKey === sourceKey, → item.appId === appId && item.sourceKey !== sourceKey,
it("PJ-CARDMARK: A Draft's card wears the reader's mark exactly while Needs you lists it; breaks: the card says the Draft waits on the reader while the menu counts nothing for them", () => {
  const { waits, waiting, cardWaits } = wrenAsks();
  expect(cardWaits()).toEqual([3, 4]);
  waits(4);
  expect(waiting()).toEqual(["c:4"]);
  expect(cardWaits()).toEqual([4]);
});

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts |       : conversationRunsOn(state) && (state?.kind === "queued" || state?.kind === "working") →       : false
it("PJ-ATWORKROW: A Draft's Mate is at work on it while the run at work is about it as the server's row says, whether or not the account holds the conversation's records; a run about another Draft or about none leaves it asking; breaks: a rework aimed from the card holds the Accept only on the device that sent it, or a free message about something else holds every open Draft", () => {
  const { turn, free } = wrenAsks();
  const working = (about?: ReadonlyArray<number>) =>
    ({
      kind: "working",
      since: 0,
      waitsOnHelpers: false,
      ...(about === undefined ? {} : { about: about.map(d) }),
    }) as const;
  turn(working([3]), 1);
  expect(free(), "aimed at #3").toEqual([4]);
  turn(working([4]), 2);
  expect(free(), "about #4").toEqual([3]);
  turn(working(), 3);
  expect(free(), "about none").toEqual([3, 4]);
  turn({ ...working(), about: [{ appId: "another-app", number: 3 }] }, 4);
  expect(free(), "about another application's #3").toEqual([3, 4]);
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts |     (row) => !live || !own.has(engineFactId(environmentId, row.conversationId)), →     (row) => !live || own.has(engineFactId(environmentId, row.conversationId)),
it("PJ-ATWORKRELAY: Where no surface holds its Mate's conversations (the Board, the project's page, another Mate's conversation), HQ's relay of their rows tells the Mate's turns as its own rows do: while it relays a turn about a Draft, or a turn going on in the conversation that holds the Draft's copy, the Draft's mark says its Mate works on it; once the Mate's own row is held it outranks the relay; breaks: the work sheet off the Mate's conversation offers Accept and merge on a Draft its card in the conversation holds while its Mate pushes to it", () => {
  const { turn, link, relay, copies, free, atWork } = wrenAsks();
  link("let go");
  const working = { kind: "working", since: 0, waitsOnHelpers: false } as const;
  relay({ ...working, about: [d(3)] });
  expect(atWork()[0]?.known).toEqual([3]);
  expect(atWork(true)).toEqual([]);
  copies([4], 1);
  relay(working);
  expect(atWork()[0]?.held).toEqual([4]);
  link("live");
  turn({ kind: "idle" }, 1);
  expect(free(), "its own row says it is idle").toEqual([3, 4]);
  expect(atWork(), "the relay says nothing more").toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts | read.phase(engineRowsScope(environmentId)) === "live" → read.phase(engineRowsScope(environmentId)) !== "idle"
it("PJ-ATWORKLETGO: Once a Mate's own link is cut or no page holds it, HQ's relay says whether its Mate is at work, over the rows the link left behind; while HQ relays none of its conversations those rows stand; breaks: after a visit to a Mate at work, its Drafts' cards hold their presses until the tab next reads that Mate, though the turn ended", () => {
  const { turn, link, relay, free } = wrenAsks();
  const working = { kind: "working", since: 0, waitsOnHelpers: false, about: [d(3)] } as const;
  link("live");
  turn(working, 1);
  expect(free(), "its own live row").toEqual([4]);
  link("cut");
  expect(free(), "cut, nothing relayed").toEqual([3, 4]);
  relay({ kind: "idle" });
  expect(free(), "cut, relayed as ended").toEqual([3, 4]);
  link("live");
  expect(free(), "live again").toEqual([4]);
  link("let go");
  expect(free(), "let go, relayed as ended").toEqual([3, 4]);
});

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts |   return state?.kind === "queued" || conversationAtWork(state); →   return conversationAtWork(state);
it("PJ-ATWORKQUEUED: A Draft's Mate is at work on it while its row is queued and says its runs at work are about it (the next message on its way, or waiting on a session, while a rework's work goes on); a queued row about none holds nothing; breaks: a Draft whose rework's job is running offers Accept for the moment a free message is on its way", () => {
  const { turn, free } = wrenAsks();
  turn({ kind: "queued", since: 0, about: [d(3)] }, 1);
  expect(free(), "queued, about #3").toEqual([4]);
  turn({ kind: "queued", since: 0 }, 2);
  expect(free(), "queued, about none").toEqual([3, 4]);
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts | held: runsOn ? listed(draftsHeld(lines, conversationId, appId)) : [], → held: [],
it("PJ-ATWORKCOPY: While a conversation's runs go on, each Draft whose copy HQ's report says it holds asks the reader nothing; a conversation not at work, or whose copy is bound to another Draft, leaves it asking, and a copy moved to a new Draft mid-turn takes the hold along; breaks: feedback typed after a hand-over lets a person accept a Draft its Mate's next edit lands in, or a free turn holds a Draft its copy left", () => {
  const { turn, copies, free, atWork } = wrenAsks();
  const typed = { kind: "working", since: 0, waitsOnHelpers: false } as const;
  copies([3], 1);
  turn({ kind: "idle" }, 1);
  expect(free(), "not at work").toEqual([3, 4]);
  turn(typed, 2);
  expect(atWork(), "free feedback, its copy bound to #3").toEqual([{ known: [], held: [3] }]);
  expect(free()).toEqual([4]);
  copies([4], 2);
  expect(free(), "the copy moved to #4 mid-turn").toEqual([3]);
  expect(atWork()).toEqual([{ known: [], held: [4] }]);
});

// witness: packages/client-runtime/src/zerops/changeWords.ts | case "holds": → case "unknown-hold":
it("PJ-COPYWAITS: A Draft held only by its copy's conversation going on says it waits for its Mate, never that its Mate is changing it, which only a run known to be about it says; breaks: feedback typed after a hand-over reads as the Mate changing a Draft nothing says it changes", () => {
  const { turn, copies, marks } = wrenAsks();
  const free = { kind: "working", since: 0, waitsOnHelpers: false } as const;
  copies([3], 1);
  turn(free, 1);
  expect(marks()[0], "waits, claiming no change").toEqual({
    number: 3,
    word: "waits for Wren",
    now: "ready-held",
  });
  turn({ ...free, about: [d(3)] }, 2);
  expect(marks()[0]?.word, "known to be about it").toBe("Wren is changing it");
});

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts |   if (paused !== undefined) return { resumesAt: paused.resumesAt ?? null }; →   if (false) return { resumesAt: paused.resumesAt ?? null };
it("PJ-ATWORKPAUSED: A Draft whose rework a usage limit paused asks the reader nothing until its Mate resumes, as the row's pause says the runs waiting it out are about, and says it waits until then; a pause about none holds nothing; breaks: a paused rework offers its Draft's Accept for the hours until it resumes", () => {
  const { turn, free, marks } = wrenAsks();
  const resetsAt = Date.parse("2026-12-06T19:00:00Z");
  turn({ kind: "paused" }, 1, { about: [d(3)], resetsAt });
  expect(free(), "paused, about #3").toEqual([4]);
  expect(marks()[0], "waits until it resumes").toEqual({
    number: 3,
    word: "paused until 2026-12-06T19:00:00.000Z",
    now: "ready-paused",
  });
  turn({ kind: "paused" }, 2, { about: [], resetsAt: null });
  expect(free(), "paused, about none").toEqual([3, 4]);
});

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts |     state?.kind === "waiting" || state?.kind === "paused" →     state?.kind === "paused"
it("PJ-ATWORKWAITING: A Draft whose rework waits on the person's approval asks the reader nothing, and its Mate is changing it, as the waiting row says its runs at work are about it: the run waiting is still that run at work; breaks: an aimed rework that asks to run a command offers its Draft's Accept until the person answers", () => {
  const { turn, free, marks } = wrenAsks();
  turn({ kind: "waiting", on: "approval", words: "pnpm build", about: [d(3)] }, 1);
  expect(free(), "waiting, about #3").toEqual([4]);
  expect(marks()[0]?.word).toBe("Wren is changing it");
});

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts |     state?.kind === "waiting" || state?.kind === "paused" →     state?.kind === "waiting"
it("PJ-PAUSEBUILD: A Draft whose rework's build still runs while a usage limit pauses the conversation is being changed, as the paused row says its runs at work are about it, while the pause names nothing for it; breaks: a Draft being built offers Accept through the pause, or reads as waiting on a resume that is not its own", () => {
  const { turn, free, marks } = wrenAsks();
  turn({ kind: "paused", about: [d(3)] }, 1, { about: [], resetsAt: null });
  expect(free(), "paused, its build on").toEqual([4]);
  expect(marks()[0]?.word).toBe("Wren is changing it");
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts | if (pause !== undefined && waitsOut) → if (pause !== undefined && state.kind === "paused")
it("PJ-PAUSEUNDERASK: A Draft whose rework a usage limit paused keeps waiting until its Mate resumes, at the reset's time, while a card's ask outranks the pause on the row; breaks: a paused rework that asked the person for a value offers its Draft's Accept, or loses the time it resumes", () => {
  const { turn, free, marks } = wrenAsks();
  const resetsAt = Date.parse("2026-12-06T19:00:00Z");
  turn({ kind: "waiting", on: "vault", words: "Stripe charges cards." }, 1, {
    about: [d(3)],
    resetsAt,
  });
  expect(free()).not.toContain(3);
  expect(marks()[0]?.word).toBe("paused until 2026-12-06T19:00:00.000Z");
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts | held: runsOn ? listed(draftsHeld(lines, conversationId, appId)) : [], → held: listed(draftsHeld(lines, conversationId, appId)),
it("PJ-NOCOPYHOLD: A conversation a usage limit paused, or waiting on the person, holds no Draft for its copy alone, since it edits nothing meanwhile; breaks: a free message paused for hours, or a plan waiting for the person, holds the Accept of the Draft its copy is bound to", () => {
  const { turn, copies, free, atWork } = wrenAsks();
  copies([3], 1);
  turn({ kind: "paused" }, 1, { about: [], resetsAt: null });
  expect([atWork(), free()], "paused").toEqual([
    [
      { known: [], held: [] },
      { known: [], held: [] },
    ],
    [3, 4],
  ]);
  turn({ kind: "waiting", on: "plan", words: null }, 2);
  expect([atWork(), free()], "waiting").toEqual([[{ known: [], held: [] }], [3, 4]]);
  turn({ kind: "paused" }, 3, { about: [d(4)], resetsAt: null });
  expect(free(), "a pause about #4").toEqual([3]);
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts | (draft) => draft.appId === appId && (open === undefined || open.has(draft.number)), → (draft) => draft.appId === appId,
it("PJ-ATWORKOPEN: A Draft HQ's navigation no longer lists as open (merged or dropped) is never at work, though a run at work is about it, while the open Draft beside it is; breaks: the sheet of a Draft merged mid-rework says its Mate is changing it until the turn ends", () => {
  const { turn, atWork } = wrenAsks();
  turn({ kind: "working", since: 0, waitsOnHelpers: false, about: [d(3), d(9)] }, 1);
  expect(atWork()).toEqual([{ known: [3], held: [] }]);
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts |   return new Map([...mateCrewsInDrafts(read, key)].filter(([, crew]) => crew.run !== undefined)); →   return new Map([...mateCrewsInDrafts(read, key)].filter(([, crew]) => crew.run === undefined));
it("PJ-CREWDRAFT: While a crew's run works in a Draft, the Draft's mark says its Mate is changing it and waits on nobody, until the run is stopped; breaks: the app bar and the Draft's card offer Accept on a Draft the crew's next landing changes", () => {
  const { store, registry } = account();
  const environmentId = EnvironmentId.make("wren-environment");
  seedHqNavigation(store, orgId, {
    structure: {
      apps: [
        {
          id: appId,
          name: "Shop",
          projects: [{ projectId, name: "Wren", kind: "mate", mate: { face: "wren" } }],
        },
      ],
      ungrouped: [],
    },
    mates: {
      [projectId]: {
        presence,
        identity: {
          environmentId,
          serverVersion: "0.16.400",
          signIn: "not-needed",
          runsWithoutSignIn: false,
        },
        crew: {
          status: "applied",
          personLands: false,
          crewmates: [
            {
              handle: "erik",
              displayName: "Erik",
              tint: "amber",
              lead: false,
              threadId: main,
              threadKind: "input",
              loginKey: null,
            },
          ],
          attention: [{ id: "question:task-14", kind: "question", handle: "erik" }],
          readyTasks: [],
        },
      },
    },
    person,
  });
  const ask = { kind: "accept", since: at } as const;
  const draft = (number: number) => ({
    ...navigationStandingLiteral(number, `Draft ${String(number)}`, standingLiterals.ready),
    repos: [{ repo: "api", hasHead: true }],
    mateProjectId: projectId,
    updatedAt: at,
  });
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: [
      {
        scope: hqAppChangesScope(orgId),
        generation: store.state().streams.get(hqAppChangesScope(orgId))?.generation ?? 0,
      },
    ],
    reset: false,
    removals: [],
    rows: [
      {
        family: "hqAppChanges",
        id: appId,
        revision: { ...revision, incarnation: "seed", revision: 9 },
        value: { id: appId, changes: [draft(3), draft(4)], asks: { "c:3": ask, "c:4": ask } },
      },
    ],
  });
  const crewRun = crewSnapshotFixture().run;
  if (crewRun === null) throw new Error("Missing the fixture's run");
  const runIn3 = (state: "running" | "stopped", sequence: number) =>
    store.dispatch(
      crewFeedDelivery(
        environmentId,
        crewSnapshotFixture({
          run: { ...crewRun, state, draft: { number: 3, branch: "draft-3" } },
        }),
        sequence,
      ),
    );
  const marked = () => {
    const mark = registry.get(store.data.project(draftMark, { orgId, appId, number: 3 }));
    return { now: mark?.named?.status.display?.word, word: mark?.word, waits: mark?.waits };
  };
  runIn3("running", 1);
  expect(marked()).toEqual({ now: "ready-changing", word: "Wren is changing it", waits: false });
  runIn3("stopped", 2);
  expect(marked().now).not.toBe("ready-changing");
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts |     if (held.some((snapshot) => snapshot.crewId === run.crew)) continue; →     if (!held.some((snapshot) => snapshot.crewId === run.crew)) continue;
it("PJ-CREWDIGEST: For a Mate whose crew feed no surface holds, HQ's crew digest tells a crew's run in a Draft: while it names the run, the Draft's mark says its Mate is changing it, until it names none; breaks: the Draft's card offers Accept on a Draft another Mate's crew is still landing into", () => {
  const { store, registry } = account();
  const environmentId = EnvironmentId.make("wren-environment");
  const seed = (runs?: ReadonlyArray<{ crew: string; name: string; draft: number }>) =>
    seedHqNavigation(store, orgId, {
      structure: {
        apps: [
          {
            id: appId,
            name: "Shop",
            projects: [{ projectId, name: "Wren", kind: "mate", mate: { face: "wren" } }],
          },
        ],
        ungrouped: [],
      },
      mates: {
        [projectId]: {
          presence,
          identity: {
            environmentId,
            serverVersion: "0.16.400",
            signIn: "not-needed",
            runsWithoutSignIn: false,
          },
          crew: {
            status: "applied",
            personLands: false,
            crewmates: [],
            attention: [],
            readyTasks: [],
            ...(runs === undefined ? {} : { runs }),
          },
        },
      },
      person,
    });
  seed();
  const ask = { kind: "accept", since: at } as const;
  const draft = (number: number) => ({
    ...navigationStandingLiteral(number, `Draft ${String(number)}`, standingLiterals.ready),
    repos: [{ repo: "api", hasHead: true }],
    mateProjectId: projectId,
    updatedAt: at,
  });
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: [
      {
        scope: hqAppChangesScope(orgId),
        generation: store.state().streams.get(hqAppChangesScope(orgId))?.generation ?? 0,
      },
    ],
    reset: false,
    removals: [],
    rows: [
      {
        family: "hqAppChanges",
        id: appId,
        revision: { ...revision, incarnation: "seed", revision: 9 },
        value: { id: appId, changes: [draft(3), draft(4)], asks: { "c:3": ask, "c:4": ask } },
      },
    ],
  });
  const marked = () => {
    const mark = registry.get(store.data.project(draftMark, { orgId, appId, number: 3 }));
    return { now: mark?.named?.status.display?.word, word: mark?.word, waits: mark?.waits };
  };
  seed([{ crew: "night", name: "Night shift", draft: 3 }]);
  expect(marked()).toEqual({
    now: "ready-changing",
    word: "Wren is changing it",
    waits: false,
  });
  seed();
  expect(marked().now).not.toBe("ready-changing");
});

// witness: packages/client-runtime/src/zerops/mateBar.ts |     const waits = ask !== undefined; →     const waits = true;
it("PJ-ONEASK: A Draft whose check failed waits on the reader on every screen exactly where HQ asks them to have it fixed, whatever HQ says of its Mate's notice: Needs you, its Mate's count, the card's mark, the app bar and its step; breaks: one screen marks a change while its Mate repairs it, or stays silent once the repair ended without success", () => {
  const ask = { kind: "fix", since: at } as const;
  const screens = (asked: boolean) => {
    const { store, read } = account();
    const change = {
      ...navigationStandingLiteral(7, "Sold out label", {
        ...failedDraftTold,
        ...(asked && { said: standingLiterals.failed.said }),
        asks: asked,
        next: asked ? { who: [viewer], move: "review" } : { who: "mate", move: "describe" },
      }),
      repos: [{ repo: "shop", hasHead: true }],
      mateProjectId: projectId,
      work: {
        key: "c:7",
        title: "Sold out label",
        state: "making",
        stands: null,
        ask: asked ? ask : null,
        failed: ["preview"],
      },
    } as const;
    const { work: _work, ...listed } = change;
    app(
      store,
      { asks: asked ? { "c:7": ask } : {}, changes: [listed] },
      asked ? [{ kind: "work", key: "c:7", need: "fix", since: at }] : [],
    );
    baseline(store, hqAppDetailScope(orgId, appId), [
      {
        family: "hqAppDetail",
        id: `${appId}/changes`,
        revision,
        value: { kind: "changes", value: [changeDetailLiteral(change, appId)], unread: 0 },
      },
    ]);
    const reads = readsOfState(store.state());
    const pill = mateBar({
      mateProjectId: projectId,
      tasks: [],
      openWork: [
        {
          task: null,
          change: 7,
          title: change.title,
          state: "making",
          mate: projectId,
          failed: ["preview"],
        },
      ],
      asks: new Map(
        read().items.flatMap((item) => (item.kind === "work" ? [[item.sourceKey, item.ask]] : [])),
      ),
      marks: reads.derived(draftMarks, { orgId, appId }),
      builderWork: [],
      crews: [],
      live: null,
      release: { look: "rest", said: "", opens: { kind: "card" }, waits: null },
    });
    return {
      needsYou: read().items.length > 0,
      mate: (read().byMate[projectId]?.changes ?? []).includes(7),
      card: reads.derived(changeWaitsOnYou, { orgId, appId, number: 7 }),
      bar: pill.inProgress?.map(({ waits }) => waits),
      step: workStep(namedWorkRow(change), {
        mateName: "Wren",
        userId: viewer,
        person: () => "Dana",
      }).waits,
    };
  };
  const all = (waits: boolean) => ({
    needsYou: waits,
    mate: waits,
    card: waits,
    bar: [waits],
    step: waits,
  });
  expect([screens(false), screens(true)]).toEqual([all(false), all(true)]);
});

// witness: packages/client-runtime/src/zerops/mateLine.ts |       failed: tone === "failed", →       failed: work.failed.length > 0,
it("PJ308: A change brought over before the Preview existed, which HQ's Work lists as failed on the Preview, is failed on no surface: the menu's mark of its Mate, the pill's and the Board's marks and its card's mark all stand it as its card does; breaks: the menu or the pill count it failed while its card, its sheet and its token stand it In review", () => {
  const { store, registry } = account();
  const ask = { kind: "accept", since: at } as const;
  const literal = navigationStandingLiteral(
    44,
    "Contact page",
    standingLiterals.rebuildFailedAcceptAgain,
  );
  const brought = {
    ...literal,
    repos: [{ repo: "shop", hasHead: true }],
    mateProjectId: projectId,
    previewBuild: {
      ...cutoverPreviewBuild,
      repos: [{ repo: "shop", head: cutoverPreviewBuild.repos[0].head }],
      number: 44,
    },
    // HQ's Work lists its Preview failed: it never ran there.
    work: {
      key: "c:44",
      title: "Contact page",
      state: "checked",
      stands: null,
      ask,
      failed: ["preview"],
    },
  } as const;
  const { work: _work, ...listed } = brought;
  const placed = {
    key: "c:44",
    state: "checked",
    standing: brought.standing,
    title: "Contact page",
    liveTag: null,
    busy: [],
    failed: ["preview"],
  } as const;
  app(store, { asks: { "c:44": ask }, changes: [listed] });
  baseline(store, placementsScope(orgId), [
    {
      family: "placement",
      id: projectId,
      revision,
      value: {
        projectId,
        appId,
        kind: "mate",
        mate: { face: "wren", work: placed },
      },
    },
  ]);
  const project = <Key, Value>(projection: Projection<Key, Value>, key: Key) =>
    registry.get(store.data.project(projection, key));
  // The menu holds no detail, which its card, the pill and the Board hold: its Mate's selected Work is
  // failed where its card's mark says, once read.
  const menu = () =>
    currentWorkLine(
      { work: placed },
      [listed],
      { "c:44": ask },
      {
        mark: project(mateWorkMarks, orgId)[projectId],
      },
    )?.failed;
  const unheld = menu();
  baseline(store, hqAppDetailScope(orgId, appId), [
    {
      family: "hqAppDetail",
      id: `${appId}/changes`,
      revision,
      value: { kind: "changes", value: [changeDetailLiteral(brought, appId)], unread: 0 },
    },
  ]);
  const card = project(draftMark, { orgId, appId, repo: "shop", number: 44 });
  expect({
    card: card?.tone,
    board: project(draftMarks, { orgId, appId })["c:44"]?.tone,
    menu: [unheld, menu()],
  }).toEqual({
    card: "attention",
    board: "attention",
    menu: [false, false],
  });
});

// witness: packages/client-runtime/src/zerops/mateLine.ts |       word: reading.now.label, →       word: title,
it("PJ-MENUMOTION: The menu's row of a Mate whose selected change moves by itself says its card's word once the card is read, as while its Mate is seen at it, and says no motion where its Mate is not at it or the card says a person's step; breaks: the menu says a change is checking in other words than its card, or while its card waits on someone", () => {
  const motionOf = (answer: "mergeWaitsChecks" | "conflictReader" | "working", at?: string) => {
    const { store, registry } = account();
    const row = {
      ...navigationStandingLiteral(44, "Contact page", standingLiterals[answer]),
      repos: [{ repo: "shop", hasHead: true }],
      mateProjectId: projectId,
      ...(at !== undefined && { mateWork: { at, seen: "2026-01-15T08:15:00.000Z" } }),
    };
    const placed = {
      key: "c:44",
      state: row.work!.state,
      standing: row.standing,
      title: "Contact page",
      liveTag: null,
      busy: [],
      failed: [],
    };
    app(store, { asks: {}, changes: [row] });
    baseline(store, placementsScope(orgId), [
      {
        family: "placement",
        id: projectId,
        revision,
        value: { projectId, appId, kind: "mate", mate: { face: "wren", work: placed } },
      },
    ]);
    baseline(store, hqAppDetailScope(orgId, appId), [
      {
        family: "hqAppDetail",
        id: appId + "/changes",
        revision,
        value: { kind: "changes", value: [changeDetailLiteral(row, appId)], unread: 0 },
      },
    ]);
    const project = <Key, Value>(projection: Projection<Key, Value>, key: Key) =>
      registry.get(store.data.project(projection, key));
    const line = currentWorkLine(
      { work: placed },
      [row],
      {},
      { mark: project(mateWorkMarks, orgId)[projectId] },
    );
    const card = project(draftMark, { orgId, appId, repo: "shop", number: 44 });
    return { busy: line?.tone === "busy", cards: line?.word === card?.word };
  };
  expect(motionOf("mergeWaitsChecks")).toEqual({ busy: true, cards: true });
  expect(motionOf("conflictReader").busy).toBe(false);
  expect(motionOf("working", "changing").busy).toBe(true);
  expect(motionOf("working", "idle").busy).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/work/index.ts |         change === null || letGo → change === null
it("PJ-MENULETGO: Once nobody holds an application's detail, the menu's row of a Mate reads where its change is from navigation alone; breaks: a check that ended is still said to run beside the Mate's name until the page is read anew", () => {
  const { store, registry } = account();
  const row = {
    ...navigationStandingLiteral(44, "Contact page", standingLiterals.mergeWaitsChecks),
    repos: [{ repo: "shop", hasHead: true }],
    mateProjectId: projectId,
  };
  const placed = {
    key: "c:44",
    state: row.work!.state,
    standing: row.standing,
    title: "Contact page",
    liveTag: null,
    busy: [],
    failed: [],
  };
  app(store, { asks: {}, changes: [row] });
  baseline(store, placementsScope(orgId), [
    {
      family: "placement",
      id: projectId,
      revision,
      value: { projectId, appId, kind: "mate", mate: { face: "wren", work: placed } },
    },
  ]);
  const scope = hqAppDetailScope(orgId, appId);
  baseline(store, scope, [
    {
      family: "hqAppDetail",
      id: `${appId}/changes`,
      revision,
      value: { kind: "changes", value: [changeDetailLiteral(row, appId)], unread: 0 },
    },
  ]);
  const motion = () =>
    registry.get(store.data.project(mateWorkMarks, orgId))[projectId] ?? { failed: undefined };
  expect(motion()).toHaveProperty("motion");
  store.dispatch({
    kind: "stream",
    key: scope,
    event: { kind: "demand", demanded: false },
    now: 0,
  });
  expect(motion()).toEqual({ failed: false });
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | changes: waits.flatMap((item) → changes: waits.slice(0, 1).flatMap((item)
it("PJ376: A Mate's changes that wait on the reader's review are read from its Needs you even when a question of its asks first; breaks: a Mate with a question first and a change in review shows no review wait on its rail tile", () => {
  const { store, read } = account();
  seedHqNavigation(store, orgId, {
    person,
    structure: {
      apps: [
        {
          id: appId,
          name: "Shop",
          projects: [{ projectId, name: "Wren", kind: "mate", mate: { face: "wren" } }],
        },
      ],
      ungrouped: [],
    },
    mates: { [projectId]: { presence } },
    waits: {
      [projectId]: [{ kind: "mate", key: main, need: "input" }],
      [appId]: [{ kind: "work", key: "c:3", need: "accept", since: at, mate: projectId }],
    },
    attention: {
      [projectId]: {
        source: {
          environmentId: EnvironmentId.make("env"),
          epoch: 1,
          incarnation: "mate",
          revision: 1,
        },
        mainThreadId: main,
        lastThreadId: main,
        working: 0,
        waiting: 1,
        results: [],
        questions: [{ threadId: main, kind: "input", turnId: null }],
        truncated: false,
      },
    },
  });
  const mate = read().byMate[projectId];
  expect(mate?.items.map(({ kind }) => kind)).toEqual(["mate", "work"]);
  expect(mate?.changes).toEqual([3]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | ...(row.stopped === true ? { stopped: true as const } : {}), →
it("PJ-GIVEN: A task a colleague put for the reader's Mate asks the reader to take it, with that Mate and whoever put it, and whether its press starts that Mate or signs it in first, as HQ's row says; breaks: a task put for my Mate waits on the Board where its owner never looks, or its Take lands in a Mate that cannot start it", () => {
  const { store, read } = account();
  for (const input of membershipInputs("OWNER")) store.dispatch(input);
  seedMembers(store, orgId, { [colleague]: { name: "Kim Lane" } });
  const title = "Fix the docs header";
  const ask = { kind: "take", since: at, title, mate: projectId, by: colleague } as const;
  const row = { kind: "work", key: "t:docs", need: "take", since: at, mate: projectId } as const;
  app(store, { asks: { "t:docs": ask } }, [row]);
  const item = {
    kind: "work",
    appId,
    projectId,
    sourceKey: "t:docs",
    ask: { kind: "take", since: at },
    title,
    by: { called: "Kim", avatarUrl: null },
  };
  expect(read().items).toEqual([item]);
  waits(store, [{ ...row, signIn: true }]);
  expect(read().items).toEqual([{ ...item, signIn: true }]);
  waits(store, [{ ...row, stopped: true }]);
  expect(read().items).toEqual([{ ...item, stopped: true }]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | item.kind === "old-key" || → false ||
it("PJ-OLDKEY: A handed-over Mate's replaced key that waits on the reader is listed by its deletion's operation, and asks nothing through the Mate; breaks: the Mate's face says that it needs somebody", () => {
  const { store, read } = account();
  app(store, {}, [{ kind: "old-key", key: "op-1", mate: projectId }]);
  expect(read().items).toEqual([{ kind: "old-key", appId, projectId, sourceKey: "op-1" }]);
  expect(read().byMate).toEqual({});
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts |         return own === undefined || own.declinedAt !== undefined →         return own === undefined
it("PJ-RELEASEASK: Merged work people asked the reader to put live waits as one release, once HQ's rows say so, with who asks and for how many changes, a change two people ask for counted once; one that went to somebody else, or that the reader told not now, asks nothing, and with one change its title is said; breaks: a release a colleague waits for is a row per person, or asks a reader HQ does not", () => {
  const request = (by: string, changes: ReadonlyArray<number>) => ({
    by,
    at,
    changes,
    asked: [{ id: viewer, at }],
  });
  const items = (releases: Partial<HqNavigationAppReleases>) => {
    const { store, read } = account();
    for (const input of membershipInputs("OWNER")) store.dispatch(input);
    seedMembers(store, orgId, {
      [colleague]: { name: "Kim Lane" },
      "u-ada": { name: "Ada Moss" },
    });
    const apps = hqAppReleasesScope(orgId);
    store.dispatch({ kind: "stream", key: apps, event: { kind: "attempt" }, now: 0 });
    store.dispatch({ kind: "stream", key: apps, event: { kind: "handshake" }, now: 0 });
    store.dispatch({
      kind: "baseline-commit",
      scope: apps,
      generation: store.state().streams.get(apps)?.generation ?? 0,
      via: "hq-stream",
      members: [appId],
      rows: [
        {
          family: "hqAppReleases",
          id: appId,
          revision,
          value: { id: appId, problems: [], ...releases },
        },
      ],
    });
    store.dispatch({ kind: "stream", key: apps, event: { kind: "baseline-committed" }, now: 0 });
    app(
      store,
      {},
      releases.asks === undefined ? [] : [{ kind: "release-asked", key: "release", since: at }],
    );
    return read().items;
  };
  const offer = (requests: ReadonlyArray<HqReleaseRequest>) => ({
    releaseOffer: {
      head: "a".repeat(40),
      suggestion: "v1.2.5",
      summary: { total: 3, changeCount: 3, atLeast: false },
      gate: { allow: true as const },
      releaser: { allow: true as const },
      inFlight: null,
      fromRoot: false,
      repos: [],
      requests,
    },
  });
  const both = offer([
    request(colleague, [12, 14]),
    request("u-ada", [14]),
    { ...request("u-bo", [15]), asked: [{ id: "u-ana", at }] },
    { ...request("u-cy", [16]), asked: [{ id: viewer, at, declinedAt: at }] },
  ]);
  expect({
    both: items({ ...both, asks: { release: { kind: "release", since: at } } }),
    one: items({
      ...offer([request(colleague, [12])]),
      asks: { release: { kind: "release", since: at, title: "Gift cards" } },
    }),
    notAsked: items(both),
  }).toEqual({
    both: [
      {
        kind: "release-asked",
        appId,
        sourceKey: "release",
        since: at,
        by: [
          { called: "Kim", avatarUrl: null },
          { called: "Ada", avatarUrl: null },
        ],
        requests: [
          { by: colleague, at },
          { by: "u-ada", at },
        ],
        count: 2,
      },
    ],
    one: [
      {
        kind: "release-asked",
        appId,
        sourceKey: "release",
        since: at,
        by: [{ called: "Kim", avatarUrl: null }],
        requests: [{ by: colleague, at }],
        count: 1,
        title: "Gift cards",
      },
    ],
    notAsked: [],
  });
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | if (countStanding !== "live") return "unread"; → if (countStanding === "unread") return "unread";
it("PJ-RELEASEWAIT: An application's release waits on the reader or not only as HQ says it on the open connection; breaks: a pressed notification opens the Task Board for a request the phone had not read yet.", () => {
  const { store, registry, read } = account();
  const wait = store.data.project(releaseWait, { orgId, appId });
  const other = store.data.project(releaseWait, { orgId, appId: "blog" });
  for (const scope of [
    placementsScope(orgId),
    hqAppChangesScope(orgId),
    hqAppReleasesScope(orgId),
    matePartsScope(orgId),
  ])
    baseline(store, scope, []);
  baseline(store, hqAppsScope(orgId), [
    { family: "hqApp", id: appId, revision, value: { id: appId } },
  ]);
  expect(registry.get(wait)).toBe("unread");
  waits(store, [{ kind: "release-asked", key: "release", since: at }]);
  expect([registry.get(wait), registry.get(other)]).toEqual(["waits", "none"]);
  store.dispatch({
    kind: "stream",
    key: hqAppWaitsScope(orgId),
    event: { kind: "parent-lost" },
    now: 1,
  });
  expect(read()).toMatchObject({ countStanding: "kept", count: 1 });
  expect([registry.get(wait), registry.get(other)]).toEqual(["unread", "unread"]);
});

// witness: packages/client-runtime/src/data/projections/work/index.ts |             asks?.[key]?.title ?? →             undefined ??
it("PJ-CHANGESNAMED: An open change the reader can open is named by its Work title wherever HQ's ask or its Mate's current Work says one, with its own title kept beside it, and by its own where none does; breaks: a change of a Board task is not found by the title Needs you shows, or one whose press leads nowhere is listed", () => {
  const { store, registry } = account();
  const own = (number: number, title: string) => ({
    ...navigationStandingLiteral(number, title, standingLiterals.working),
    mateProjectId: projectId,
  });
  const strip = ({ work: _work, ...listed }: ReturnType<typeof own>) => listed;
  app(store, {
    asks: { "c:44": { kind: "accept", since: at, title: "Checkout redesign" } },
    changes: [
      strip(own(44, "Replace payment form")),
      strip(own(45, "Add forecast widget")),
      strip(own(46, "Fix the footer")),
      // This client cannot read how it stands: nothing of it opens.
      (({ said: _said, ...old }) => old)({
        ...strip(own(47, "Rename the logo")),
        ...standingLiterals.unknownDraft,
      }),
    ],
  });
  baseline(store, placementsScope(orgId), [
    {
      family: "placement",
      id: projectId,
      revision,
      value: {
        projectId,
        appId,
        kind: "mate",
        mate: {
          face: "wren",
          work: {
            key: "c:45",
            state: "making",
            standing: null,
            title: "Weather dashboard",
            liveTag: null,
            busy: [],
            failed: [],
          },
        },
      },
    },
  ]);
  const named = registry.get(store.data.project(appsChangesNamed, { orgId, appIds: [appId] }));
  expect(named[appId]?.map(({ title, ownTitle }) => [title, ownTitle])).toEqual([
    ["Checkout redesign", "Replace payment form"],
    ["Weather dashboard", "Add forecast widget"],
    ["Fix the footer", undefined],
  ]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | const ask = asks[`${row.need}:${row.key}`]; → const ask = asks[`origin:${row.key}`];
it("PJ-REPOASK: Needs you lists a Mate's question about a repository's GitHub for the Owner or Admin HQ asks, with the repository, the conversation it stands in and whether that Mate is stopped; breaks: only the member's screen knows the Mate stands, or the row names nothing", () => {
  const { store, read } = account();
  const ask = (kind: "origin" | "mirror" | "origin-held" | "mirror-held", title: string) =>
    ({ kind, since: at, title, conversation: "main" }) as const;
  const seed = (asks: Record<string, ReturnType<typeof ask>>, rows: ReadonlyArray<HqWait>) =>
    seedHqNavigation(store, orgId, {
      person,
      mates: { [projectId]: { presence, asks } },
      waits: { [projectId]: rows },
    });
  seed(
    {
      "origin:q-1": ask("origin", "acme/shop"),
      "mirror:q-2": ask("mirror", "shop"),
    },
    [
      { kind: "repo", key: "q-1", need: "origin", since: at, stopped: true },
      { kind: "repo", key: "q-2", need: "mirror", since: at },
    ],
  );
  const row = { kind: "repo", projectId, threadId: "main", since: at };
  expect(read().items).toEqual([
    { ...row, on: "origin", sourceKey: "q-1", repository: "acme/shop", stopped: true },
    { ...row, on: "mirror", sourceKey: "q-2", repository: "shop" },
  ]);
  seed(
    {
      "origin-held:q-1": ask("origin-held", "acme/shop"),
      "mirror-held:q-2": ask("mirror-held", "shop"),
    },
    [],
  );
  expect(read().items).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | if (row.conversation === undefined || row.name === undefined) return null; → if (row.conversation !== undefined) return null;
it("PJ-MATEOWNWAITS: Needs you lists a schedule a Mate proposes, with its name, when it would run and the conversation it stands in, and a Mate whose key Zerops refuses, both as that Mate's; a rule this build cannot read leaves the schedule without its time; breaks: only a person who opens the conversation knows a schedule waits, or one odd rule takes the rest of the Mate's rows away", () => {
  const { store, read } = account();
  const schedule = { kind: "schedule", need: "review", since: at, conversation: "main" };
  const rule = { every: "week", day: 1, at: "09:00", timeZone: "Europe/Prague" };
  seedHqNavigation(store, orgId, {
    person,
    mates: { [projectId]: { presence } },
    waits: {
      [projectId]: [
        { ...schedule, key: "s-1", name: "Check the orders", rule },
        { ...schedule, key: "s-2", name: "Report", rule: { every: "moon" } },
        { kind: "mate-key", key: projectId, need: "hand-over", mate: projectId },
      ],
    },
  });
  const listed = read();
  expect(listed.items).toEqual([
    { kind: "mate-key", projectId, sourceKey: projectId },
    {
      kind: "schedule",
      projectId,
      sourceKey: "s-1",
      threadId: "main",
      name: "Check the orders",
      rule: { every: "week", day: 1, at: "09:00", timeZone: "Europe/Prague" },
      since: at,
    },
    { kind: "schedule", projectId, sourceKey: "s-2", threadId: "main", name: "Report", since: at },
  ]);
  expect(listed.byMate[projectId]?.count).toBe(3);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | ...(without === true ? { keyWithoutProject: true } : {}), →
it("PJ-KEYWAIT: The wait on a refused key says when the key has no access to its project; breaks: Needs you tells the person to hand over a Mate whose key only lost its project", () => {
  const { store, read } = account();
  const mate = Schema.decodeSync(HqNavigationMate)({
    face: "",
    madeBy: null,
    standupRequestedBy: null,
    bornAt: at,
    keyRefused: true,
    keyWithoutProject: true,
  });
  seedHqNavigation(store, orgId, {
    person,
    mates: { [projectId]: { presence } },
    structure: { apps: [], ungrouped: [{ projectId, name: "p", mate }] },
    waits: {
      [projectId]: [{ kind: "mate-key", key: projectId, need: "hand-over", mate: projectId }],
    },
  });
  expect(read().items).toEqual([
    { kind: "mate-key", projectId, sourceKey: projectId, keyWithoutProject: true },
  ]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | return row.conversation === undefined || row.name === undefined → return row.conversation === undefined && row.name === undefined
it("PJ-PROPOSALOPEN: Needs you lists a change a Mate proposes in HQ's words, with the proposal whose card its press shows and the conversation it stands in, and counts it on the Mate; one HQ gives no words or conversation is left out alone; breaks: only a person who opens the conversation knows a change waits for them, or a row opens nothing", () => {
  const { store, read } = account();
  const proposal = { kind: "proposal", need: "review", since: at, mate: projectId };
  seedHqNavigation(store, orgId, {
    person,
    mates: { [projectId]: { presence } },
    waits: {
      [projectId]: [
        { ...proposal, key: "p-1", conversation: "main", name: "Restart api" },
        { ...proposal, key: "p-2", conversation: "main" },
        { ...proposal, key: "p-3", name: "Restart api" },
      ],
    },
  });
  const listed = read();
  expect(listed.items).toEqual([
    {
      kind: "proposal",
      projectId,
      sourceKey: "p-1",
      threadId: "main",
      title: "Restart api",
      since: at,
    },
  ]);
  expect(listed.byMate[projectId]?.count).toBe(1);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | for (const row of own.value.rows ?? []) { → for (const row of []) {
it("PJ-ORGWAITS: Needs you lists what waits in the organization itself, a GitHub account to accept and a model provider's refused key, a kind this build does not know left out, and drops each once HQ says it no longer; whether the count is whole never waits for it; breaks: an account Mate was added on waits for an Owner who never hears of it, or an HQ from before these rows leaves the number unknown", () => {
  const { store, read } = account();
  seedHqNavigation(store, orgId, { person });
  expect(read().count).toBe(0);
  let said = 100;
  const own = (rows: ReadonlyArray<HqWait>) =>
    baseline(store, hqOrgWaitsScope(orgId), [
      {
        family: "hqOrgWaits",
        id: orgId,
        revision: { ...revision, incarnation: "seed", revision: ++said },
        value: { rows },
      },
    ]);
  own([
    { kind: "installation", key: "7", need: "accept", since: at, name: "leaf-labs" },
    { kind: "model-key", key: "nebius", need: "replace", since: at },
    { kind: "later", key: "x" },
  ]);
  expect(read().items).toEqual([
    { kind: "installation", sourceKey: "7", account: "leaf-labs", since: at },
    { kind: "model-key", sourceKey: "nebius", since: at },
  ]);
  own([]);
  expect(read().items).toEqual([]);
  expect(read().count).toBe(0);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | (need === "replace" || need === "raise-limit") → need === "replace"
it("PJ-VOICEWAITS: Needs you lists who asks for voice, by name where the organization's people are read, and the voice key that broke by what it needs; a need this build does not know is left out; breaks: an admin never hears who asks, or is told to replace a key whose limit is only reached", () => {
  const { store, read } = account();
  seedHqNavigation(store, orgId, { person });
  baseline(store, hqOrgWaitsScope(orgId), [
    {
      family: "hqOrgWaits",
      id: orgId,
      revision: { ...revision, incarnation: "seed", revision: 200 },
      value: {
        rows: [
          { kind: "media-ask", key: "calls:somebody-new", need: "add-key", since: at },
          { kind: "media-key", key: "openai", need: "raise-limit", since: at },
          { kind: "media-key", key: "openai", need: "later" },
        ],
      },
    },
  ]);
  expect(read().items).toEqual([
    { kind: "voice-ask", sourceKey: "calls:somebody-new", since: at },
    { kind: "voice-key", sourceKey: "openai", need: "raise-limit", since: at },
  ]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | use === "calls" ? "voice-ask" : "pictures-ask" → use === "calls" ? "voice-ask" : "voice-ask"
it("PJ-PICTURESWAITS: Needs you lists who asks for pictures apart from who asks for voice, and the OpenRouter key that broke by what it needs; a use or a provider this build does not know is left out; breaks: HQ counts the ask beside the organization and nothing stands behind the number", () => {
  const { store, read } = account();
  seedHqNavigation(store, orgId, { person });
  baseline(store, hqOrgWaitsScope(orgId), [
    {
      family: "hqOrgWaits",
      id: orgId,
      revision: { ...revision, incarnation: "seed", revision: 200 },
      value: {
        rows: [
          { kind: "media-ask", key: "calls:somebody-new", need: "add-key", since: at },
          { kind: "media-ask", key: "pictures:somebody-new", need: "add-key", since: at },
          { kind: "media-ask", key: "songs:somebody-new", need: "add-key", since: at },
          { kind: "media-key", key: "openrouter", need: "replace", since: at },
          { kind: "media-key", key: "elsewhere", need: "replace", since: at },
        ],
      },
    },
  ]);
  expect(read().items).toEqual([
    { kind: "voice-ask", sourceKey: "calls:somebody-new", since: at },
    { kind: "pictures-ask", sourceKey: "pictures:somebody-new", since: at },
    { kind: "pictures-key", sourceKey: "openrouter", need: "replace", since: at },
  ]);
  expect(read().count).toBe(3);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | if (kind === "operation" && need !== undefined) → if (kind === "operation" && need === "token_expired")
it("PJ-OPERATIONWAITS: Needs you lists the reader's operation that waits for their Continue, by what HQ names it, the project it acts on where the reader sees it, and why it waits; one HQ gives no cause is left out; breaks: a stopped change of the team rings and stands nowhere", () => {
  const { store, read } = account();
  seedHqNavigation(store, orgId, {
    person,
    structure: {
      apps: [],
      ungrouped: [{ projectId: "ada", name: "Ada", mate: { face: "" } }],
    },
  });
  baseline(store, hqOrgWaitsScope(orgId), [
    {
      family: "hqOrgWaits",
      id: orgId,
      revision: { ...revision, incarnation: "seed", revision: 200 },
      value: {
        rows: [
          {
            kind: "operation",
            key: "op-1",
            need: "token_expired",
            name: "Renaming a Mate",
            project: "ada",
            since: at,
          },
          {
            kind: "operation",
            key: "op-2",
            need: "zerops_not_answering",
            since: "2026-12-03T07:00:00Z",
          },
          { kind: "operation", key: "op-3" },
        ],
      },
    },
  ]);
  expect(read().items).toEqual([
    {
      kind: "operation",
      sourceKey: "op-1",
      code: "token_expired",
      what: "Renaming a Mate",
      place: "Ada",
      since: at,
    },
    {
      kind: "operation",
      sourceKey: "op-2",
      code: "zerops_not_answering",
      since: "2026-12-03T07:00:00Z",
    },
  ]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | const place = projectName ?? project; → const place = projectName;
it("PJ-REMOVALPLACE: Needs you distinguishes waiting removals by project ID until the project names arrive", () => {
  const { store, read } = account();
  const projects = [
    { id: "p-1", name: "First" },
    { id: "p-2", name: "Second" },
  ];
  baseline(store, hqOrgWaitsScope(orgId), [
    {
      family: "hqOrgWaits",
      id: orgId,
      revision,
      value: {
        rows: projects.map(({ id }, index) => ({
          kind: "operation",
          key: `op-${index}`,
          need: "token_expired",
          name: "Removing a project",
          project: id,
        })),
      },
    },
  ]);
  expect(read().items).toMatchObject([{ place: "p-1" }, { place: "p-2" }]);
  for (const input of liveProjects(orgId, projects)) store.dispatch(input);
  expect(read().items).toMatchObject([{ place: "First" }, { place: "Second" }]);
});

// witness: packages/shared/src/hqStream.ts | asks: Schema.UndefinedOr(HqMateAsks), → asks: HqMateAsks,
it("PJ-SENDASK: Needs you lists a Mate's question that waits for a Send the reader may press, on a colleague's Mate too, by its card's proposal, and drops it once HQ says it no longer; an ask this build cannot read leaves the others; breaks: a decided question stays in Needs you, or one HQ added later takes the rest with it", () => {
  const { store, read } = account();
  const theirs = { ...person, mine: false, ownerUserId: colleague, waitsOnViewer: false };
  const summary = (asks: object) => {
    const said = readHqMateSummary({
      presence,
      healthState: "live",
      attentionState: "live",
      ...asks,
    });
    expect(said?.unread).not.toContain("asks");
    return { presence, ...(said?.sections.asks === undefined ? {} : { asks: said.sections.asks }) };
  };
  const ask = { kind: "send", since: at, title: "Dispo", mate: "dispo", conversation: "main" };
  seedHqNavigation(store, orgId, {
    person: theirs,
    mates: {
      [projectId]: summary({ asks: { "send:p-1": ask, "later:x": { kind: "later", since: at } } }),
    },
    waits: { [projectId]: [{ kind: "send", key: "p-1", since: at }] },
  });
  expect(read().items).toEqual([
    { kind: "send", projectId, sourceKey: "p-1", threadId: "main", to: "Dispo", since: at },
  ]);
  seedHqNavigation(store, orgId, { person: theirs, mates: { [projectId]: summary({}) } });
  expect(read().items).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | if (services?.state !== "open") return null; → if (services === undefined) return null;
it("PJ-SERVICES: Needs you counts a Mate's service wait only while navigation names an unanswered service", () => {
  const seen = (answer?: "asked" | "not_now") => {
    const { store, read } = account();
    const mate =
      answer === undefined
        ? { face: "" }
        : { face: "", serviceAsks: [{ id: "a", hostname: "cache", type: "", answer }] };
    seedHqNavigation(store, orgId, {
      person,
      structure: { apps: [], ungrouped: [{ projectId, name: "Wren", mate }] },
      mates: { [projectId]: { presence } },
      waits: { [projectId]: [{ kind: "services", key: projectId, need: "answer", since: at }] },
    });
    return read().items.map((item) => item.kind);
  };
  expect([seen(), seen("asked"), seen("not_now")]).toEqual([[], ["services"], []]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | item.kind === "read-access" → item.kind === "mate"
it("PJ-READASKWAIT: Each request to read a place stays separate while placements load and belongs to no Mate; breaks: an Admin misses the second place or opens a Mate", () => {
  const { store, read } = account();
  seedHqNavigation(store, orgId, { person });
  seedMembers(store, orgId, { [colleague]: { name: "Kim Lane" } });
  const ask = { kind: "read-access", need: "answer", person: colleague, since: at };
  baseline(store, hqOrgWaitsScope(orgId), [
    {
      family: "hqOrgWaits",
      id: orgId,
      revision: { ...revision, incarnation: "seed", revision: 200 },
      value: {
        rows: [
          { ...ask, key: "one", project: "s" },
          { ...ask, key: "two", project: "p" },
        ],
      },
    },
  ]);
  const item = { kind: "read-access", since: at, person: { called: "Kim", avatarUrl: null } };
  const first = { ...item, sourceKey: "one", projectId: "s" };
  const second = { ...item, sourceKey: "two", projectId: "p" };
  expect(read().items).toEqual([first, second]);
  baseline(store, placementsScope(orgId), [
    {
      family: "placement",
      id: "s",
      revision,
      value: { projectId: "s", appId, kind: "stage", name: "QA" },
    },
    {
      family: "placement",
      id: "p",
      revision,
      value: { projectId: "p", appId, kind: "production" },
    },
  ]);
  expect(read().items).toEqual([
    { ...first, place: { appId, kind: "stage", name: "QA" } },
    { ...second, place: { appId, kind: "production" } },
  ]);
  expect(read().byMate).toEqual({});
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | "resume-installation", → "disconnect",
it("PJ-ONEAPP: One repair counts once across repositories, follows its current target and leaves other accounts and installations alone", () => {
  const { store, read } = account();
  seedHqNavigation(store, orgId, { person });
  let said = 100;
  const show = (...rows: HqWait[]) => {
    baseline(store, hqOrgWaitsScope(orgId), [
      {
        family: "hqOrgWaits",
        id: orgId,
        revision: { ...revision, incarnation: "seed", revision: ++said },
        value: Schema.decodeSync(HqNavigationOrgWaits)({ rows }),
      },
    ]);
    return read();
  };
  const connection = { appId: "a", repo: "code", count: 10, word: "suspended" };
  const repair = {
    kind: "connection",
    key: "installation/31/124",
    need: "resume-installation",
    connection,
  };
  expect(show(repair)).toMatchObject({ count: 1, items: [{ sourceKey: repair.key, connection }] });
  const ask = { kind: "resume-installation", since: at } as const;
  const changes = [1, 2].map((number) => {
    const row = navigationStandingLiteral(number, "Menu", {
      ...standingLiterals.blockedGitHubDisconnected,
      next: { who: "structure-writers", move: ask.kind },
    });
    return changeDetailLiteral({ ...row, work: { ...row.work!, ask } }, connection.appId);
  });
  baseline(store, hqAppDetailScope(orgId, connection.appId), [
    {
      family: "hqAppDetail",
      id: `${connection.appId}/changes`,
      revision,
      value: { kind: "changes", value: changes, unread: 0 },
    },
  ]);
  const reads = readsOfState(store.state());
  const bar = mateBar({
    mateProjectId: "mate",
    tasks: [],
    openWork: changes.map(({ number, title }) => ({
      task: null,
      change: number,
      title,
      state: "checked",
      mate: "mate",
      ask,
    })),
    asks: new Map(),
    builderWork: [],
    crews: [],
    live: null,
    release: { look: "rest", said: "", opens: { kind: "card" }, waits: null },
  });
  expect({
    count: read().count,
    bar: bar.inReview?.map((row) => row.waits),
    chat: changes.map(({ number }) =>
      reads.derived(changeWaitsOnYou, { orgId, appId: connection.appId, number }),
    ),
  }).toEqual({ count: 1, bar: [true, true], chat: [true, true] });
  const moved = { ...connection, appId: "b", repo: "next", count: 9 };
  const installation = { kind: "installation", key: "125", need: "accept" };
  const waiting = { ...connection, count: 2, word: "not_accepted" };
  const install = {
    ...repair,
    need: "install",
    connection: { ...connection, word: "not_installed" },
  };
  expect(
    show(
      { ...repair, connection: moved },
      { ...install, key: "account/31/a" },
      { kind: "future", key: "x" },
      { ...repair, need: "later" },
      { ...install, key: "account/31/b" },
      { ...installation, connection: waiting },
    ),
  ).toMatchObject({
    count: 4,
    items: [
      { connection: moved },
      { sourceKey: "account/31/a" },
      { sourceKey: "account/31/b" },
      { kind: "installation", sourceKey: "125", connection: waiting },
    ],
  });
  expect(show(installation)).toMatchObject({ count: 1, items: [{ sourceKey: "125" }] });
});
