import {
  EnvironmentId,
  MATE_ATTENTION_IDS_MAX,
  ThreadId,
  TurnId,
  ZeropsUserId,
} from "@t3tools/contracts";
import type { MateLiveView } from "@t3tools/shared/hqMates";
import type { HqWork, HqWorkRow } from "@t3tools/shared/hqWork";
import { AtomRegistry } from "effect/reactivity";
import { expect, it, onTestFinished } from "vite-plus/test";

import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { appWorkRecordId, hqAppWorkScope } from "../families/hqAppWork.ts";
import {
  hqAppFamily,
  hqAppsScope,
  placementsScope,
  type HqAppValue,
} from "../families/hqNavigation.ts";
import type { ScopeKey } from "../model.ts";
import type { Row } from "../reducer.ts";
import { makeAccountStore, type AccountStore } from "../store.ts";
import { needsYou } from "./needsYou.ts";

const orgId = "org";
const appId = "shop";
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
  const read = () => {
    const { whole: _whole, ...list } = registry.get(waits);
    return list;
  };
  return { store, read, whole: () => registry.get(waits).whole };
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

function app(store: AccountStore, input: HqAppValue) {
  baseline(store, hqAppsScope(orgId), [
    { family: "hqApp", id: appId, revision, value: { id: appId, ...input } },
  ]);
}

const person = {
  entry: "operates",
  mine: true,
  ownerUserId: viewer,
  unseen: null,
  waitsOnViewer: true,
} as const;

// witness: packages/client-runtime/src/data/projections/needsYou.ts | const asks = Object.entries(app.asks ?? {}); → const asks = Object.entries({ ...Object.fromEntries((app.changes ?? []).filter((change) => change.asks).map((change) => [`c:${change.repo}:${change.number}`, { kind: "review", since: change.updatedAt } as const])), ...app.asks });
it("PJ204: Needs you follows navigation Work asks even when another Work has review standing and a null ask", () => {
  const { store, read } = account();
  const pulled = {
    repo: "api",
    number: 2,
    title: "Previous draft",
    mateProjectId: projectId,
    state: "open",
    standing: { draft: { kind: "ready" }, change: null },
    asks: true,
    may: ["review", "accept"],
    next: { move: "accept", who: [viewer] },
    hasHead: true,
    updatedAt: at,
  } as const;
  const current = {
    task: null,
    change: { repo: pulled.repo, number: pulled.number },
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
  app(store, { asks: { "c:api:1": ask }, changes: [pulled] });
  baseline(store, hqAppWorkScope(orgId, appId), [
    {
      family: "hqAppWork",
      id: appWorkRecordId(appId, "work:c:api:1"),
      revision,
      value: {
        kind: "row",
        value: {
          ...current,
          change: { repo: pulled.repo, number: 1 },
          ask,
          mate: projectId,
          holder: { kind: "person", id: viewer },
        },
      },
    },
    {
      family: "hqAppWork",
      id: appWorkRecordId(appId, "work:c:api:2"),
      revision,
      value: { kind: "row", value: current },
    },
  ]);
  const items = [
    {
      kind: "work",
      appId,
      projectId,
      sourceKey: "c:api:1",
      ask,
      stand: { state: "making", number: 1 },
      card: { title: pulled.title, conversations: [] },
    },
  ];
  expect(read()).toEqual({ items, count: 1, byMate: { [projectId]: { items, count: 1 } } });
});

// witness: packages/client-runtime/src/data/projections/needsYou.ts | if (seen.has(sourceKey)) continue; → if (seen.has(sourceKey) && need === "broken-need") continue;
it("PJ205: Needs you lists a Board-only ask once and counts a Board ask shared with Work once", () => {
  const { store, read } = account();
  app(store, {
    asks: { "t:shared": { kind: "answer", since: at } },
    asksYou: [
      { appId, taskId: "shared", title: "Shared", askedAt: at },
      { appId, taskId: "board-only", title: "Board only", askedAt: at },
    ],
    heldBroken: [{ appId, taskId: "blocked", title: "Blocked", brokenAt: at }],
  });
  const { items, count, byMate } = read();
  expect(items.map(({ sourceKey }) => sourceKey)).toEqual([
    "t:shared",
    "t:board-only",
    "t:blocked",
  ]);
  expect(items[1]).toEqual({
    kind: "board",
    appId,
    projectId: null,
    sourceKey: "t:board-only",
    need: "answer",
    at,
  });
  expect(count).toBe(items.length);
  expect(byMate).toEqual({});
});

// witness: packages/client-runtime/src/data/projections/needsYou.ts | for (const question of current.attention.questions) → for (const question of current.attention.questions.slice(0, 1))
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
  expect(byMate[projectId]).toEqual({ items, count });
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
      need: "attention",
      code: "question",
    },
    { kind: "crew", projectId, sourceKey: "piece", handle: "lead", need: "ready" },
  ];
  expect(read()).toEqual({ items, count: 2, byMate: { [projectId]: { items, count: 2 } } });
});

