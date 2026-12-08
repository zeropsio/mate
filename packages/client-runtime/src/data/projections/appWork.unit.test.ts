import { HqEnvironmentId, ProjectId } from "@t3tools/contracts";
import type { HqWork, HqWorkRow } from "@t3tools/shared/hqWork";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "@effect/vitest";

import { liveProjects, ORG } from "../__fixtures__/account.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { workStep } from "../../zerops/work/workStep.ts";
import { makeHqPictureReads } from "../adapters/hqPictures.ts";
import { appWorkRecordId, hqAppWorkFamily, hqAppWorkScope } from "../families/hqAppWork.ts";
import { hqAppsScope, type HqAppValue } from "../families/hqNavigation.ts";
import { membersScope } from "../families/organizationMembers.ts";
import { releaseReviewOwner, releaseReviewScope } from "../families/hqReleaseReview.ts";
import { projectsScope } from "../families/project.ts";
import type { ScopeKey } from "../model.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { appWork, appWorkRows, releaseOffers } from "./appWork.ts";
import { hqReleaseReview } from "./hqReleaseReview.ts";

const appId = "shop";
const workScope = hqAppWorkScope(ORG, appId);
const key = (number: number) => `c:api:${number}`;
const sha = "a".repeat(40);
const time = "2026-12-03T08:00:00Z";
const work = {
  phases: { making: [], checked: [], merged: [key(1), key(2), key(3)], live: [] },
  notStarted: [],
  release: {
    candidate: "candidate-A",
    carries: [key(1), key(3)],
    gate: "open",
    reason: null,
    tag: "v1.0.0",
    inFlight: null,
    outside: 0,
  },
  live: null,
} satisfies HqWork;
const row = {
  task: null,
  change: { repo: "api", number: 1 },
  title: "Checkout",
  state: "merged",
  standing: null,
  ask: null,
  mine: true,
  holder: null,
  conversations: [],
  busy: [],
  failed: [],
  stands: null,
} satisfies HqWorkRow;

const event = (store: AccountStore, scope: ScopeKey, streamEvent: StreamEvent) =>
  store.dispatch({ kind: "stream", key: scope, now: 0, event: streamEvent });

function readWork(
  store: AccountStore,
  value: HqWork,
  supplied: ReadonlyArray<
    | (Omit<HqWorkRow, "state" | "ask"> & {
        readonly state: string;
        readonly ask: { readonly kind: string; readonly since: string } | null;
      })
    | null
    | undefined
  >,
  rev = 1,
) {
  const keys = [
    "work",
    ...supplied.flatMap((row, i) =>
      row === undefined
        ? []
        : [row?.task != null && row.change === null ? `work:t:${row.task}` : `work:${key(i + 1)}`],
    ),
  ];
  const owner = { orgId: ORG, ownerId: appId };
  const raws = [value, ...supplied.filter((row) => row !== undefined)];
  store.dispatch({
    kind: "baseline-commit",
    scope: workScope,
    generation: 1,
    via: "hq-stream",
    members: keys.map((at) => appWorkRecordId(appId, at)),
    rows: keys.map((at, i) => ({
      family: "hqAppWork",
      id: appWorkRecordId(appId, at),
      revision: { kind: "hq", incarnation: "test", revision: rev },
      value: hqAppWorkFamily.hq!.decode(raws[i], at, owner)!,
    })),
  });
  event(store, workScope, { kind: "baseline-committed" });
}

function start(store: AccountStore, scope: ScopeKey) {
  event(store, scope, { kind: "demand", demanded: true });
  event(store, scope, { kind: "attempt" });
  event(store, scope, { kind: "handshake" });
}

const projected = (store: AccountStore) =>
  appWork.derive(readsOfState(store.state()), { orgId: ORG, appId });

