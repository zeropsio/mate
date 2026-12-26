import {
  type ConversationRow,
  EnvironmentId,
  MATE_ATTENTION_IDS_MAX,
  ThreadId,
  TurnId,
  ZeropsUserId,
} from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import type { HqProblem } from "@t3tools/shared/hqProblems";
import type { HqNavigationAppReleases, HqReleaseRequest } from "@t3tools/shared/hqStream";
import type { HqWork, HqWorkRow } from "@t3tools/shared/hqWork";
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
import { changeWorkStep } from "../../zerops/work/workStep.ts";
import { readHqMateSummary } from "@t3tools/shared/hqStream";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { seedMembers } from "../__fixtures__/hqProjectPeople.ts";
import { liveZerops } from "../__fixtures__/account.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { appWorkRecordId, hqAppWorkScope } from "../families/hqAppWork.ts";
import { engineRowsScope, engineFactId } from "../families/mateEngine.ts";
import { engineRow } from "../__fixtures__/mateEngine.ts";
import {
  hqAppChangesScope,
  hqAppDeploysFamily,
  hqAppDeploysScope,
  hqAppReleasesScope,
  hqAppsScope,
  mateInventoryFamily,
  placementsScope,
  type HqAppChangesValue,
  type HqAppValue,
} from "../families/hqNavigation.ts";
import { hqMatesScope } from "../families/hqMate.ts";
import { scopeOf } from "../families/spec.ts";
import type { ScopeKey } from "../model.ts";
import type { Row } from "../reducer.ts";
import { crewFeedDelivery } from "../__fixtures__/mateCrew.ts";
import { crewSnapshotFixture } from "../../zerops/crew/testing/fixtures.ts";
import { makeAccountStore, readsOfState, type AccountStore, type Projection } from "../store.ts";
import { changeWaitsOnYou, crewWaits, needsYou, releaseWait } from "./viewer/index.ts";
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
/** A stopped Mate holds no link to HQ. */
const presenceWhile = (status: string) =>
  status === "STOPPED" ? ({ online: false, since: at, overview: "none" } as const) : presence;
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
  const read = () => {
    const { whole: _whole, ...list } = registry.get(waits);
    return list;
  };
  return { store, read, registry, whole: () => registry.get(waits).whole };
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
    generation: 1,
    via: "hq-stream",
    members: rows.map(({ id }) => id),
    rows,
  });
  store.dispatch({ kind: "stream", key: scope, event: { kind: "baseline-committed" }, now: 0 });
}

