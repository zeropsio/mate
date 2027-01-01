import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqWork, HqWorkRow } from "@t3tools/shared/hqWork";
import type { HqOperation } from "../../zerops/hq/client.ts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import { AtomRegistry } from "effect/reactivity";
import { expect, it } from "@effect/vitest";

import { liveProjects, liveServices, ORG } from "../__fixtures__/account.ts";
import { membershipInputs } from "../__fixtures__/membership.ts";
import { RELEASE_FROM_ROOT } from "../../zerops/release.ts";
import { workStep } from "../../zerops/work/workStep.ts";
import { makeHqPictureReads } from "../adapters/hqPictures.ts";
import { hqAppDetailScope } from "../families/hqAppDetail.ts";
import { appWorkRecordId, hqAppWorkFamily, hqAppWorkScope } from "../families/hqAppWork.ts";
import { changeMetadataScope } from "../families/hqChangeMetadata.ts";
import { changeReadId, changeReadOwner } from "../families/hqChangeRead.ts";
import {
  hqAppDeploysFamily,
  hqAppDeploysScope,
  hqAppReleasesScope,
  hqAppsScope,
  hqStructuresScope,
  type HqAppReleasesValue,
} from "../families/hqNavigation.ts";
import { membersScope } from "../families/organizationMembers.ts";
import { releaseReviewOwner, releaseReviewScope } from "../families/hqReleaseReview.ts";
import type { ScopeKey } from "../model.ts";
import type { Row } from "../reducer.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { appWork, appWorkRows, namedWork } from "./appWork.ts";
import { openDrafts } from "./work/index.ts";
import { projectRelease, releaseOffers } from "./project/index.ts";
import { hqChangeMetadata, UNREAD_REVIEW } from "./hqChangeMetadata.ts";
import { KIT_CHANGE } from "./work/__fixtures__/changeSheet.ts";
import { hqReleaseReview } from "./hqReleaseReview.ts";