// witness: packages/client-runtime/src/data/projections/needsYou.ts | if (mateSignInNeeded(signIn) && signIn.waitsOnViewer) → if (mateSignInNeeded(signIn))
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

// witness: packages/client-runtime/src/data/projections/needsYou.ts | tag: board.failed.tag, → tag: board.failed.key,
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
    {
      family: "hqApp",
      id: failed,
      revision,
      value: hqAppFamily.hq!.decode(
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
              jobs: [],
              birth: null,
              release: {
                id: "rollout",
                tag: "v1.0.0",
                planned: true,
                ended: true,
                landed: false,
                endedAt: at,
                leftOut: [],
                requestedBy: viewer,
              },
            },
          ],
        },
        `app:${failed}`,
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

// witness: packages/client-runtime/src/data/projections/needsYou.ts |     items.sort(newestFirst); →     items.sort((left, right) => newestFirst(right, left));
it("PJ216: Needs you lists what waits newest first, by when each began to ask; breaks: a Mate's oldest Draft leads its rows while the pill and the indicator above the composer lead with its newest", () => {
  const { store, read } = account();
  app(store, {
    asks: {
      "c:api:1": { kind: "accept", since: "2026-12-03T08:00:00Z" },
      "c:api:2": { kind: "merge", since: "2026-12-03T09:00:00Z" },
    },
    asksYou: [{ appId, taskId: "label", title: "Label", askedAt: "2026-12-03T08:30:00Z" }],
  });
  expect(read().items.map(({ sourceKey }) => sourceKey)).toEqual(["c:api:2", "t:label", "c:api:1"]);
});
// witness: packages/client-runtime/src/data/projections/needsYou.ts |         if (told !== undefined && toldByItsHolder(told)) continue; →         if (told === null) continue;
it("PJ219: A Draft another Draft holds waits only through its holder: Needs you lists the holder's ask alone, so the indicator above the composer and the menu count it once, as the pill does; breaks: the indicator says In progress 4 while the pill says 3", () => {
  const { store, read } = account();
  const draft = {
    repo: "api",
    mateProjectId: projectId,
    state: "open",
    standing: { draft: { kind: "ready" }, change: null },
    asks: true,
    may: ["review", "accept"],
    hasHead: true,
    updatedAt: at,
  } as const;
  app(store, {
    asks: {
      "c:api:1": { kind: "accept", since: at },
      "c:api:2": { kind: "accept", since: at },
    },
    changes: [
      { ...draft, number: 1, title: "Combined draft" },
      { ...draft, number: 2, title: "Held draft", heldBy: 1 },
    ],
  });
  expect(read().items.map(({ sourceKey }) => sourceKey)).toEqual(["c:api:1"]);
});

// witness: packages/client-runtime/src/data/projections/needsYou.ts | const fact = read.stream(hqAppWorkScope(orgId, appId)).demanded → const fact = true
it("PJ231: Needs you takes a waiting Work's phase from its Mate's current Work in navigation while no open surface holds the application's Work, and from the Work row only while one does; breaks: the menu holds every application's Work to mark what waits, or marks it from a left application's stale row", () => {
  const { store, read } = account();
  const ask = { kind: "accept", since: at } as const;
  const current = {
    key: "c:api:3",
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
    stand: { state: "checked", number: 3 },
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
          change: { repo: "api", number: 3 },
          title: current.title,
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
  expect(read().items).toEqual([
    {
      ...fromNavigation,
      stand: { state: "merged", number: 3 },
      card: { title: current.title, conversations: [main] },
    },
  ]);

  // Left again: the kept row is no longer read, navigation says where the work stands.
  store.dispatch({
    kind: "stream",
    key: scope,
    event: { kind: "demand", demanded: false },
    now: 0,
  });
  expect(read().items).toEqual([fromNavigation]);
});

// witness: packages/client-runtime/src/data/projections/needsYou.ts | mate === undefined ? (current?.projectId ?? told?.mateProjectId ?? null) : mate; → mate === undefined ? (current?.projectId ?? null) : mate;
it("PJ233: Needs you lists a waiting change that is not its Mate's current Work with that Mate and HQ's phase from navigation's change; breaks: the change waits in the count but on no Mate's row, card or conversation unless every application's Work is held", () => {
  const { store, read } = account();
  const ask = { kind: "accept", since: at } as const;
  app(store, {
    asks: { "c:api:1": ask },
    changes: [
      {
        repo: "api",
        number: 1,
        title: "Faster checkout",
        mateProjectId: projectId,
        state: "open",
        standing: { draft: { kind: "ready" }, change: null },
        asks: true,
        may: ["review", "accept"],
        hasHead: true,
        updatedAt: at,
        work: { key: "c:api:1", title: "Faster checkout", state: "checked", stands: null },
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
            key: "c:api:2",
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
    sourceKey: "c:api:1",
    ask,
    stand: { state: "checked", number: 1 },
  };
  expect(read().items).toEqual([item]);
  expect(read().byMate[projectId]).toEqual({ items: [item], count: 1 });
});