function app(
  store: AccountStore,
  { changes, asks, ...input }: HqAppValue & Omit<HqAppChangesValue, "id">,
) {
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

/** Wren's project and container as the organization's Zerops listing holds them, running or stopped. */
const wrenOnZerops = (status: "ACTIVE" | "STOPPED") =>
  liveZerops({
    projects: [
      {
        id: projectId,
        status,
        publicZone: "fte8c51d7.prg1-zerops.zone",
        zeropsSubdomainHost: "7f49",
      },
    ],
    services: [
      {
        id: "zcp",
        projectId,
        base: "zcp@1",
        status,
        activeAppVersion: { id: "v1" },
        ports: [{ port: 8080, scheme: "http" }],
      },
    ],
    running: [],
  });

const person = {
  entry: "operates",
  mine: true,
  ownerUserId: viewer,
  unseen: null,
  waitsOnViewer: true,
} as const;

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | for (const [sourceKey, ask] of Object.entries(listed?.asks ?? {})) { → for (const [sourceKey, ask] of Object.entries({ ...Object.fromEntries((listed?.changes ?? []).filter((change) => change.asks).map((change) => [`c:${change.number}`, { kind: "review", since: change.updatedAt } as const])), ...listed?.asks })) {
it("PJ204: Needs you follows navigation Work asks even when another Work has review standing and a null ask", () => {
  const { store, read } = account();
  const pulled = {
    repos: [{ repo: "api", hasHead: true }],
    number: 2,
    title: "Previous draft",
    mateProjectId: projectId,
    state: "open",
    standing: { draft: { kind: "ready" }, change: null },
    asks: true,
    may: ["review", "accept"],
    next: { move: "accept", who: [viewer] },
    updatedAt: at,
    open: null,
  } as const;
  const current = {
    task: null,
    change: pulled.number,
    title: pulled.title,
    state: "making",
    standing: pulled.standing,
    ask: null,
    mine: true,
    holder: null,
    conversations: [],
    busy: [],
    failed: [],
    stands: null,
  } satisfies HqWorkRow;
  const ask = { kind: "accept", since: at } as const;
  app(store, { asks: { "c:1": ask }, changes: [pulled] });
  baseline(store, hqAppWorkScope(orgId, appId), [
    {
      family: "hqAppWork",
      id: appWorkRecordId(appId, "work:c:1"),
      revision,
      value: {
        kind: "row",
        value: {
          ...current,
          change: 1,
          ask,
          mate: projectId,
          holder: { kind: "person", id: viewer },
        },
      },
    },
    {
      family: "hqAppWork",
      id: appWorkRecordId(appId, "work:c:2"),
      revision,
      value: { kind: "row", value: current },
    },
  ]);
  const items = [
    {
      kind: "work",
      appId,
      projectId,
      sourceKey: "c:1",
      ask,
      title: pulled.title,
    },
  ];
  expect(read()).toEqual({
    items,
    count: 1,
    byMate: { [projectId]: { items, count: 1, changes: [1] } },
  });
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | for (const question of current.attention.questions) → for (const question of current.attention.questions.slice(0, 1))
it("PJ206: Needs you lists each keyed conversation question even when Mate reports a longer waiting count", () => {
  const { store, read } = account();
  const turn = TurnId.make("asked");
  const others = Array.from({ length: MATE_ATTENTION_IDS_MAX - 1 }, (_, index) =>
    ThreadId.make(`chat-${index + 2}`),
  );
  seedHqNavigation(store, orgId, {
    person,
    mates: { [projectId]: { presence } },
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

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts | .filter((row) => row.kind !== "ready-to-land") → .filter((row) => row.kind !== "review-wait")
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
  seedHqNavigation(store, orgId, { person, mates: { [projectId]: mate } });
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
    count: 2,
    byMate: { [projectId]: { items, count: 2, changes: [] } },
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
  seedHqNavigation(store, orgId, { person, mates });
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

// witness: packages/client-runtime/src/zerops/crew/crewRunStanding.ts |   const ready = current ? overview.readyTasks : []; →   const ready = current && overview.personLands ? overview.readyTasks : [];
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
  seedHqNavigation(store, orgId, { person, mates: { [projectId]: mate } });
  expect(read().items).toEqual([
    { kind: "crew", projectId, sourceKey: "piece", handle: "lead", name: "Lead", need: "ready" },
  ]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | if (mateSignInNeeded(signIn) && signIn.asksViewer === true) → if (mateSignInNeeded(signIn))
it("PJ208: Needs you lists a Mate sign-in only for the person the sign-in waits on", () => {
  const { store, read } = account();
  for (const input of membershipInputs("OWNER")) store.dispatch(input);
  const mates: Readonly<Record<string, MateLiveView>> = {
    [projectId]: {
      presence,
      identity: {
        environmentId: EnvironmentId.make("wren-environment"),
        serverVersion: "0.16.400",
        signIn: "needed",
        runsWithoutSignIn: false,
      },
      logins: {
        codex: { state: "not-authorized", signedInBy: null, present: false, token: false },
      },
    },
  };
  seedHqNavigation(store, orgId, { mates, person });
  expect(read().items).toEqual([
    { kind: "sign-in", projectId, sourceKey: projectId, need: "first-sign-in" },
  ]);
  seedHqNavigation(store, orgId, {
    mates,
    person: { ...person, mine: false, ownerUserId: colleague, waitsOnViewer: false },
  });
  expect(read()).toEqual({ items: [], count: 0, byMate: {} });
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | if (mateSignInNeeded(signIn) && signIn.asksViewer === true) → if (mateSignInNeeded(signIn) && signIn.waitsOnViewer)
it("PJ-SIGNINDOWN: Needs you lists a sign-in needed again only while its Mate is up, as the Mate's row asks it: from HQ's word before Zerops lists the Mate, and not while it is stopped; breaks: Needs you counts a sign-in its menu row hides, which nothing can take while its Mate is stopped, or counts up as Zerops answers", () => {
  const listed = (status: "ACTIVE" | "STOPPED" | null) => {
    const { store, read } = account();
    for (const input of membershipInputs("OWNER")) store.dispatch(input);
    if (status !== null) wrenOnZerops(status).forEach(store.dispatch);
    seedHqNavigation(store, orgId, {
      mates: {
        [projectId]: {
          presence: presenceWhile(status ?? "ACTIVE"),
          identity: {
            environmentId: EnvironmentId.make("wren-environment"),
            serverVersion: "0.16.400",
            signIn: "needed",
            runsWithoutSignIn: false,
          },
          logins: {
            codex: { state: "needs-reauth", signedInBy: viewer, present: true, token: false },
          },
        },
      },
      person,
    });
    return read().items.map(({ kind }) => kind);
  };
  expect(listed("ACTIVE")).toEqual(["sign-in"]);
  expect(listed(null)).toEqual(["sign-in"]);
  expect(listed("STOPPED")).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts |           tag: release.tag, →           tag: `release:${release.tag}`,
it("PJ209: Needs you never lists a ready release, and lists a failed release for the person who pressed Release", () => {
  const { store, read } = account();
  const work = {
    phases: { making: [], checked: [], live: null },
    notStarted: [],
    release: {
      candidate: "candidate-A",
      gate: "closed",
      reason: "first-setup",
      carries: [],
      tag: null,
      inFlight: null,
      outside: null,
    },
    live: null,
  } satisfies HqWork;
  const failed = "docs";
  baseline(store, hqAppsScope(orgId), [
    { family: "hqApp", id: appId, revision, value: { id: appId } },
    { family: "hqApp", id: failed, revision, value: { id: failed, name: "Docs" } },
  ]);
  baseline(store, hqAppDeploysScope(orgId), [
    {
      family: "hqAppDeploys",
      id: failed,
      revision,
      value: hqAppDeploysFamily.hq!.decode(
        {
          id: failed,
          name: "Docs",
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
              birth: null,
              release: {
                id: "rollout",
                tag: "v1.0.0",
                state: "failed",
                standing: { word: "failed", at: null, why: null, parts: [] },
                endedAt: at,
                leftOut: [],
                requestedBy: viewer,
                failed: [],
                steps: [],
                jobs: [],
              },
            },
          ],
        },
        `deploys:${failed}`,
      )!,
    },
  ]);
  baseline(store, hqAppWorkScope(orgId, appId), [
    {
      family: "hqAppWork",
      id: appWorkRecordId(appId, "work"),
      revision,
      value: { kind: "summary", value: work },
    },
  ]);
  // The viewer may make the first release: it is offered to them, and still asks nothing.
  for (const input of membershipInputs("OWNER", true)) store.dispatch(input);
  expect(read()).toEqual({
    count: 1,
    byMate: {},
    items: [{ kind: "release-failed", appId: failed, sourceKey: "release:v1.0.0", tag: "v1.0.0" }],
  });
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts |     asked.sort(newestFirst); →     asked.sort((left, right) => newestFirst(right, left));
it("PJ216: Needs you lists what waits newest first, by when each began to ask; breaks: a Mate's oldest Draft leads its rows while the pill leads with its newest", () => {
  const { store, read } = account();
  app(store, {
    asks: {
      "c:1": { kind: "accept", since: "2026-12-03T08:00:00Z" },
      "c:2": { kind: "merge", since: "2026-12-03T09:00:00Z" },
      "t:label": { kind: "answer", since: "2026-12-03T08:30:00Z" },
    },
  });
  expect(read().items.map(({ sourceKey }) => sourceKey)).toEqual(["c:2", "t:label", "c:1"]);
});
// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | const fact = read.demanded(hqAppWorkScope(orgId, appId)) → const fact = true
it("PJ231: Needs you takes a waiting Work's name from its Mate's current Work in navigation while no open surface holds the application's Work, and from the Work row only while one does; breaks: the menu holds every application's Work to name what waits, or names it from a left application's stale row", () => {
  const { store, read } = account();
  const ask = { kind: "accept", since: at } as const;
  const current = {
    key: "c:3",
    state: "checked",
    standing: null,
    title: "Faster checkout",
    liveTag: null,
    busy: [],
    failed: [],
  } as const;
  app(store, { asks: { [current.key]: ask }, changes: [] });
  baseline(store, placementsScope(orgId), [
    {
      family: "placement",
      id: projectId,
      revision,
      value: { projectId, appId, kind: "mate", mate: { face: "wren", work: current } },
    },
  ]);
  const fromNavigation = {
    kind: "work",
    appId,
    projectId,
    sourceKey: current.key,
    ask,
    title: current.title,
  };
  expect(read().items).toEqual([fromNavigation]);

  // The application opened: its surfaces hold its Work, whose row says the work moved on.
  const scope = hqAppWorkScope(orgId, appId);
  baseline(store, scope, [
    {
      family: "hqAppWork",
      id: appWorkRecordId(appId, `work:${current.key}`),
      revision,
      value: {
        kind: "row",
        value: {
          task: null,
          change: 3,
          title: "Its newer title",
          state: "merged",
          standing: null,
          ask,
          mine: true,
          holder: null,
          mate: projectId,
          conversations: [main],
          busy: [],
          failed: [],
          stands: null,
        },
      },
    },
  ]);
  expect(read().items).toEqual([{ ...fromNavigation, title: "Its newer title" }]);

  // Left again: the kept row is no longer read, navigation says where the work stands.
  store.dispatch({
    kind: "stream",
    key: scope,
    event: { kind: "demand", demanded: false },
    now: 0,
  });
  expect(read().items).toEqual([fromNavigation]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | row?.mate === undefined ? (current?.projectId ?? told?.mateProjectId ?? null) : row.mate; → row?.mate === undefined ? (current?.projectId ?? null) : row.mate;
it("PJ233: Needs you lists a waiting change that is not its Mate's current Work with that Mate from navigation's change; breaks: the change waits in the count but on no Mate's row, card or conversation unless every application's Work is held", () => {
  const { store, read } = account();
  const ask = { kind: "accept", since: at } as const;
  app(store, {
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
            key: "c:2",
            state: "making",
            standing: null,
            title: "Another draft",
            liveTag: null,
            busy: [],
            failed: [],
          },
        },
      },
    },
  ]);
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
 * which `turn` sets; none of its records held.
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
  const waiting = () => read().items.map((item) => ("sourceKey" in item ? item.sourceKey : null));
  /** What each conversation at work works on and holds, as every Draft's card and sheet read it. */
  const atWork = () =>
    mateTurnsAtWork(readsOfState(store.state()), { orgId, appId, mateProjectId: projectId }).map(
      ({ known, held }) => ({
        known: known.map((draft) => draft.number),
        held: held.map((draft) => draft.number),
      }),
    );
  /** The word each Draft's mark carries, and whether its Mate is at work on it. */
  const marks = () =>
    [3, 4].map((number) => {
      const mark = readsOfState(store.state()).derived(draftMark, { orgId, appId, number });
      return { number, word: mark?.word, now: mark?.now };
    });
  /** Which Drafts' cards wear the reader's mark on their stop (`changeWaitsOnYou`). */
  const cardWaits = () =>
    [3, 4].filter((number) =>
      readsOfState(store.state()).derived(changeWaitsOnYou, { orgId, appId, number }),
    );
  return { turn, link, relay, copies, waiting, atWork, marks, cardWaits };
}

// witness: packages/client-runtime/src/data/projections/work/index.ts |             const atWork = draftAtWork({ appId, number: change.number }, turns); →             const atWork = null;
it("PJ307: Needs you leaves out a Draft while its Mate's turn is at work on it and lists it again once the turn stops; breaks: the menu counts a Draft for the reader to accept while its card says its Mate is changing it", () => {
  const { turn, waiting } = wrenAsks();
  expect(waiting()).toEqual(["c:3", "c:4"]);
  turn({ kind: "working", since: 0, waitsOnHelpers: false, about: [d(3)] }, 1);
  expect(waiting()).toEqual(["c:4"]);
  turn({ kind: "idle" }, 2);
  expect(waiting()).toEqual(["c:3", "c:4"]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | item.appId === appId && item.sourceKey === sourceKey, → item.appId === appId && item.sourceKey !== sourceKey,
it("PJ-CARDMARK: A Draft's card wears the reader's mark exactly while Needs you lists it: not while its Mate is at work on it, again once the turn stops; breaks: the card says the Draft waits on the reader while the menu counts nothing for them", () => {
  const { turn, waiting, cardWaits } = wrenAsks();
  expect(cardWaits()).toEqual([3, 4]);
  turn({ kind: "working", since: 0, waitsOnHelpers: false, about: [d(3)] }, 1);
  expect(waiting()).toEqual(["c:4"]);
  expect(cardWaits()).toEqual([4]);
  turn({ kind: "idle" }, 2);
  expect(cardWaits()).toEqual([3, 4]);
});

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts |       : conversationRunsOn(state) && (state?.kind === "queued" || state?.kind === "working") →       : false
it("PJ-ATWORKROW: A Draft's Mate is at work on it while the run at work is about it as the server's row says, whether or not the account holds the conversation's records; a run about another Draft or about none leaves it asking; breaks: a rework aimed from the card holds the Accept only on the device that sent it, or a free message about something else holds every open Draft", () => {
  const { turn, waiting } = wrenAsks();
  const working = (about?: ReadonlyArray<number>) =>
    ({
      kind: "working",
      since: 0,
      waitsOnHelpers: false,
      ...(about === undefined ? {} : { about: about.map(d) }),
    }) as const;
  turn(working([3]), 1);
  expect(waiting(), "aimed at #3").toEqual(["c:4"]);
  turn(working([4]), 2);
  expect(waiting(), "about #4").toEqual(["c:3"]);
  turn(working(), 3);
  expect(waiting(), "about none").toEqual(["c:3", "c:4"]);
  turn({ ...working(), about: [{ appId: "another-app", number: 3 }] }, 4);
  expect(waiting(), "about another application's #3").toEqual(["c:3", "c:4"]);
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts |     (row) => !live || !own.has(engineFactId(environmentId, row.conversationId)), →     (row) => !live || own.has(engineFactId(environmentId, row.conversationId)),
it("PJ-ATWORKRELAY: Where no surface holds its Mate's conversations (the Board, the project's page, another Mate's conversation), HQ's relay of their rows tells the Mate's turns as its own rows do: while it relays a turn about a Draft, or a turn going on in the conversation that holds the Draft's copy, Needs you and the app bar's rows leave the Draft out and its mark says its Mate works on it; once the Mate's own row is held it outranks the relay; breaks: the work sheet off the Mate's conversation offers Accept and merge on a Draft its card in the conversation holds while its Mate pushes to it", () => {
  const { turn, link, relay, copies, waiting, marks } = wrenAsks();
  const working = { kind: "working", since: 0, waitsOnHelpers: false } as const;
  relay({ ...working, about: [d(3)] });
  expect([waiting(), marks()[0]?.now], "relayed, about #3").toEqual([["c:4"], "worked-on"]);
  copies([4], 1);
  relay(working);
  expect([waiting(), marks()[1]?.now], "relayed, its copy bound to #4").toEqual([
    ["c:3"],
    "worked-on",
  ]);
  link("live");
  turn({ kind: "idle" }, 1);
  expect(waiting(), "its own row says it is idle").toEqual(["c:3", "c:4"]);
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts | read.phase(engineRowsScope(environmentId)) === "live" → read.phase(engineRowsScope(environmentId)) !== "idle"
it("PJ-ATWORKLETGO: Once a Mate's own link is cut or no page holds it, HQ's relay says whether its Mate is at work, over the rows the link left behind; while HQ relays none of its conversations those rows stand; breaks: after a visit to a Mate at work, Needs you leaves its Drafts out until the tab next reads that Mate, though the turn ended", () => {
  const { turn, link, relay, waiting } = wrenAsks();
  const working = { kind: "working", since: 0, waitsOnHelpers: false, about: [d(3)] } as const;
  link("live");
  turn(working, 1);
  expect(waiting(), "its own live row").toEqual(["c:4"]);
  link("cut");
  expect(waiting(), "cut, nothing relayed").toEqual(["c:4"]);
  relay({ kind: "idle" });
  expect(waiting(), "cut, relayed as ended").toEqual(["c:3", "c:4"]);
  link("live");
  expect(waiting(), "live again").toEqual(["c:4"]);
  link("let go");
  expect(waiting(), "let go, relayed as ended").toEqual(["c:3", "c:4"]);
});

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts |   return state?.kind === "queued" || conversationAtWork(state); →   return conversationAtWork(state);
it("PJ-ATWORKQUEUED: A Draft's Mate is at work on it while its row is queued and says its runs at work are about it (the next message on its way, or waiting on a session, while a rework's work goes on); a queued row about none holds nothing; breaks: a Draft whose rework's job is running offers Accept for the moment a free message is on its way", () => {
  const { turn, waiting } = wrenAsks();
  turn({ kind: "queued", since: 0, about: [d(3)] }, 1);
  expect(waiting(), "queued, about #3").toEqual(["c:4"]);
  turn({ kind: "queued", since: 0 }, 2);
  expect(waiting(), "queued, about none").toEqual(["c:3", "c:4"]);
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts | held: runsOn ? listed(draftsHeld(lines, conversationId, appId)) : [], → held: [],
it("PJ-ATWORKCOPY: While a conversation's runs go on, each Draft whose copy HQ's report says it holds asks the reader nothing; a conversation not at work, or whose copy is bound to another Draft, leaves it asking, and a copy moved to a new Draft mid-turn takes the hold along; breaks: feedback typed after a hand-over lets a person accept a Draft its Mate's next edit lands in, or a free turn holds a Draft its copy left", () => {
  const { turn, copies, waiting, atWork } = wrenAsks();
  const free = { kind: "working", since: 0, waitsOnHelpers: false } as const;
  copies([3], 1);
  turn({ kind: "idle" }, 1);
  expect(waiting(), "not at work").toEqual(["c:3", "c:4"]);
  turn(free, 2);
  expect(atWork(), "free feedback, its copy bound to #3").toEqual([{ known: [], held: [3] }]);
  expect(waiting()).toEqual(["c:4"]);
  copies([4], 2);
  expect(waiting(), "the copy moved to #4 mid-turn").toEqual(["c:3"]);
  expect(atWork()).toEqual([{ known: [], held: [4] }]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | if (unmarked !== undefined && askInMatesHands(ask.kind, unmarked, unmarked)) continue; → if (false) continue;
it("PJ-ATWORKBARE: On a page that holds no detail of the application, a Draft its Mate works on, or whose copy's conversation goes on, asks the reader nothing either, and asks again once the turn stops; breaks: a tab on the overview counts a Draft its Mate is at work on, while the project's own page and HQ count one fewer", () => {
  const { turn, copies, waiting, marks } = wrenAsks({ detail: false });
  const free = { kind: "working", since: 0, waitsOnHelpers: false } as const;
  expect(waiting(), "nothing at work").toEqual(["c:3", "c:4"]);
  expect(marks()[0]?.now, "no steps without the detail").toBeUndefined();
  turn({ ...free, about: [d(3)] }, 1);
  expect(waiting(), "about #3").toEqual(["c:4"]);
  copies([4], 1);
  turn(free, 2);
  expect(waiting(), "its copy bound to #4").toEqual(["c:3"]);
  turn({ kind: "idle" }, 3);
  expect(waiting(), "the turn stopped").toEqual(["c:3", "c:4"]);
});

// witness: packages/client-runtime/src/zerops/work/changeCard.ts | atWork(at.mate, does === "fixing" ? "is fixing it" : "is working") → atWork(at.mate, does === "fixing" ? "is fixing it" : "is changing it")
it("PJ-COPYWAITS: A Draft held only by its copy's conversation going on says its Mate is working, never that its Mate is changing it, which only a run known to be about it says; breaks: feedback typed after a hand-over reads as the Mate changing a Draft nothing says it changes", () => {
  const { turn, copies, marks } = wrenAsks();
  const free = { kind: "working", since: 0, waitsOnHelpers: false } as const;
  copies([3], 1);
  turn(free, 1);
  expect(marks()[0], "waits, claiming no change").toEqual({
    number: 3,
    word: "Wren is working",
    now: "worked-on",
  });
  turn({ ...free, about: [d(3)] }, 2);
  expect(marks()[0]?.word, "known to be about it").toBe("Wren is working");
});

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts |   if (paused !== undefined) return { resumesAt: paused.resumesAt ?? null }; →   if (false) return { resumesAt: paused.resumesAt ?? null };
it("PJ-ATWORKPAUSED: A Draft whose rework a usage limit paused asks the reader nothing until its Mate resumes, as the row's pause says the runs waiting it out are about, and says it waits until then; a pause about none holds nothing; breaks: a paused rework offers its Draft's Accept for the hours until it resumes", () => {
  const { turn, waiting, marks } = wrenAsks();
  const resetsAt = Date.parse("2026-12-06T19:00:00Z");
  turn({ kind: "paused" }, 1, { about: [d(3)], resetsAt });
  expect(waiting(), "paused, about #3").toEqual(["c:4"]);
  expect(marks()[0], "waits until it resumes").toEqual({
    number: 3,
    word: "Wren resumes at 2026-12-06T19:00:00.000Z",
    now: "paused",
  });
  turn({ kind: "paused" }, 2, { about: [], resetsAt: null });
  expect(waiting(), "paused, about none").toEqual(["c:3", "c:4"]);
});

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts |     state?.kind === "waiting" || state?.kind === "paused" →     state?.kind === "paused"
it("PJ-ATWORKWAITING: A Draft whose rework waits on the person's approval asks the reader nothing, and its Mate is changing it, as the waiting row says its runs at work are about it: the run waiting is still that run at work; breaks: an aimed rework that asks to run a command offers its Draft's Accept until the person answers", () => {
  const { turn, waiting, marks } = wrenAsks();
  turn({ kind: "waiting", on: "approval", words: "pnpm build", about: [d(3)] }, 1);
  expect(waiting(), "waiting, about #3").toEqual(["c:4"]);
  expect(marks()[0]?.word).toBe("Wren is working");
});

// witness: packages/client-runtime/src/zerops/work/turnSubject.ts |     state?.kind === "waiting" || state?.kind === "paused" →     state?.kind === "waiting"
it("PJ-PAUSEBUILD: A Draft whose rework's build still runs while a usage limit pauses the conversation is being changed, as the paused row says its runs at work are about it, while the pause names nothing for it; breaks: a Draft being built offers Accept through the pause, or reads as waiting on a resume that is not its own", () => {
  const { turn, waiting, marks } = wrenAsks();
  turn({ kind: "paused", about: [d(3)] }, 1, { about: [], resetsAt: null });
  expect(waiting(), "paused, its build on").toEqual(["c:4"]);
  expect(marks()[0]?.word).toBe("Wren is working");
});

// witness: packages/client-runtime/src/data/projections/mateEngine.ts |     if (pause !== undefined) →     if (pause !== undefined && state.kind === "paused")
it("PJ-PAUSEUNDERASK: A Draft whose rework a usage limit paused keeps waiting until its Mate resumes, at the reset's time, while a card's ask outranks the pause on the row; breaks: a paused rework that asked the person for a value offers its Draft's Accept, or loses the time it resumes", () => {
  const { turn, waiting, marks } = wrenAsks();
  const resetsAt = Date.parse("2026-12-06T19:00:00Z");
  turn({ kind: "waiting", on: "vault", words: "Stripe charges cards." }, 1, {
    about: [d(3)],
    resetsAt,
  });
  expect(waiting()).not.toContain("c:3");
  expect(marks()[0]?.word).toBe("Wren resumes at 2026-12-06T19:00:00.000Z");
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts | held: runsOn ? listed(draftsHeld(lines, conversationId, appId)) : [], → held: listed(draftsHeld(lines, conversationId, appId)),
it("PJ-NOCOPYHOLD: A conversation a usage limit paused, or waiting on the person, holds no Draft for its copy alone, since it edits nothing meanwhile; breaks: a free message paused for hours, or a plan waiting for the person, holds the Accept of the Draft its copy is bound to", () => {
  const { turn, copies, waiting, atWork } = wrenAsks();
  copies([3], 1);
  turn({ kind: "paused" }, 1, { about: [], resetsAt: null });
  expect([atWork(), waiting()], "paused").toEqual([
    [
      { known: [], held: [] },
      { known: [], held: [] },
    ],
    ["c:3", "c:4"],
  ]);
  turn({ kind: "waiting", on: "plan", words: null }, 2);
  expect([atWork(), waiting()], "waiting").toEqual([[{ known: [], held: [] }], ["c:3", "c:4"]]);
  turn({ kind: "paused" }, 3, { about: [d(4)], resetsAt: null });
  expect(waiting(), "a pause about #4").toEqual(["c:3"]);
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts | (draft) => draft.appId === appId && (open === undefined || open.has(draft.number)), → (draft) => draft.appId === appId,
it("PJ-ATWORKOPEN: A Draft HQ's navigation no longer lists as open (merged or dropped) is never at work, though a run at work is about it, while the open Draft beside it is; breaks: the sheet of a Draft merged mid-rework says its Mate is changing it until the turn ends", () => {
  const { turn, atWork } = wrenAsks();
  turn({ kind: "working", since: 0, waitsOnHelpers: false, about: [d(3), d(9)] }, 1);
  expect(atWork()).toEqual([{ known: [3], held: [] }]);
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts |   return new Map([...mateCrewsInDrafts(read, key)].filter(([, crew]) => crew.run !== undefined)); →   return new Map([...mateCrewsInDrafts(read, key)].filter(([, crew]) => crew.run !== undefined || crew.built !== undefined));
it("PJ-CREWDRAFT: While a crew's run works in a Draft, the Draft asks the reader nothing: Needs you leaves it out, its mark says the crew is working on it, and a crewmate's question still waits; once the run is stopped the Draft asks for its Accept again; breaks: the menu, the app bar and the Draft's card offer Accept on a Draft the crew's next landing changes", () => {
  const { store, read, registry } = account();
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
    return { now: mark?.now, word: mark?.word, waits: mark?.waits };
  };
  const waiting = () => read().items.map((item) => ("sourceKey" in item ? item.sourceKey : null));
  expect(waiting()).toEqual(["question:task-14", "c:3", "c:4"]);
  runIn3("running", 1);
  expect([waiting(), marked()]).toEqual([
    ["question:task-14", "c:4"],
    { now: "worked-on", word: "game is working on it", waits: false },
  ]);
  runIn3("stopped", 2);
  expect(waiting()).toEqual(["question:task-14", "c:3", "c:4"]);
  expect(marked().now).not.toBe("worked-on");
});

// witness: packages/client-runtime/src/data/projections/work/atWork.ts |     if (held.some((snapshot) => snapshot.crewId === run.crew)) continue; →     if (!held.some((snapshot) => snapshot.crewId === run.crew)) continue;
it("PJ-CREWDIGEST: For a Mate whose crew feed no surface holds, HQ's crew digest tells a crew's run in a Draft: while it names the run, Needs you leaves the Draft out and its mark says the crew is working on it; once it names none, the Draft asks for its Accept again; breaks: the menu and Needs you offer Accept on a Draft another Mate's crew is still landing into", () => {
  const { store, read, registry } = account();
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
    return { now: mark?.now, word: mark?.word, waits: mark?.waits };
  };
  const waiting = () => read().items.map((item) => ("sourceKey" in item ? item.sourceKey : null));
  expect(waiting()).toEqual(["c:3", "c:4"]);
  seed([{ crew: "night", name: "Night shift", draft: 3 }]);
  expect([waiting(), marked()]).toEqual([
    ["c:4"],
    { now: "worked-on", word: "Night shift is working on it", waits: false },
  ]);
  seed();
  expect(waiting()).toEqual(["c:3", "c:4"]);
  expect(marked().now).not.toBe("worked-on");
});

// witness: packages/client-runtime/src/zerops/mateBar.ts |     const waits = ask !== undefined; →     const waits = ask !== undefined || mark?.tone === "failed";
it("PJ-ONEASK: A Draft whose check failed waits on the reader on every screen exactly where HQ asks them to have it fixed, whatever HQ says of its Mate's notice: Needs you, its Mate's count, the card's mark, the app bar and its step; breaks: one screen marks a change while its Mate repairs it, or stays silent once the repair ended without success", () => {
  const ask = { kind: "fix", since: at } as const;
  const screens = (asked: boolean) => {
    const { store, read } = account();
    const change = {
      ...navigationStandingLiteral(7, "Sold out label", {
        ...failedDraftTold,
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
    app(store, { asks: asked ? { "c:7": ask } : {}, changes: [listed] });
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
      step: changeWorkStep(change, {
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

// witness: packages/client-runtime/src/zerops/mateLine.ts |     failed: mark === undefined ? step.tone === "failed" : mark.failed, →     failed: work.failed.length > 0,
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

// witness: packages/client-runtime/src/data/projections/work/index.ts |           ...(open ? { motion: moves ? (word ?? null) : null } : {}), →           ...(open ? { motion: null } : {}),
it("PJ-MENUMOTION: The menu's row of a Mate whose selected change moves by itself says its card's word once the card is read, and says no motion where the card says a person's or its Mate's step; breaks: the menu says a change is checking in other words than its card, or while its card waits on someone", () => {
  const motionOf = (answer: "mergeWaitsChecks" | "conflictReader" | "working") => {
    const { store, registry } = account();
    const row = {
      ...navigationStandingLiteral(44, "Contact page", standingLiterals[answer]),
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
  expect(motionOf("working").busy).toBe(false);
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
    mates: { [projectId]: { presence } },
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
  // HQ's word on the application after the seed's: a second baseline of its scope.
  const generation = (store.state().streams.get(hqAppChangesScope(orgId))?.generation ?? 0) + 1;
  store.dispatch({
    kind: "stream",
    key: hqAppChangesScope(orgId),
    event: { kind: "attempt" },
    now: 0,
  });
  store.dispatch({
    kind: "stream",
    key: hqAppChangesScope(orgId),
    event: { kind: "handshake" },
    now: 0,
  });
  const value: HqAppChangesValue = {
    id: appId,
    asks: { "c:3": { kind: "accept", since: at } },
    changes: [
      {
        repos: [{ repo: "api", hasHead: true }],
        number: 3,
        title: "Checkout",
        mateProjectId: projectId,
        state: "open",
        standing: { draft: { kind: "ready" }, change: null },
        asks: true,
        may: ["review", "accept"],
        next: { move: "accept", who: [viewer] },
        updatedAt: at,
        open: null,
      },
    ],
  };
  store.dispatch({
    kind: "baseline-commit",
    scope: hqAppChangesScope(orgId),
    generation,
    via: "hq-stream",
    members: [appId],
    rows: [{ family: "hqAppChanges", id: appId, revision, value }],
  });
  store.dispatch({
    kind: "stream",
    key: hqAppChangesScope(orgId),
    event: { kind: "baseline-committed" },
    now: 0,
  });
  const mate = read().byMate[projectId];
  expect(mate?.items.map(({ kind }) => kind)).toEqual(["mate", "work"]);
  expect(mate?.changes).toEqual([3]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | ...(!startsFirst && mateSignIn !== undefined && mateSignInWaitsOnViewer(mateSignIn) → ...(false
it("PJ-SIGNIN: A change whose ask would wake its Mate waits on the reader's Sign in while that Mate needs their sign-in, and an ask the reader answers alone does not; breaks: Needs you offers Fix on a change whose Mate cannot be woken", () => {
  const { store, read } = account();
  for (const input of membershipInputs("OWNER")) store.dispatch(input);
  seedHqNavigation(store, orgId, {
    mates: {
      [projectId]: {
        presence,
        identity: {
          environmentId: EnvironmentId.make("wren-environment"),
          serverVersion: "0.16.400",
          signIn: "needed",
          runsWithoutSignIn: false,
        },
        logins: {
          codex: { state: "needs-reauth", signedInBy: null, present: true, token: false },
        },
      },
    },
    person,
  });
  const change = (number: number) =>
    ({
      repos: [{ repo: "api", hasHead: true }],
      number,
      title: `Change ${String(number)}`,
      mateProjectId: projectId,
      state: "open",
      standing: { draft: { kind: "ready" }, change: null },
      asks: true,
      may: ["review", "accept"],
      updatedAt: at,
      open: null,
    }) as const;
  // HQ's applications, again after the seed: the application its Mate's changes wait in.
  const apps = hqAppChangesScope(orgId);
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
        family: "hqAppChanges",
        id: appId,
        revision,
        value: {
          id: appId,
          asks: { "c:1": { kind: "fix", since: at }, "c:2": { kind: "merge", since: at } },
          changes: [change(1), change(2)],
        },
      },
    ],
  });
  store.dispatch({ kind: "stream", key: apps, event: { kind: "baseline-committed" }, now: 0 });
  const work = read().items.flatMap((item) =>
    item.kind === "work" ? [[item.sourceKey, item.signIn === true]] : [],
  );
  expect(Object.fromEntries(work)).toEqual({ "c:1": true, "c:2": false });
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts |           stopped[work.projectId] === true →           stopped[work.projectId] !== true
it("PJ-STOPPEDASK: A change whose ask would have its Mate act (Fix, Try again) asks the reader nothing while Zerops lists that Mate stopped, while an ask the reader answers alone (Merge) still waits; breaks: Needs you counts a Fix that nothing moves until its Mate starts", () => {
  const { store, read } = account();
  for (const input of membershipInputs("OWNER")) store.dispatch(input);
  wrenOnZerops("STOPPED").forEach(store.dispatch);
  seedHqNavigation(store, orgId, {
    mates: { [projectId]: { presence: presenceWhile("STOPPED") } },
    person,
  });
  const change = (number: number) =>
    ({
      repos: [{ repo: "api", hasHead: true }],
      number,
      title: `Change ${String(number)}`,
      mateProjectId: projectId,
      state: "open",
      standing: { draft: { kind: "ready" }, change: null },
      asks: true,
      may: ["review", "accept"],
      updatedAt: at,
      open: null,
    }) as const;
  const apps = hqAppChangesScope(orgId);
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
        family: "hqAppChanges",
        id: appId,
        revision,
        value: {
          id: appId,
          asks: {
            "c:1": { kind: "fix", since: at },
            "c:2": { kind: "retry", since: at },
            "c:3": { kind: "merge", since: at },
          },
          changes: [change(1), change(2), change(3)],
        },
      },
    ],
  });
  store.dispatch({ kind: "stream", key: apps, event: { kind: "baseline-committed" }, now: 0 });
  expect(read().items.map(({ sourceKey }) => sourceKey)).toEqual(["c:3"]);
  // The card's mark agrees: only the Merge HQ asks wears it.
  const cardWaits = [1, 2, 3].filter((number) =>
    readsOfState(store.state()).derived(changeWaitsOnYou, { orgId, appId, number }),
  );
  expect(cardWaits).toEqual([3]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | (item) => item.kind !== "sign-in" || !ledByWork.has(item.projectId) → (item) => item.kind !== "sign-in" || !ledByWork.has("")
it("PJ-SIGNONCE: A Mate whose sign-in waits on the reader is asked it once: by its own row, or by its change's row where that change's ask ends in its Sign in; breaks: Needs you asks the same sign-in twice", () => {
  const { store, read } = account();
  for (const input of membershipInputs("OWNER")) store.dispatch(input);
  // A sign-in needed again asks while its container runs (`asksViewer`).
  wrenOnZerops("ACTIVE").forEach(store.dispatch);
  seedHqNavigation(store, orgId, {
    mates: {
      [projectId]: {
        presence,
        identity: {
          environmentId: EnvironmentId.make("wren-environment"),
          serverVersion: "0.16.400",
          signIn: "needed",
          runsWithoutSignIn: false,
        },
        logins: {
          codex: { state: "needs-reauth", signedInBy: null, present: true, token: false },
        },
      },
    },
    person,
  });
  const apps = hqAppChangesScope(orgId);
  const commit = (
    generationOf: number,
    asks: Record<string, { readonly kind: "fix" | "merge"; readonly since: string }>,
  ) => {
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
          family: "hqAppChanges",
          id: appId,
          revision: { ...revision, revision: generationOf },
          value: {
            id: appId,
            asks,
            changes: [1, 2].map((number) => ({
              repos: [{ repo: "api", hasHead: true }],
              number,
              title: `Change ${String(number)}`,
              mateProjectId: projectId,
              state: "open" as const,
              standing: { draft: { kind: "ready" as const }, change: null },
              asks: true,
              may: ["review" as const, "accept" as const],
              updatedAt: at,
              open: null,
            })),
          },
        },
      ],
    });
    store.dispatch({ kind: "stream", key: apps, event: { kind: "baseline-committed" }, now: 0 });
    return read().items.map((item) =>
      item.kind === "work"
        ? `${item.sourceKey}${item.signIn === true ? ":sign-in" : ""}`
        : item.kind,
    );
  };
  expect(commit(1, { "c:2": { kind: "merge", since: at } }).toSorted()).toEqual(["c:2", "sign-in"]);
  expect(
    commit(2, {
      "c:1": { kind: "fix", since: at },
      "c:2": { kind: "merge", since: at },
    }).toSorted(),
  ).toEqual(["c:1:sign-in", "c:2"]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | const work = ask.mate === undefined ? found : { ...found, projectId: ask.mate }; → const work = found;
it("PJ-GIVEN: A task a colleague put for the reader's Mate asks the reader to take it, with that Mate and whoever put it, and ends in its Sign in while that Mate needs the reader's sign-in, or is asked to start alone while it is stopped; breaks: a task put for my Mate waits on the Board where its owner never looks, or its Take lands in a Mate that cannot start it", () => {
  const asked = (status: "ACTIVE" | "STOPPED", signedOut: boolean) => {
    const { store, read } = account();
    for (const input of membershipInputs("OWNER")) store.dispatch(input);
    wrenOnZerops(status).forEach(store.dispatch);
    seedMembers(store, orgId, { [colleague]: { name: "Kim Lane" } });
    seedHqNavigation(store, orgId, {
      mates: {
        [projectId]: {
          presence: presenceWhile(status),
          identity: {
            environmentId: EnvironmentId.make("wren-environment"),
            serverVersion: "0.16.400",
            signIn: signedOut ? "needed" : "not-needed",
            runsWithoutSignIn: false,
          },
          logins: {},
        },
      },
      person,
    });
    const apps = hqAppChangesScope(orgId);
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
          family: "hqAppChanges",
          id: appId,
          revision,
          value: {
            id: appId,
            asks: {
              "t:docs": {
                kind: "take",
                since: at,
                title: "Fix the docs header",
                mate: projectId,
                by: colleague,
              },
            },
          },
        },
      ],
    });
    store.dispatch({ kind: "stream", key: apps, event: { kind: "baseline-committed" }, now: 0 });
    return read().items.map((item) =>
      item.kind === "work"
        ? {
            key: item.sourceKey,
            ask: item.ask.kind,
            mate: item.projectId,
            by: item.by?.called,
            title: item.title,
            signIn: item.signIn === true,
            stopped: item.stopped === true,
          }
        : { key: item.kind },
    );
  };
  expect(asked("ACTIVE", false)).toEqual([
    {
      key: "t:docs",
      ask: "take",
      mate: projectId,
      by: "Kim",
      title: "Fix the docs header",
      signIn: false,
      stopped: false,
    },
  ]);
  expect(asked("ACTIVE", true)).toEqual([
    {
      key: "t:docs",
      ask: "take",
      mate: projectId,
      by: "Kim",
      title: "Fix the docs header",
      signIn: true,
      stopped: false,
    },
  ]);
  // Stopped, it starts before it signs in or takes anything, as the Board draws it off.
  expect(asked("STOPPED", true).map((item) => [item.key, item.stopped, item.signIn])).toEqual([
    ["t:docs", true, false],
  ]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | item.projectId === null || item.kind === "old-key") continue; → item.projectId === null) continue;
it("PJ-OLDKEY: A handed-over Mate's replaced key that HQ finds still valid in Zerops waits on the reader by its deletion's operation, and asks nothing through the Mate; any other finding asks nothing; breaks: the key lives on with nobody told, or the Mate's face says that it needs somebody", () => {
  const { store, read } = account();
  const finding = (code: string, operationId: string): HqProblem => ({
    code,
    what: "Its old key is still valid in Zerops.",
    where: { appId, projectId, operationId },
    rule: { source: "hq", code },
    next: { actor: "owner", action: "Delete the old key." },
  });
  const apps = hqAppReleasesScope(orgId);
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
        value: {
          id: appId,
          problems: [finding("replaced_key_owed", "op-1"), finding("rollout_failed", "op-2")],
        },
      },
    ],
  });
  expect(read().items).toEqual([{ kind: "old-key", appId, projectId, sourceKey: "op-1" }]);
  expect(read().byMate).toEqual({});
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts |         return own === undefined || own.declinedAt !== undefined →         return own === undefined
it("PJ-RELEASEASK: Merged work people asked the reader to put live waits as one release, once HQ asks the reader for it, with who asks and for how many changes, a change two people ask for counted once; one that went to somebody else, or that the reader told not now, asks nothing, and with one change its title is said; breaks: a release a colleague waits for is a row per person, or asks a reader HQ does not", () => {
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

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | if (!whole || read.phase(hqAppReleasesScope(orgId)) !== "live") return "unread"; → if (!whole) return "unread";
it("PJ-RELEASEWAIT: An application's release waits on the reader or not only as HQ says it on the open connection; breaks: a pressed notification opens the Task Board for a request the phone had not read yet.", () => {
  const { store, registry } = account();
  const wait = store.data.project(releaseWait, { orgId, appId });
  const other = store.data.project(releaseWait, { orgId, appId: "blog" });
  for (const scope of [
    placementsScope(orgId),
    hqAppsScope(orgId),
    hqAppChangesScope(orgId),
    hqMatesScope(orgId),
  ])
    baseline(store, scope, []);
  expect(registry.get(wait)).toBe("unread");
  baseline(store, hqAppReleasesScope(orgId), [
    {
      family: "hqAppReleases",
      id: appId,
      revision,
      value: { id: appId, problems: [], asks: { release: { kind: "release", since: at } } },
    },
  ]);
  expect([registry.get(wait), registry.get(other)]).toEqual(["waits", "none"]);
  store.dispatch({
    kind: "stream",
    key: hqAppReleasesScope(orgId),
    event: { kind: "parent-lost" },
    now: 1,
  });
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
      strip({
        ...own(47, "Rename the logo"),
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

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | stopped[projectId] === true ? [] : Object.entries(asks) → Object.entries(asks)
it("PJ-SENDSTOPPED: A stopped Mate's question to another Mate asks nobody until the Mate starts; breaks: its row opens to a card that never comes", () => {
  const listed = (status: "ACTIVE" | "STOPPED") => {
    const { store, read } = account();
    for (const input of membershipInputs("OWNER")) store.dispatch(input);
    wrenOnZerops(status).forEach(store.dispatch);
    const ask = {
      kind: "send",
      since: at,
      title: "Dispo",
      mate: "dispo",
      conversation: "main",
    } as const;
    seedHqNavigation(store, orgId, {
      person,
      mates: { [projectId]: { presence: presenceWhile(status), asks: { "send:p-1": ask } } },
    });
    return read().items.map(({ kind }) => kind);
  };
  expect(listed("ACTIVE")).toEqual(["send"]);
  expect(listed("STOPPED")).toEqual([]);
});

// witness: packages/client-runtime/src/data/projections/viewer/needsYou.ts | if (ask.kind === "origin-held" || ask.kind === "mirror-held") continue; →
it("PJ-REPOASK: Needs you lists a Mate's question about a repository's GitHub for the Owner or Admin HQ asks, and marks it on the Mate's own person's question as waiting for them, without a second row; breaks: only the member's screen knows the Mate stands, or it lists one question twice", () => {
  const { store, read } = account();
  const ask = (kind: "origin" | "mirror" | "origin-held" | "mirror-held", title: string) =>
    ({ kind, since: at, title, conversation: "main" }) as const;
  const seed = (mate: object, asks: Record<string, ReturnType<typeof ask>>) =>
    seedHqNavigation(store, orgId, {
      person: { ...person, ...mate },
      mates: { [projectId]: { presence, asks } },
    });
  seed(
    { mine: false, ownerUserId: colleague, waitsOnViewer: false },
    {
      "origin:q-1": ask("origin", "acme/shop"),
      // The same card, for the app's second repository of that address.
      "origin:q-3": ask("origin", "acme/shop"),
      "mirror:q-2": ask("mirror", "shop"),
    },
  );
  const row = { kind: "repo", projectId, threadId: "main", since: at };
  expect(read().items).toEqual([
    { ...row, on: "origin", sourceKey: "q-1", repository: "acme/shop" },
    { ...row, on: "mirror", sourceKey: "q-2", repository: "shop" },
  ]);
  seed(
    {},
    {
      "origin-held:q-1": ask("origin-held", "acme/shop"),
      "mirror-held:q-2": ask("mirror-held", "shop"),
    },
  );
  expect(read().items.filter(({ kind }) => kind !== "mate")).toEqual([]);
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
  });
  expect(read().items).toEqual([
    { kind: "send", projectId, sourceKey: "p-1", threadId: "main", to: "Dispo", since: at },
  ]);
  seedHqNavigation(store, orgId, { person: theirs, mates: { [projectId]: summary({}) } });
  expect(read().items).toEqual([]);
});