const appId = "shop";
const workScope = hqAppWorkScope(ORG, appId);
const key = (number: number) => `c:${number}`;
const sha = "a".repeat(40);
const time = "2026-12-03T08:00:00Z";
const work = {
  phases: { making: [], checked: [], live: null },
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
  change: 1,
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

// witness: packages/client-runtime/src/data/projections/appWork.ts | unreadRow(key, fact.kind === "known" || !liveKeys.has(key) ? undefined : live), → unreadRow(key),
it("PJ194: Work counts HQ’s exact membership, keeps a bad row beside the readable rows and holds no row for a key none of its lists names", () => {
  const store = makeAccountStore(AtomRegistry.make());
  start(store, workScope);
  const current = { tag: "v1.1.0", at: time };
  const stands = { stage: true, release: null, reason: null, liveIn: "v1.1.0" };
  readWork(
    store,
    {
      ...work,
      phases: { ...work.phases, checked: [key(2)], live: [key(4), key(6)] },
      live: current,
    },
    [
      { ...row, at: time },
      null,
      { ...row, state: "future-state", title: "Export" },
      undefined,
      { ...row, change: 5, state: "ended" },
      { ...row, change: 6, stands, state: "live" },
    ],
  );
  const view = projected(store);
  const carried = appWorkRows(view, view.answer?.release.carries);
  expect(carried.map(({ key, state }) => [key, state])).toEqual([
    [key(1), "merged"],
    [key(3), "unknown"],
  ]);
  expect(carried[0]?.updatedAt).toBe(time);
  expect(view.rows.get(key(2))?.state).toBe("unknown");
  expect(view.rows.get(key(4))).toMatchObject({ state: "live", liveAt: current.at });
  expect(view.rows.get(key(6))).toMatchObject({
    state: "live",
    liveTag: current.tag,
    liveAt: current.at,
    stands,
  });
  // The ended change HQ still sends a row for is named by no list: its own record names it.
  expect([...view.rows.keys()].toSorted()).toEqual([key(1), key(2), key(3), key(4), key(6)]);
});

// witness: packages/shared/src/hqWorkVerdict.ts | "not-production", → "not_production",
it("PJ305: Work keeps its lists and rows for every code HQ's protocol names for the release gate, a merged row's standing and its reach; breaks: one code HQ sends that this build does not decode, such as not-production, empties the Work panel of its phases, release and rows", () => {
  // zeropsio/mate-hq:spec/protocol.md, Application work: `release.reason`, `stands.reason`, `reach.reason`.
  const gates = [
    "first-setup",
    "outside-production",
    "pending",
    "in-flight",
    "no-group-main",
    "nothing-merged",
    "nothing-new",
    "git-unsettled",
    "git-credential",
  ] as const;
  const standings = [
    "outside-candidate",
    "not-production",
    "no-candidate",
    "outside-production",
    "history-unknown",
  ] as const;
  const reaches = ["outside-production", "not-production"] as const;
  for (const [i, gate] of gates.entries()) {
    const store = makeAccountStore(AtomRegistry.make());
    start(store, workScope);
    const standing = standings[i % standings.length]!;
    readWork(
      store,
      {
        ...work,
        phases: { ...work.phases, checked: [key(2)] },
        release: { ...work.release, gate: "closed", reason: gate },
      },
      [
        {
          ...row,
          stands: { stage: true, release: "not-carried", reason: standing, liveIn: null },
          reach: { production: false, reason: reaches[i % reaches.length]! },
        },
        { ...row, change: 2, state: "checked", title: "Search" },
      ],
    );
    const view = projected(store);
    expect(view.answer?.release.reason).toBe(gate);
    expect(view.answer?.phases.checked).toEqual([key(2)]);
    expect(view.rows.get(key(1))).toMatchObject({
      title: "Checkout",
      stands: { reason: standing },
    });
    expect(view.rows.get(key(2))?.title).toBe("Search");
  }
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
      phases: { making: ["t:taken"], checked: [key(3)], live: null },
      notStarted: ["t:queued"],
      release: { ...work.release, carries: [] },
    },
    [
      { ...row, change: null, task: "taken", state: "making", holder, mate: "theo" },
      { ...row, change: null, task: "queued", state: "notStarted", mate: "theo" },
      {
        ...row,
        change: 3,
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

// witness: packages/client-runtime/src/data/families/hqReleaseReview.ts |   JSON.stringify([orgId, owner]); →   JSON.stringify([orgId, releaseReviewRequest(owner)?.request.candidateKey ?? owner]);
it.effect(
  "PJ-REVIEW-HEAD: Reopening the same release request keeps its review, and a head that moved under the same candidate is reviewed anew, as a new candidate is; breaks: the sheet shows the review HQ gave an older head of main",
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
                tags: [],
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
          ).toMatchObject({ kind: "ready", plan: { candidateKey }, request: { groupHead } });
          store.dispatch({ kind: "release", now: 0, scopes: [scope] });
          yield* reader([]);
        });
        yield* review("candidate-A");
        yield* review("candidate-A");
        yield* review("candidate-A", "b".repeat(40));
        yield* review("candidate-B");
        expect(seen).toEqual(["candidate-A", "candidate-A", "candidate-B"]);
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
  readWork(store, { ...work, phases: { ...work.phases, checked: [key(1), key(2)] } }, [
    { ...checked, acceptedBy: "user", askedOf: "robin" },
    {
      ...checked,
      change: 2,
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
  readWork(store, { ...work, phases: { ...work.phases, checked: [key(1)] } }, [
    {
      ...row,
      state: "checked",
      standing: { draft: null, change: { kind: "merge-waits", reason: "checks" } },
    },
  ]);
  const checked = projected(store).rows.get(key(1))!;
  expect(workStep(checked, { mateName: "Wren", person: () => undefined })).toMatchObject({
    cell: "C6",
    waits: false,
  });
});

// witness: packages/client-runtime/src/data/projections/appWork.ts | row.conversations.length === 1 ? row.conversations[0] : undefined → row.conversations[0]
it("PJ211: Work links directly to the conversation only when HQ names one holder conversation", () => {
  const store = makeAccountStore(AtomRegistry.make());
  start(store, workScope);
  readWork(store, { ...work, phases: { ...work.phases, checked: [key(2)] } }, [
    { ...row, conversations: ["checkout"] },
    { ...row, change: 2, conversations: ["main", "follow-up"] },
    { ...row, change: 3 },
  ]);
  const { rows } = projected(store);
  expect(rows.get(key(1))?.conversationId).toBe("checkout");
  expect(rows.get(key(2))?.conversations).toEqual(["main", "follow-up"]);
  expect(rows.get(key(2))?.conversationId).toBeUndefined();
  expect(rows.get(key(3))?.conversationId).toBeUndefined();
});

const releaseOffer = {
  head: sha,
  suggestion: "v1.0.0",
  summary: { subjects: ["Checkout"], changeCount: 2, total: 2, more: 0, atLeast: false },
  gate: { allow: true },
  inFlight: null,
  releaser: { allow: true },
  fromRoot: false,
  repos: [],
} as const;

/** A store reading navigation's application and its releases, its offer set by `app`. */
function navigationStore() {
  const store = makeAccountStore(AtomRegistry.make());
  for (const input of [
    ...liveProjects(ORG, [{ id: "stage" }, { id: "prod" }]),
    ...membershipInputs("OWNER"),
  ])
    store.dispatch(input);
  const commit = (scope: ScopeKey, row: Row) => {
    store.dispatch({ kind: "baseline-begin", scope, generation: 1 });
    store.dispatch({
      kind: "baseline-commit",
      scope,
      generation: 1,
      via: "hq-stream",
      members: [appId],
      rows: [row],
    });
    event(store, scope, { kind: "baseline-committed" });
  };
  const app = (releaseOffer: HqAppReleasesValue["releaseOffer"], revision: number) => {
    const at = { kind: "hq", incarnation: "test", revision } as const;
    commit(hqAppsScope(ORG), {
      family: "hqApp",
      id: appId,
      revision: at,
      value: { id: appId, name: "Shop" },
    });
    commit(hqAppReleasesScope(ORG), {
      family: "hqAppReleases",
      id: appId,
      revision: at,
      value: { id: appId, releaseOffer, problems: [] },
    });
  };
  /** What HQ runs on the application itself: its deletion, its rename, or nothing. */
  const running = (operation: HqOperation | undefined, revision: number) =>
    commit(hqStructuresScope(ORG), {
      family: "hqStructure",
      id: appId,
      revision: { kind: "hq", incarnation: "test", revision },
      value: { id: appId, ...(operation === undefined ? {} : { operation }) },
    } as Row);
  /** The keys HQ holds for the application's Stage and Production. */
  const keys = (stage: object, production: object, revision: number) =>
    commit(hqAppDeploysScope(ORG), {
      family: "hqAppDeploys",
      id: appId,
      revision: { kind: "hq", incarnation: "test", revision },
      value: {
        id: appId,
        environments: [
          {
            tier: "stage",
            name: "Stage",
            target: { kind: "zerops", projectId: "stage" },
            ...stage,
          },
          {
            tier: "production",
            name: "Production",
            target: { kind: "zerops", projectId: "prod" },
            ...production,
          },
        ],
      },
    } as unknown as Row);
  start(store, hqAppsScope(ORG));
  start(store, hqAppReleasesScope(ORG));
  start(store, hqStructuresScope(ORG));
  return { store, app, running, keys };
}

// witness: packages/client-runtime/src/data/projections/placeOperations.ts | tier === "production" && target.kind === "zerops" → target.kind === "zerops"
it("PJ-KEYLESS-NO-RELEASE: An application whose Production has no deploy key that works offers no release and says why, and one whose Stage lost its key releases as ever; breaks: a release is pressed that nothing can deploy, or a Stage's lost key keeps what stands on it from going live", () => {
  const { store, app, keys } = navigationStore();
  start(store, hqAppDeploysScope(ORG));
  const works = { keyHeld: true, keyInvalid: false };
  const missing = { keyHeld: false, keyInvalid: false };
  const refused = { keyHeld: true, keyInvalid: true };
  app(releaseOffer, 1);
  const said = [
    [works, works],
    [missing, works],
    [refused, works],
    [works, missing],
    [works, refused],
  ].map(([stage, production], index) => {
    keys(stage!, production!, index + 1);
    const release = projectRelease.derive(readsOfState(store.state()), { orgId: ORG, appId });
    return [
      releaseOffers.derive(readsOfState(store.state()), ORG).length,
      release.offered,
      release.says,
    ];
  });
  expect(said).toEqual([
    [1, true, null],
    [1, true, null],
    [1, true, null],
    [0, false, "Mate has no deploy key for Production. Renew the key on Production's page."],
    [0, false, "Zerops refused Production's deploy key. Renew the key on Production's page."],
  ]);
});

// witness: packages/client-runtime/src/data/projections/placeOperations.ts | operation?.kind === "app_deletion" → operation?.kind === "app_gone"
it("PJ-DELETING-NO-RELEASE: An application HQ deletes offers no release, neither while the deletion runs nor while it waits for its maker, and offers it again once the deletion ended or while HQ only renames it; breaks: Release stands free for a minute on a project being deleted and HQ refuses the press", () => {
  const { store, app, running } = navigationStore();
  const offers = () => {
    const release = projectRelease.derive(readsOfState(store.state()), { orgId: ORG, appId });
    const rows = releaseOffers.derive(readsOfState(store.state()), ORG).length;
    return [rows, release.offered, release.offered ? "" : release.says];
  };
  const operation = (kind: string, more: object = {}): HqOperation => ({
    id: "op-1",
    kind,
    phase: "accepted",
    at: time,
    acceptedAt: time,
    ...more,
  });
  const failure = { step: "grants", code: "token_expired", at: time, origin: "zerops" };
  app(releaseOffer, 1);
  const said = [
    operation("app_deletion"),
    operation("app_deletion", { failure, continueBy: "u-1" }),
    operation("app_deletion", { failure }),
    operation("app_rename"),
  ].map((op, index) => {
    running(op, index + 1);
    return offers();
  });
  expect(said).toEqual([
    [0, false, "The project is being deleted."],
    [0, false, "The project is being deleted."],
    [1, true, ""],
    [1, true, ""],
  ]);
});

// witness: packages/client-runtime/src/data/projections/project/projectRelease.ts | offered: offer.gate.allow && offer.inFlight === null, → offered: offer.inFlight === null,
it("PJ232: The release offer reads navigation's offer, its count and HQ's gate, while no application's Work is held; breaks: the menu and the overview say no release is ready unless every application's Work is held, or offer one HQ's gate refuses", () => {
  const { store, app } = navigationStore();
  const offered = () => releaseOffers.derive(readsOfState(store.state()), ORG);
  app(releaseOffer, 1);
  expect(offered()).toEqual([[appId, { count: 2 }]]);
  app({ ...releaseOffer, gate: { allow: false, reason: "Nothing new to release." } }, 2);
  expect(offered()).toEqual([]);
  expect(readsOfState(store.state()).stream(workScope).demanded).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/project/projectRelease.ts | ? { commits: { count: offer.summary.total, atLeast: offer.summary.atLeast } } → ? {}
it("PJ-RELEASE-OF-COMMITS: A release HQ offers with commits and no change says how many commits it carries, and one HQ's gate refuses says none; breaks: a project's card invites to release 0 changes", () => {
  const { store, app } = navigationStore();
  const offered = () => releaseOffers.derive(readsOfState(store.state()), ORG);
  const pushed = { ...releaseOffer, summary: { total: 1, changeCount: 0, atLeast: false } };
  app(pushed, 1);
  expect(offered()).toEqual([[appId, { count: 0, commits: { count: 1, atLeast: false } }]]);
  app({ ...pushed, gate: { allow: false, reason: "nothing-new" } }, 2);
  const read = projectRelease.derive(readsOfState(store.state()), { orgId: ORG, appId });
  expect(read.commits).toBeUndefined();
});

// witness: packages/client-runtime/src/data/projections/project/projectRelease.ts | : (releaseOfferWords(offer) ?? null), → : offer.gate.reason,
it("PJ306: The release offer says its gate in the web's words from HQ's codes: an open one HQ counts from the root says a release takes all of main, a closed one says why, naming the release under way or what Production runs and the repositories the merged changes are in, and a reader HQ refuses reads that refusal; breaks: the Board offers Release without saying it takes all of main, or hides why HQ offers none", () => {
  const { store, app } = navigationStore();
  const read = () => projectRelease.derive(readsOfState(store.state()), { orgId: ORG, appId });
  const closed = (reason: string) => ({ allow: false, reason }) as const;
  app({ ...releaseOffer, fromRoot: true }, 1);
  expect(read()).toMatchObject({
    offered: true,
    says: "Mate can't tell which of these Production already has · a release takes everything merged",
  });
  const says: ReadonlyArray<[HqAppReleasesValue["releaseOffer"], string]> = [
    [
      { ...releaseOffer, gate: closed("nothing-new"), runs: ["dakar"], elsewhere: ["firma"] },
      "Production runs only dakar · the merged changes are in firma, which it does not run.",
    ],
    [
      { ...releaseOffer, gate: closed("nothing-new"), elsewhere: ["firma", "zeta"] },
      "The merged changes are in firma and zeta, which Production does not run.",
    ],
    [{ ...releaseOffer, gate: closed("nothing-new") }, "Production already runs what is merged."],
    [{ ...releaseOffer, gate: closed("in-flight"), inFlight: "v1.4.0" }, "Releasing v1.4.0…"],
    [
      { ...releaseOffer, gate: closed("first-setup") },
      "No Production yet: putting the app live makes it.",
    ],
    [
      { ...releaseOffer, gate: closed("not_releaser") },
      "You need more than Read access to production to release.",
    ],
  ];
  says.forEach(([offer, words], index) => {
    app(offer, index + 2);
    expect(read()).toMatchObject({ refused: true, says: words });
  });
  app(releaseOffer, 9);
  expect(read()).toMatchObject({ offered: true, says: null });
});

// witness: packages/client-runtime/src/data/projections/project/projectRelease.ts | }).kind === "untold", → }).kind !== "ours",
it("PJ-UNTOLD: Where HQ counts a release from the root, only a Production that runs a version HQ records no deploy of leaves untold what it already has: one that runs nothing yet has none of it, a part HQ put there is told, and while Zerops' services are read nothing is claimed; breaks: a fresh Production's first release says some of its changes may be live already", () => {
  const production = (live: ReadonlyArray<string>) => {
    const job = {
      id: "job",
      kind: "deploy",
      sha,
      state: "live",
      cause: "release",
      ref: "v1.0.0",
      reason: null,
      appVersionId: "v1",
      processId: null,
      verifiedVersionId: null,
      evidence: null,
      requestedBy: null,
      at: time,
      endedAt: time,
      supersededBy: null,
    };
    const decoded = hqAppDeploysFamily.hq!.decode(
      {
        environments: [
          {
            id: "env-prod",
            name: "production",
            tier: "production",
            target: { kind: "zerops", projectId: "prod" },
            sources: ["release"],
            order: 1,
            keyHeld: true,
            keyInvalid: false,
            jobs: [],
            release: null,
            birth: null,
            services: live.map((service) => ({
              service,
              latest: { ...job, service },
              live: { ...job, service },
            })),
            inFlight: false,
            creationsFailed: [],
          },
        ],
        rollouts: [],
      },
      appId,
      undefined,
    )!;
    return decoded;
  };
  const read = (
    live: ReadonlyArray<string>,
    runs: Readonly<Record<string, string | null>> | undefined,
  ) => {
    const { store, app } = navigationStore();
    app({ ...releaseOffer, fromRoot: true }, 1);
    start(store, hqAppDeploysScope(ORG));
    store.dispatch({
      kind: "baseline-commit",
      scope: hqAppDeploysScope(ORG),
      generation: 1,
      via: "hq-stream",
      members: [appId],
      rows: [
        {
          family: "hqAppDeploys",
          id: appId,
          revision: { kind: "hq", incarnation: "test", revision: 1 },
          value: production(live),
        },
      ],
    });
    if (runs !== undefined)
      for (const input of [
        ...liveProjects(ORG, [{ id: "prod" }]),
        ...liveServices(
          ORG,
          Object.entries(runs).map(([name, version]) => ({
            id: name,
            projectId: "prod",
            name,
            status: "ACTIVE",
            activeAppVersion: version === null ? null : { id: version },
          })),
        ),
      ])
        store.dispatch(input);
    const key = { orgId: ORG, appId };
    const reads = readsOfState(store.state());
    expect(projectRelease.demand?.(reads, key)).toEqual([
      { family: "service", listing: "project-services", ownerId: "prod" },
    ]);
    const { offered, fromRoot, says } = projectRelease.derive(reads, key);
    expect(offered).toBe(true);
    expect(says).toBe(fromRoot ? RELEASE_FROM_ROOT : null);
    return fromRoot;
  };
  expect(read([], { web: null, db: null })).toBe(false);
  expect(read([], { web: "by-hand" })).toBe(true);
  expect(read(["web"], { web: "v1", api: null })).toBe(false);
  expect(read(["web"], { web: "v1", api: "by-hand" })).toBe(true);
  expect(read([], undefined)).toBe(false);
});

// witness: packages/client-runtime/src/data/projections/project/projectRelease.ts |     halves: halves ?? null, →     halves: null,
it("PJ-HALVES: An open gate's HQ words on a change merged in only some of its repositories are read as its halves, past HQ's from-root note, and said after the web's from-root words; breaks: \"#2 merged in dakar, not in firma\" is dropped where HQ counts from the root, or read as the from-root note", () => {
  const { store, app } = navigationStore();
  const read = () => projectRelease.derive(readsOfState(store.state()), { orgId: ORG, appId });
  const half = "#2 merged in dakar, not in firma";
  const hqNote =
    "Mate can't tell which of these Production already has · a release takes all of main";
  app(
    {
      ...releaseOffer,
      fromRoot: true,
      repos: [],
      gate: { allow: true, reason: `${hqNote} · ${half}` },
    },
    1,
  );
  expect(read()).toMatchObject({
    offered: true,
    halves: half,
    says: `${RELEASE_FROM_ROOT} · ${half}`,
  });
  app({ ...releaseOffer, gate: { allow: true, reason: half } }, 2);
  expect(read()).toMatchObject({ offered: true, halves: half, says: half });
  app({ ...releaseOffer, fromRoot: true, gate: { allow: true, reason: hqNote } }, 3);
  expect(read()).toMatchObject({ halves: null, says: RELEASE_FROM_ROOT });
  app({ ...releaseOffer, fromRoot: true, gate: { allow: true, reason: RELEASE_FROM_ROOT } }, 4);
  expect(read()).toMatchObject({ halves: null, says: RELEASE_FROM_ROOT });
});

// witness: packages/client-runtime/src/data/projections/appWork.ts | if (change === null || detail.read !== "read") continue; → if (change === null || detail.read === "read") continue;
it("PJ241: A named change takes its Work title from its own record, the application's detail or else its own metadata once that detail is read, never from Work's lists; breaks: an old change's chat card shows only its number", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const verdict = (number: number, title: string) =>
    ({ key: key(number), title, state: "merged", stands: null }) as const;
  const record = (number: number, title: string) =>
    ({
      appId,
      repos: [
        {
          repo: "api",
          head: sha,
          mergedSha: sha,
          landedHead: sha,
          mergeability: "already_merged",
          behind: false,
        },
      ],
      number,
      mateProjectId: "fern",
      title: `Branch title ${String(number)}`,
      body: "",
      state: "merged",
      openedAt: time,
      mergedAt: time,
      closedAt: null,
      updatedAt: time,
      comments: 0,
      standing: { draft: null, change: { kind: "merged", reason: "in Mate" } },
      may: [],
      asks: false,
      work: verdict(number, title),
      open: null,
    }) satisfies HqChange;
  const named = (keys: ReadonlyArray<string>) =>
    namedWork.derive(readsOfState(store.state()), { orgId: ORG, appId, keys });
  const owner = changeReadOwner({ link: { appId, number: 9 } });

  const detailScope = hqAppDetailScope(ORG, appId);
  start(store, detailScope);
  store.dispatch({
    kind: "baseline-commit",
    scope: detailScope,
    generation: 1,
    via: "hq-stream",
    members: [`${appId}/changes`],
    rows: [
      {
        family: "hqAppDetail",
        id: `${appId}/changes`,
        revision: { kind: "hq", incarnation: "test", revision: 1 },
        value: { kind: "changes", value: [record(1, "Checkout")], unread: 0 },
      },
    ],
  });
  event(store, detailScope, { kind: "baseline-committed" });
  expect(named([key(1), key(9)])).toEqual({
    works: new Map([[key(1), verdict(1, "Checkout")]]),
    unlisted: [owner],
  });

  const metadataScope = changeMetadataScope(ORG, owner);
  start(store, metadataScope);
  store.dispatch({
    kind: "baseline-commit",
    scope: metadataScope,
    generation: readsOfState(store.state()).stream(metadataScope).generation,
    via: "hq-stream",
    members: [changeReadId(ORG, owner)],
    rows: [
      {
        family: "hqChangeMetadata",
        id: changeReadId(ORG, owner),
        revision: { kind: "hq", incarnation: "test", revision: 1 },
        value: {
          change: record(9, "Export invoices"),
          review: {
            mergeBase: null,
            files: null,
            filesTruncated: false,
            conflictPaths: [],
            commits: null,
            commitsTruncated: false,
          },
        },
      },
    ],
  });
  const { works } = named([key(1), key(9)]);
  expect([...works].map(([at, work]) => [at, work.title])).toEqual([
    [key(1), "Checkout"],
    [key(9), "Export invoices"],
  ]);
});

// witness: packages/client-runtime/src/data/projections/hqChangeMetadata.ts | own.lastMerger === undefined ? listed : → own.lastMerger === undefined ? own :
it("PJ-SHEETSTAGE: A change's sheet stands its change as the application's detail lists it, keeping its own read's review, so a merge HQ pushes moves the sheet with the Board; breaks: after Merge the sheet still offers Merge while the Board lists the change merged", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const change = (merged: boolean) =>
    ({
      appId,
      repos: [
        {
          repo: "api",
          head: sha,
          mergedSha: merged ? sha : null,
          landedHead: merged ? sha : null,
          mergeability: merged ? "already_merged" : "clean",
          behind: false,
        },
      ],
      number: 9,
      mateProjectId: "fern",
      title: "Export invoices",
      body: "",
      state: merged ? "merged" : "open",
      openedAt: time,
      mergedAt: merged ? time : null,
      closedAt: null,
      updatedAt: time,
      comments: 0,
      standing: { draft: null, change: merged ? { kind: "merged", reason: "in Mate" } : null },
      may: [],
      asks: false,
      open: null,
    }) satisfies HqChange;
  const review = {
    mergeBase: sha,
    files: null,
    filesTruncated: false,
    conflictPaths: [],
    commits: null,
    commitsTruncated: false,
  };
  const owner = changeReadOwner({ link: { appId, number: 9 } });
  const metadataScope = changeMetadataScope(ORG, owner);
  start(store, metadataScope);
  store.dispatch({
    kind: "baseline-commit",
    scope: metadataScope,
    generation: readsOfState(store.state()).stream(metadataScope).generation,
    via: "hq-stream",
    members: [changeReadId(ORG, owner)],
    rows: [
      {
        family: "hqChangeMetadata",
        id: changeReadId(ORG, owner),
        revision: { kind: "hq", incarnation: "test", revision: 1 },
        value: { change: change(false), review },
      },
    ],
  });
  const detailScope = hqAppDetailScope(ORG, appId);
  start(store, detailScope);
  store.dispatch({
    kind: "baseline-commit",
    scope: detailScope,
    generation: 1,
    via: "hq-stream",
    members: [`${appId}/changes`],
    rows: [
      {
        family: "hqAppDetail",
        id: `${appId}/changes`,
        revision: { kind: "hq", incarnation: "test", revision: 1 },
        value: { kind: "changes", value: [change(true)], unread: 0 },
      },
    ],
  });
  event(store, detailScope, { kind: "baseline-committed" });
  expect(hqChangeMetadata.derive(readsOfState(store.state()), { orgId: ORG, owner })).toMatchObject(
    { kind: "read", detail: { change: { state: "merged" }, review } },
  );
});

// Production, 27 Dec: the read a Merge asked for answered 23 ms before the application's detail listed the change its check had passed on.
// witness: packages/client-runtime/src/data/projections/hqChangeMetadata.ts |   const listed = navigationRowDrawn(inList, own); →   const listed = inList;
it("PJ-CHANGENEWER: A change read ahead of the application's detail stands as that read says until the detail lists it as new, and the detail's word holds once it is as new; breaks: a Merge pressed the second its Preview passes is never sent, its fresh record hidden behind the older list", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const before = "2026-12-27T20:47:54.107Z";
  const passed = "2026-12-27T20:47:55.028Z";
  const change = (updatedAt: string, title = "Export invoices") =>
    ({
      ...KIT_CHANGE,
      appId,
      number: 9,
      title,
      updatedAt,
      may: updatedAt === before ? ["review"] : ["review", "merge"],
    }) satisfies HqChange;
  const owner = changeReadOwner({ link: { appId, number: 9 } });
  const metadataScope = changeMetadataScope(ORG, owner);
  const detailScope = hqAppDetailScope(ORG, appId);
  let revision = 0;
  const list = (value: HqChange) => {
    start(store, detailScope);
    store.dispatch({
      kind: "baseline-commit",
      scope: detailScope,
      generation: readsOfState(store.state()).stream(detailScope).generation,
      via: "hq-stream",
      members: [`${appId}/changes`],
      rows: [
        {
          family: "hqAppDetail",
          id: `${appId}/changes`,
          revision: { kind: "hq", incarnation: "test", revision: (revision += 1) },
          value: { kind: "changes", value: [value], unread: 0 },
        },
      ],
    });
    event(store, detailScope, { kind: "baseline-committed" });
  };
  const shown = () => {
    const read = hqChangeMetadata.derive(readsOfState(store.state()), { orgId: ORG, owner });
    return read.kind === "read"
      ? { may: read.detail.change.may, title: read.detail.change.title }
      : read.kind;
  };
  list(change(before));
  start(store, metadataScope);
  store.dispatch({
    kind: "baseline-commit",
    scope: metadataScope,
    generation: readsOfState(store.state()).stream(metadataScope).generation,
    via: "hq-stream",
    members: [changeReadId(ORG, owner)],
    rows: [
      {
        family: "hqChangeMetadata",
        id: changeReadId(ORG, owner),
        revision: { kind: "hq", incarnation: "test", revision: 1 },
        value: { change: change(passed), review: UNREAD_REVIEW },
      },
    ],
  });
  expect(shown()).toEqual({ may: ["review", "merge"], title: "Export invoices" });
  list(change(passed, "Export all invoices"));
  expect(shown()).toEqual({ may: ["review", "merge"], title: "Export all invoices" });
});

// witness: packages/client-runtime/src/data/projections/work/index.ts | ? stepStanding({ ...step, state }) → ? stepStanding({ ...step, state: "making" })
it("PJ302: Each open Draft HQ lists stands as its work card stands it, from its Work row, and one HQ has not stood yet has no stop; breaks: the Overview says a Draft stands elsewhere than its card and the menu", () => {
  const store = makeAccountStore(AtomRegistry.make());
  const open = (number: number) =>
    ({
      appId,
      repos: [
        {
          repo: "api",
          head: sha,
          mergedSha: null,
          landedHead: null,
          mergeability: "clean",
          behind: false,
        },
      ],
      number,
      mateProjectId: "fern",
      title: `Branch title ${String(number)}`,
      body: "",
      state: "open",
      openedAt: time,
      mergedAt: null,
      closedAt: null,
      updatedAt: time,
      comments: 0,
      standing: { draft: null, change: null },
      may: [],
      asks: false,
      open: null,
    }) satisfies HqChange;
  const detailScope = hqAppDetailScope(ORG, appId);
  start(store, detailScope);
  store.dispatch({
    kind: "baseline-commit",
    scope: detailScope,
    generation: 1,
    via: "hq-stream",
    members: [`${appId}/changes`],
    rows: [
      {
        family: "hqAppDetail",
        id: `${appId}/changes`,
        revision: { kind: "hq", incarnation: "test", revision: 1 },
        value: { kind: "changes", value: [open(1), open(2), open(3)], unread: 0 },
      },
    ],
  });
  event(store, detailScope, { kind: "baseline-committed" });
  start(store, workScope);
  readWork(store, { ...work, phases: { making: [key(1)], checked: [key(2)], live: null } }, [
    { ...row, title: "Contact page", state: "making", ask: { kind: "accept", since: time } },
    {
      ...row,
      change: 2,
      title: "Search",
      state: "checked",
      ask: { kind: "merge", since: time },
    },
  ]);
  const drafts = openDrafts.derive(readsOfState(store.state()), { orgId: ORG, appId });
  expect(
    drafts?.map(({ number, title, standing }) => [number, title, standing?.stop, standing?.waits]),
  ).toEqual([
    [1, "Contact page", 1, true],
    [2, "Search", 2, true],
    [3, "Change #3", undefined, undefined],
  ]);
  expect(drafts?.[0]?.standing?.word).toBe("Ready to accept");
});