// witness: packages/client-runtime/src/data/projections/appWork.ts | if (mayRelease === true) releaseAction = "release"; → if (false) releaseAction = "release";
it("PJ193: Work keeps its last complete answer and the reader’s release permission during a reread", () => {
  const store = makeAccountStore(AtomRegistry.make());
  for (const input of [
    ...liveProjects(ORG, [{ id: "stage" }, { id: "prod" }]),
    ...membershipInputs("OWNER"),
  ])
    store.dispatch(input);
  const scope = hqAppsScope(ORG);
  start(store, scope);
  const app = {
    id: appId,
    name: "Shop",
    createdAt: time,
    contents: { empty: false, deletingProjectIds: [] },
    projectIds: ["stage", "prod"],
    environments: [
      {
        id: HqEnvironmentId.make("prod"),
        name: "Production",
        tier: "production",
        target: { kind: "zerops", projectId: ProjectId.make("prod") },
        jobs: [],
        sources: ["main"],
        order: 1,
        keyHeld: true,
        keyInvalid: false,
        birth: null,
        release: null,
      },
    ],
  } satisfies HqAppValue;
  store.dispatch({
    kind: "baseline-commit",
    scope,
    generation: 1,
    via: "hq-stream",
    members: [appId],
    rows: [
      {
        family: "hqApp",
        id: appId,
        revision: { kind: "hq", incarnation: "test", revision: 1 },
        value: app,
      },
    ],
  });
  event(store, scope, { kind: "baseline-committed" });
  start(store, workScope);
  readWork(store, work, [row]);
  const held = projected(store);
  expect(held.answer).toEqual(work);
  expect(held.releaseAction).toBe("release");

  store.dispatch({ kind: "baseline-begin", scope: projectsScope(ORG), generation: 1 });
  store.dispatch({ kind: "baseline-begin", scope: workScope, generation: 1 });
  expect(projected(store)).toEqual(held);

  readWork(
    store,
    { ...work, release: { ...work.release, gate: "closed", reason: "in-flight" } },
    [row],
    2,
  );
  expect(projected(store).releaseAction).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/appWork.ts | rows.set(key, unreadRow(key, fact.kind === "known" ? undefined : liveByKey.get(key))); → rows.delete(key);
it("PJ194: Work counts HQ’s exact membership and keeps a bad row beside the readable rows", () => {
  const store = makeAccountStore(AtomRegistry.make());
  start(store, workScope);
  const current = { tag: "v1.1.0", at: time };
  const earlier = { tag: "v1.0.0", at: "2026-12-01T10:00:00Z", keys: [key(4), key(6)] };
  const stands = { stage: true, release: null, reason: null, liveIn: "v1.0.0" };
  readWork(
    store,
    {
      ...work,
      phases: { ...work.phases, live: [{ ...current, keys: [] }, earlier] },
      live: current,
    },
    [
      { ...row, at: time },
      null,
      { ...row, state: "future-state", title: "Export" },
      undefined,
      { ...row, change: { repo: "api", number: 5 }, state: "ended" },
      { ...row, change: { repo: "api", number: 6 }, stands, state: "live" },
    ],
  );
  const view = projected(store);
  expect(view.rows.get(key(2))?.state).toBe("unknown");
  const merged = appWorkRows(view, view.answer?.phases.merged);
  const carried = appWorkRows(view, view.answer?.release.carries);
  expect(merged.map(({ key, state }) => [key, state])).toEqual([
    [key(1), "merged"],
    [key(2), "unknown"],
    [key(3), "unknown"],
  ]);
  expect(carried.map((entry) => entry.key)).toEqual([key(1), key(3)]);
  expect(carried[0]?.updatedAt).toBe(time);
  expect(view.rows.get(key(4))).toMatchObject({ state: "live", liveAt: earlier.at });
  expect(view.rows.get(key(5))?.state).toBe("ended");
  expect(view.rows.get(key(6))).toMatchObject({
    state: "live",
    liveTag: earlier.tag,
    liveAt: earlier.at,
    stands,
  });
});

// witness: packages/client-runtime/src/data/projections/appWork.ts | ...row, → ...row, mate: row.holder?.id ?? null,
it("PJ197: Work keeps HQ's living Mate assignment separate from its holder", () => {
  const store = makeAccountStore(AtomRegistry.make());
  start(store, workScope);
  const holder = { kind: "person", id: "reader" };
  readWork(
    store,
    {
      ...work,
      phases: { making: ["t:taken"], checked: [key(3)], merged: [], live: [] },
      notStarted: ["t:queued"],
      release: { ...work.release, carries: [] },
    },
    [
      { ...row, change: null, task: "taken", state: "making", holder, mate: "theo" },
      { ...row, change: null, task: "queued", state: "notStarted", mate: "theo" },
      {
        ...row,
        change: { repo: "api", number: 3 },
        state: "checked",
        holder: { kind: "mate", id: "departed" },
        mate: null,
      },
    ],
  );
  expect([...projected(store).rows].map(([key, { mate, holder }]) => [key, mate, holder])).toEqual([
    ["t:queued", "theo", null],
    ["t:taken", "theo", holder],
    [key(3), null, { kind: "mate", id: "departed" }],
  ]);
});

// witness: packages/client-runtime/src/data/adapters/hqPictures.ts | readsOfState(store.state()).fact(family, id).kind === "known" → false
it.effect(
  "PJ195: Reopening the same release candidate keeps its review and a new candidate reads once",
  () =>
    Effect.scoped(
      Effect.gen(function* () {
        const store = makeAccountStore(AtomRegistry.make());
        const seen: string[] = [];
        const completed = new Map<ScopeKey, Deferred.Deferred<void, string>>();
        const reader = yield* makeHqPictureReads({
          orgId: ORG,
          store,
          wake: () => {},
          read: () => Effect.die("This case reads release reviews"),
          releaseReview: ({ request }) =>
            Effect.sync(() => {
              const candidateKey = request.candidateKey!;
              seen.push(candidateKey);
              return {
                candidateKey,
                hash: "a".repeat(64),
                vault: { state: "known", gaps: [] },
                operations: [],
              };
            }),
          signal: (scope, step) =>
            Effect.gen(function* () {
              event(store, scope, step);
              const wait = completed.get(scope);
              if (wait === undefined) return;
              if (step.kind === "baseline-committed") yield* Deferred.succeed(wait, undefined);
              if (step.kind === "fault") yield* Deferred.fail(wait, step.fault.message);
            }),
        });
        const review = Effect.fnUntraced(function* (candidateKey: string, groupHead = sha) {
          const owner = releaseReviewOwner({
            appId,
            request: {
              candidateKey,
              groupHead,
              tag: "v1.0.0",
              entries: [{ service: "api", sha }],
            },
          });
          const scope = releaseReviewScope(ORG, owner);
          const ready = yield* Deferred.make<void, string>();
          completed.set(scope, ready);
          event(store, scope, { kind: "demand", demanded: true });
          yield* reader([scope]);
          yield* Deferred.await(ready);
          expect(
            hqReleaseReview.derive(readsOfState(store.state()), { orgId: ORG, owner }),
          ).toMatchObject({ kind: "ready", plan: { candidateKey }, request: { groupHead: sha } });
          store.dispatch({ kind: "release", now: 0, scopes: [scope] });
          yield* reader([]);
        });
        yield* review("candidate-A");
        yield* review("candidate-A", "b".repeat(40));
        yield* review("candidate-B");
        expect(seen).toEqual(["candidate-A", "candidate-B"]);
      }),
    ),
);

// witness: packages/client-runtime/src/data/projections/appWork.ts | if (!sameValue(row, after.get(key))) return false; → if (!after.has(key)) return false;
it("PJ196: Work publishes a changed row even when HQ keeps the same phase lists", () => {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  start(store, workScope);
  readWork(store, work, [row]);
  const view = store.data.project(appWork, { orgId: ORG, appId });
  const seen: Array<ReadonlyArray<string> | undefined> = [];
  const stop = registry.subscribe(view, ({ rows }) => seen.push(rows.get(key(1))?.busy), {
    immediate: true,
  });
  try {
    readWork(store, work, [{ ...row, busy: ["stage"] }], 2);
    expect(seen).toEqual([[], ["stage"]]);
  } finally {
    stop();
  }
});

// witness: packages/client-runtime/src/data/projections/appWork.ts | const acceptedByName = changePastActor(row.acceptedBy, reader); → const acceptedByName = changePastActor(row.askedOf, reader);
it("PJ199: Checked Work names the accepter and the person asked to merge before change detail arrives", () => {
  const store = makeAccountStore(AtomRegistry.make());
  for (const input of membershipInputs("OWNER")) store.dispatch(input);
  const roster = membersScope(ORG);
  start(store, roster);
  store.dispatch({
    kind: "baseline-commit",
    scope: roster,
    generation: 1,
    via: "zerops-read",
    members: [ORG],
    rows: [
      {
        family: "organizationMembers",
        id: ORG,
        revision: { kind: "zerops", version: null },
        value: [
          { id: "robin-member", userId: "robin", status: "ACTIVE", user: { firstName: "Robin" } },
        ],
      },
    ],
  });
  event(store, roster, { kind: "baseline-committed" });
  start(store, workScope);
  const checked = { ...row, state: "checked" as const };
  readWork(store, { ...work, phases: { ...work.phases, checked: [key(1), key(2)], merged: [] } }, [
    { ...checked, acceptedBy: "user", askedOf: "robin" },
    {
      ...checked,
      change: { repo: "api", number: 2 },
      acceptedBy: "robin",
      askedOf: "user",
      ask: { kind: "merge", since: time },
    },
  ]);
  const { rows } = projected(store);
  expect(rows.get(key(1))).toMatchObject({
    acceptedByName: "you",
    askedOfName: "Robin",
    ask: null,
  });
  expect(rows.get(key(2))).toMatchObject({
    acceptedByName: "Robin",
    askedOfName: "you",
    ask: { kind: "merge" },
  });
});

// witness: packages/client-runtime/src/zerops/work/workStep.ts | const standing = row.standing ?? undefined; → const standing = row.detail?.standing;
it("PJ210: Checked Work waiting on checks classifies from its own standing before detail arrives", () => {
  const store = makeAccountStore(AtomRegistry.make());
  start(store, workScope);
  readWork(store, { ...work, phases: { ...work.phases, checked: [key(1)], merged: [] } }, [
    {
      ...row,
      state: "checked",
      standing: { draft: null, change: { kind: "merge-waits", reason: "checks" } },
    },
  ]);
  const checked = projected(store).rows.get(key(1))!;
  expect(workStep(checked, {}, { mateName: "Wren", person: () => undefined })).toMatchObject({
    cell: "C6",
    waits: false,
  });
});

// witness: packages/client-runtime/src/data/projections/appWork.ts | row.conversations.length === 1 ? row.conversations[0] : undefined → row.conversations[0]
it("PJ211: Work links directly to the conversation only when HQ names one holder conversation", () => {
  const store = makeAccountStore(AtomRegistry.make());
  start(store, workScope);
  readWork(store, work, [
    { ...row, conversations: ["checkout"] },
    { ...row, change: { repo: "api", number: 2 }, conversations: ["main", "follow-up"] },
    { ...row, change: { repo: "api", number: 3 } },
  ]);
  const { rows } = projected(store);
  expect(rows.get(key(1))?.conversationId).toBe("checkout");
  expect(rows.get(key(2))?.conversations).toEqual(["main", "follow-up"]);
  expect(rows.get(key(2))?.conversationId).toBeUndefined();
  expect(rows.get(key(3))?.conversationId).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/appWork.ts | if (offer == null || !offer.gate.allow || offer.inFlight !== null) return []; → if (offer == null || offer.inFlight !== null) return [];
it("PJ232: The release offer reads navigation's offer, its count and HQ's gate, while no application's Work is held; breaks: the menu and the overview say no release is ready unless every application's Work is held, or offer one HQ's gate refuses", () => {
  const store = makeAccountStore(AtomRegistry.make());
  for (const input of [
    ...liveProjects(ORG, [{ id: "stage" }, { id: "prod" }]),
    ...membershipInputs("OWNER"),
  ])
    store.dispatch(input);
  const scope = hqAppsScope(ORG);
  const offer = {
    head: sha,
    suggestion: "v1.0.0",
    summary: { subjects: ["Checkout"], changeCount: 2, total: 2, more: 0, atLeast: false },
    gate: { allow: true },
    inFlight: null,
  } as const;
  const app = (releaseOffer: HqAppValue["releaseOffer"], revision: number) => {
    store.dispatch({ kind: "baseline-begin", scope, generation: 1 });
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation: 1,
      via: "hq-stream",
      members: [appId],
      rows: [
        {
          family: "hqApp",
          id: appId,
          revision: { kind: "hq", incarnation: "test", revision },
          value: {
            id: appId,
            name: "Shop",
            createdAt: time,
            contents: { empty: false, deletingProjectIds: [] },
            projectIds: ["stage", "prod"],
            environments: [
              {
                id: HqEnvironmentId.make("prod"),
                name: "Production",
                tier: "production",
                target: { kind: "zerops", projectId: ProjectId.make("prod") },
                jobs: [],
                sources: ["main"],
                order: 1,
                keyHeld: true,
                keyInvalid: false,
                birth: null,
                release: null,
              },
            ],
            releaseOffer,
          },
        },
      ],
    });
    event(store, scope, { kind: "baseline-committed" });
    return releaseOffers.derive(readsOfState(store.state()), ORG);
  };
  start(store, scope);
  expect(app(offer, 1)).toEqual([[appId, 2]]);
  expect(app({ ...offer, gate: { allow: false, reason: "Nothing new to release." } }, 2)).toEqual(
    [],
  );
  expect(readsOfState(store.state()).stream(workScope).demanded).toBe(false);
});
