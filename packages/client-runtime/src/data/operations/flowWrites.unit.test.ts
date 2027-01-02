import { handOffers } from "@t3tools/shared/__fixtures__/changeOffers";
import { expect, it } from "@effect/vitest";
import { it as plainIt } from "vite-plus/test";
import {
  ReleaseServicePlan,
  type HqGitReleasePreflight,
  type Release,
} from "@t3tools/shared/hqRelease";
import { HqEnvironmentId } from "@t3tools/contracts";
import { HqChange, MergeVersionReceipt, type HqChangePress } from "@t3tools/shared/hqChanges";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";
import * as Fiber from "effect/Fiber";
import * as Schema from "effect/Schema";
import { AtomRegistry } from "effect/reactivity";
import { mountRoster } from "../../zerops/testing/accountRoster.ts";
import { gitReleaseReviewed, gitTagPushes } from "../../zerops/release.ts";
import { makeHqApi } from "../../zerops/hq/client.ts";
import { askingPeople, changeReviewActions, changeReviewReceipt } from "../../zerops/changeAct.ts";
import { changeReviewLook } from "../../zerops/draftLook.ts";
import { readyNext } from "../../zerops/__fixtures__/nextRelease.ts";
import { seedHqNavigation } from "../__fixtures__/hqNavigation.ts";
import {
  CHANGE_LINK,
  CHANGE_PRESSES,
  CHANGE_REFUSALS,
  DRAFT_CHANGE,
  HQ_STANDING_UNAVAILABLE,
  PROTOCOL_2_CORE,
} from "../__fixtures__/hqProtocol2.ts";
import { ORG } from "../__fixtures__/account.ts";
import { afterResends } from "../__fixtures__/operations.ts";
import { hqAppDetailScope, type HqAppDetailValue } from "../families/hqAppDetail.ts";
import { hqAppWorkScope } from "../families/hqAppWork.ts";
import { hqAppChangesScope, hqAppsScope } from "../families/hqNavigation.ts";
import { hqProtocolScope } from "../families/hqProtocol.ts";
import { projectFlow } from "../projections/projectFlow.ts";
import { operationProgress } from "../projections/operation.ts";
import { operationEnd, operationStop } from "../projections/operationEnd.ts";
import { linkKeys, type LinkKey, type ScopeKey } from "../model.ts";
import type { StreamEvent } from "../streamMachine.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import { hqDeliveryKey } from "./applied.ts";
import { holdStandingDemands } from "./standing.ts";
import { OPERATION_KINDS, operationKind } from "./kinds.ts";
import { PROJECT_PRESS_KINDS } from "./projectPress.ts";
import type { SavedPress } from "./kind.ts";
import { makeOperations, type PressEvent } from "./coordinator.ts";
import { makeHqExecutor, type HqWrites } from "./executors/hq.ts";
import {
  changePressDrawn,
  releaseRequestOf,
  UNREVIEWED_CANDIDATE,
  type ChangePressIntent,
} from "./flowWrites.ts";
const SHA = "a".repeat(40);
const HEAD = "b".repeat(40);
let revision = 0;
/** HQ's app-detail stream saying records of the Git production's application. */
function detail(
  store: AccountStore,
  records: Readonly<Record<string, HqAppDetailValue>>,
  cursor?: string,
) {
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: [{ scope: hqAppDetailScope("org", "shop"), generation: 0 }],
    reset: false,
    ...(cursor === undefined
      ? {}
      : { hq: { key: hqDeliveryKey(ORG, { kind: "app-detail", appId: "shop" }), cursor } }),
    rows: Object.entries(records).map(([id, value]) => ({
      family: "hqAppDetail",
      id: `shop/${id}`,
      revision: { kind: "hq", incarnation: "i", revision: (revision += 1) },
      value,
    })),
    removals: [],
  });
}

function submitThroughHq(store: AccountStore, writes: Partial<HqWrites>) {
  return makeOperations({
    store,
    makeId: () => "r1",
    executors: {
      hq: makeHqExecutor({
        apiOf: () => writes as HqWrites,
      }),
    },
  });
}
const progress = (store: AccountStore) =>
  operationProgress.derive(readsOfState(store.state()), "r1");

// witness: packages/client-runtime/src/data/operations/flowWrites.ts | return listed.state === "approved" → return listed.state === "refused"
it.effect("OP36: A release HQ records as refused ends failed, in HQ's words", () =>
  Effect.gen(function* () {
    const store = makeAccountStore(AtomRegistry.make());
    const made: Release = {
      tag: "v1.0.1",
      sha: SHA,
      entries: [{ service: "api", sha: SHA }],
      by: "ada",
      at: "2026-10-06T00:00:00Z",
      state: "refused",
      reason: "Production is busy.",
      rollbackOf: null,
      effects: [],
      tags: [],
    };
    const operations = submitThroughHq(store, {
      release: async () => ({ made, deploys: undefined }),
    });
    yield* operations.submit({
      kind: "release",
      orgId: ORG,
      appId: "shop",
      tag: "v1.0.1",
      groupHead: HEAD,
      entries: [{ service: "api", sha: SHA }],
    });
    detail(store, { releases: { kind: "releases", value: [made] } });
    expect(progress(store)).toEqual({
      stage: "done",
      operationId: "v1.0.1",
      outcome: "failed",
      reason: "Production is busy.",
    });
  }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | { planHash: intent.planHash } → { planHash: intent.groupHead }
it.effect(
  "OP74: The approved creation of production services travels with the reviewed plan hash in the release to HQ",
  () =>
    Effect.gen(function* () {
      const planHash = "c".repeat(64);
      const candidateKey = "d".repeat(64);
      const entries = [{ service: "api", sha: SHA }];
      const made: Release = {
        tag: "v1.0.1",
        sha: SHA,
        entries,
        by: "ada",
        at: "2026-10-06T00:00:00Z",
        state: "approved",
        reason: null,
        rollbackOf: null,
        effects: [],
        tags: [],
      };
      const writes: unknown[] = [];
      const store = makeAccountStore(AtomRegistry.make());
      const operations = submitThroughHq(store, {
        release: async (appId, request) => {
          writes.push([appId, request]);
          return { made, deploys: undefined };
        },
      });
      const request = releaseRequestOf(
        {
          git: undefined,
          gate: { allowed: true },
          groupHead: HEAD,
          suggestion: made.tag,
          entries: [{ service: "api", commit: SHA }],
        },
        made.tag,
        {
          hash: planHash,
          candidateKey,
          vault: {
            state: "known",
            gaps: [
              {
                id: "shared:MAIL_KEY",
                key: "MAIL_KEY",
                scope: "shared",
                holder: null,
                readers: ["api"],
              },
            ],
          },
          operations: [{ kind: "create", service: "api", settings: {}, cost: "" }],
          tags: [],
        },
        "available",
        candidateKey,
      );
      if ("refused" in request) throw new Error(request.refused);
      const requestId = yield* operations.submit({ ...request, orgId: ORG, appId: "shop" });
      expect(writes).toEqual([
        [
          "shop",
          {
            requestId,
            candidateKey,
            tag: made.tag,
            groupHead: HEAD,
            entries,
            planHash,
            shownGaps: ["shared:MAIL_KEY"],
            productionShape: "available",
          },
        ],
      ]);
    }),
);
const AT = "2026-10-13T10:00:00Z";
const API = "a".repeat(40);
const GROUP = "9".repeat(40);
const ATTACHMENT = {
  environmentId: HqEnvironmentId.make("git-prod"),
  createdAt: AT,
  target: { kind: "git", branch: "production", delivery: "direct" },
} as const;
// HQ says one credential's instant two ways: its repositories trimmed, its review to the microsecond.
const REMOTE = {
  url: "https://github.com/acme/api.git",
  repositoryId: "1",
  keptAt: "2026-10-13T09:59:34.64522Z",
  keptBy: "Zerops custodian",
  expiresAt: null,
  invalidSince: null,
  via: "token" as const,
  githubAppId: null,
};
const READY: HqGitReleasePreflight = {
  repo: "api",
  ref: "refs/heads/production",
  before: null,
  sha: API,
  verdict: "ready",
  reason: null,
  checkedAt: AT,
};
const key = {
  orgId: "org",
  appId: "shop",
  hqAddress: "https://hq.test",
  viewer: { id: "org", name: "Org", membershipId: "owner", roleCode: "OWNER" },
};
function gitProduction(reviews: ReadonlyArray<HqGitReleasePreflight> | undefined, failed?: string) {
  const registry = AtomRegistry.make();
  const store = mountRoster(registry, "org", []);
  seedHqNavigation(store, "org", {
    structure: {
      ungrouped: [],
      apps: [
        {
          id: "shop",
          name: "Shop",
          projects: [],
          environments: [
            {
              id: ATTACHMENT.environmentId,
              target: ATTACHMENT.target,
              tier: "production",
              name: "production",
              sources: ["release"],
              order: 1,
              keyHeld: true,
              keyInvalid: false,
              birth: null,
              release: null,
              jobs: [],
            },
          ],
        },
      ],
    },
    releaseOffers: {
      shop: {
        head: GROUP,
        suggestion: "v0.1.0",
        summary: { total: 1, changeCount: 1, atLeast: false },
        gate: { allow: true },
        releaseTarget: ATTACHMENT,
        inFlight: null,
        releaser: { allow: true },
        fromRoot: false,
        repos: [],
      },
    },
    nextReleases: { shop: { ...readyNext, changes: 1 } },
  });
  detail(store, {
    releases: { kind: "releases", value: [] },
    repos: {
      kind: "repos",
      value: [
        {
          role: "setup",
          name: "group",
          mainHead: GROUP,
          updatedAt: AT,
          main: { branch: "main", head: GROUP, movedAt: null, movedBy: null },
        },
        {
          role: "project",
          name: "api",
          mainHead: API,
          updatedAt: AT,
          remote: REMOTE,
          main: { branch: "main", head: API, movedAt: null, movedBy: null },
        },
      ],
    },
  });
  const flow = projectFlow.derive(readsOfState(store.state()), key);
  registry.dispose();
  if (flow?.release.git === undefined) throw new Error("The Git production's flow must be read");
  return {
    ...flow,
    release: {
      ...flow.release,
      git: gitReleaseReviewed(flow.release.git, {
        entries: flow.release.entries,
        reviews,
        failed,
      }),
    },
  };
}

{
  const it = plainIt;

  // witness: packages/client-runtime/src/data/operations/flowWrites.ts | offer.git.preflight === undefined → offer.git.preflight !== undefined
  it("OP37: A Git production release waits for HQ's review of its remote branch and says what it found", () => {
    for (const [reviews, failed, refused] of [
      [undefined, undefined, UNREVIEWED_CANDIDATE],
      [[], undefined, UNREVIEWED_CANDIDATE],
      [[{ ...READY, sha: "c".repeat(40) }], undefined, UNREVIEWED_CANDIDATE],
      [
        [{ ...READY, verdict: "diverged" as const, reason: "The branch moved." }],
        undefined,
        "The branch moved.",
      ],
      [undefined, "Couldn't reach HQ.", "Couldn't reach HQ."],
    ] as const) {
      const flow = gitProduction(reviews, failed);
      expect(flow.release.git.preflight).toBeUndefined();
      expect(flow.release.gate.allowed).toBe(true);
      expect(releaseRequestOf(flow.release, "v0.1.0")).toEqual({ refused, says: false });
    }
  });

  // witness: packages/client-runtime/src/data/operations/flowWrites.ts | reviewed === undefined || plan.basis === undefined → reviewed === undefined || offer.git !== undefined
  it("OP-GIT-BASIS: A Git production's release is pressed by the basis of the review shown, whose push names the GitHub workflows its tag may start; breaks: HQ takes a press for another release than the person read", () => {
    const tagged = {
      ...READY,
      tag: {
        name: "v0.1.0",
        repository: "acme/api",
        workflows: [".github/workflows/release.yml"],
        known: true,
      },
    };
    const flow = gitProduction([tagged]);
    const plan = {
      basis: "rb1.git",
      candidateKey: "c1",
      hash: "a".repeat(64),
      operations: [],
      vault: { state: "unknown", why: "git_production", gaps: [] },
      tags: [],
      git: [tagged],
    } satisfies ReleaseServicePlan;
    const named = releaseRequestOf(flow.release, "v0.1.0", plan, undefined, "c1", {
      tag: "v0.1.0",
      groupHead: GROUP,
      entries: [{ service: "api", sha: API }],
      target: "git",
      releaseTarget: ATTACHMENT,
    });
    if ("refused" in named) throw new Error("The reviewed release must be sent");
    expect([named.basis, gitTagPushes(flow.release.git.preflight)]).toEqual([
      "rb1.git",
      [{ repo: "api", repository: "acme/api", workflows: [".github/workflows/release.yml"] }],
    ]);
  });
}

const asPlan = Schema.decodeUnknownSync(ReleaseServicePlan);

// witness: packages/shared/src/hqRelease.ts | git: Schema.optionalKey(Schema.Array(HqGitReleasePreflight)) → git: Schema.optionalKey(Schema.Array(Schema.String))
plainIt(
  "OP-GIT-PLAN: A Git production's review reads as HQ writes it, each repository with the remote it was checked for; breaks: every release to a Git branch says the page and HQ disagree and cannot be pressed",
  () => {
    // As HQ's spec/delivery.md "Preflight" gives the remote: no `via` and no `githubAppId`.
    const { via: _via, githubAppId: _app, ...remote } = REMOTE;
    const plan = asPlan({
      basis: "rb1.git",
      hash: "a".repeat(64),
      operations: [],
      notCarried: [],
      containers: [],
      byHand: [],
      vault: { state: "unknown", why: "git_production", gaps: [] },
      tags: [],
      git: [{ ...READY, remote }],
    });
    expect(plan.git).toEqual([READY]);
  },
);

type Press = keyof typeof CHANGE_PRESSES;
const reviewed = { orgId: ORG, link: CHANGE_LINK };
const decodeChange = Schema.decodeUnknownSync(HqChange);
const decodeMerge = Schema.decodeUnknownEffect(MergeVersionReceipt);
const draftChange = decodeChange(DRAFT_CHANGE);

function offeredWrite(press: HqChangePress): ChangePressIntent {
  const { revision, ...acceptedChange } = DRAFT_CHANGE;
  const accepted = {
    number: 2,
    title: DRAFT_CHANGE.title,
    body: DRAFT_CHANGE.body,
    text: revision.text,
    repos: [
      {
        repo: "web",
        head: HEAD,
        main: SHA,
        builtTree: SHA,
        headRef: "refs/keep/2",
        builtRef: "refs/keep/built/2",
      },
    ],
    acceptedAt: DRAFT_CHANGE.updatedAt,
    buildId: "build-2",
    latestBuildId: "build-2",
    snapshot: { services: [], vaultDigest: "vault" },
  };
  const answer =
    press === "not-now"
      ? {
          ...acceptedChange,
          acceptedVersion: accepted,
          standing: { draft: null, change: { kind: "merge-waits", reason: "checks" } },
        }
      : press === "try-again"
        ? { ...DRAFT_CHANGE, standing: { draft: { kind: "rule-stopped" }, change: null } }
        : DRAFT_CHANGE;
  const change = decodeChange({ ...answer, said: handOffers(press) });
  const [action] = changeReviewActions(change, changeReviewLook(change, undefined));
  if (action === undefined || !("write" in action))
    throw new Error(`The sheet does not offer ${press}`);
  return { orgId: ORG, ...action.write };
}

const pressIntents: Record<Press, ChangePressIntent> = {
  get accept() {
    return offeredWrite("accept");
  },
  get acceptAndMerge() {
    return offeredWrite("accept-merge");
  },
  get notNow() {
    return offeredWrite("not-now");
  },
  get tryAgain() {
    return offeredWrite("try-again");
  },
  stop: { kind: "stop-preview-build", ...reviewed, ...CHANGE_PRESSES.stop.pin },
  stopRebuild: { kind: "stop-preview-build", ...reviewed, ...CHANGE_PRESSES.stopRebuild.pin },
  rebuild: { kind: "rebuild-version", ...reviewed, ...CHANGE_PRESSES.rebuild.pin },
  merge: {
    kind: "merge-reviewed-change",
    ...reviewed,
    variant: "code",
    version: 2,
    ...CHANGE_PRESSES.merge.pin,
  },
  mergeRecipe: {
    kind: "merge-reviewed-change",
    orgId: ORG,
    link: CHANGE_PRESSES.mergeRecipe.link,
    variant: "setup",
    head: HEAD,
    ...CHANGE_PRESSES.mergeRecipe.pin,
  },
  ask: { kind: "ask-version-merge", ...reviewed, ...CHANGE_PRESSES.ask.pin },
  takeBack: { kind: "take-back-version-merge-ask", ...reviewed, ...CHANGE_PRESSES.takeBack.pin },
  notNowToAsk: {
    kind: "decline-version-merge-ask",
    ...reviewed,
    ...CHANGE_PRESSES.notNowToAsk.pin,
  },
  sendBack: { kind: "send-back-draft", ...reviewed, ...CHANGE_PRESSES.sendBack.pin },
};

function declareProtocol(store: AccountStore, protocol: number) {
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: [{ scope: hqProtocolScope(ORG), generation: 0 }],
    reset: true,
    rows: [
      {
        family: "hqProtocol",
        id: ORG,
        value: { ...PROTOCOL_2_CORE, protocol },
        revision: { kind: "hq", incarnation: "hq", revision: 1 },
      },
    ],
    removals: [],
  });
}

function changeOperations(
  store: AccountStore,
  respond: (
    request: {
      method?: string;
      path: string;
      body: unknown;
    },
    wire: string | null,
  ) => Response,
  protocol: number | null = 2,
  onPress?: (press: SavedPress, event: PressEvent) => void,
) {
  if (protocol !== null) declareProtocol(store, protocol);
  const expiresAt = "2026-11-29T10:00:00Z";
  const api = makeHqApi({
    reloadRequired: () => {},
    orgId: ORG,
    address: "https://hq.example",
    now: () => Date.parse("2026-11-28T10:00:00Z"),
    accessToken: async () => ({ token: "person-token", expiresAt }),
    openSocket: () => {
      throw new Error("The operation does not need a socket");
    },
    fetch: async (url, init) => {
      const path = new URL(url).pathname;
      if (path === "/api/door") return Response.json({ session: "session", expiresAt });
      const body: unknown = typeof init?.body === "string" ? JSON.parse(init.body) : null;
      return respond(
        {
          path,
          body,
          ...(init?.method === undefined ? {} : { method: init.method }),
        },
        new Headers(init?.headers).get("X-HQ-Wire"),
      );
    },
  });
  let requests = 0;
  return makeOperations({
    store,
    ...(onPress ? { onPress } : {}),
    makeId: () => "press-" + String(++requests),
    executors: { hq: makeHqExecutor({ apiOf: () => api, store }) },
  });
}

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | receipt(requestId, tag, { tag, deploys: undefined }, PENDING, committed), → receipt(requestId, intent.tag, { tag: intent.tag, deploys: undefined }, PENDING, committed),
it.effect(
  "OP-RB-RETURN: A roll back whose answer was lost follows the release HQ made for this press, never an earlier roll back to the same version; breaks: a roll back that went through is shown as the one that failed before it",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const earlier: Release = {
        tag: "v1.0.5",
        sha: HEAD,
        entries: [{ service: "api", sha: SHA }],
        by: "ada",
        at: "2026-11-28T10:00:00Z",
        state: "refused",
        reason: "Production is busy.",
        rollbackOf: "v1.0.1",
        effects: [],
        tags: [],
      };
      const presses: unknown[] = [];
      const operations = changeOperations(
        store,
        ({ method, body }) => {
          if (method !== "POST") return Response.json({ releases: [earlier], more: false });
          presses.push(body);
          if (presses.length === 1) throw new TypeError("Failed to fetch");
          return Response.json({ did: { tag: "v1.0.6" }, committed: [] });
        },
        2,
      );
      const id = yield* afterResends(
        operations.submit({
          kind: "roll-back",
          orgId: ORG,
          appId: "app-1",
          tag: "v1.0.1",
          basis: "rb1.x",
        }),
      );
      expect(store.state().operations.get(id)?.receipt).toMatchObject({
        operationId: "v1.0.6",
        acceptance: { kind: "accepted", result: { tag: "v1.0.6" } },
      });
      expect(presses).toEqual(Array(2).fill({ requestId: id, basis: "rb1.x" }));
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | release: async (appId, request) => → release: async (appId, { requestId: _, ...request }) =>
it.effect(
  "OP-RELEASE-OWN: A Release ends as HQ answers its own request, and a colleague's release of the same version, commit and services is never told as it; breaks: a person whose Release HQ refused reads that it went through",
  () =>
    Effect.gen(function* () {
      const colleagues: Release = {
        tag: "v1.0.6",
        sha: HEAD,
        entries: [{ service: "api", sha: SHA }],
        by: "ben",
        at: "2026-11-28T10:00:00Z",
        state: "approved",
        reason: null,
        rollbackOf: null,
        effects: [],
        tags: [],
      };
      const taken = () =>
        Response.json(
          { code: "conflict", reason: "tag_taken", message: "The name is taken." },
          { status: 409 },
        );
      const ANSWERS = {
        "refuses it": [taken],
        "answer lost, then refuses it": [null, taken],
        "answer lost, then made it": [
          null,
          () =>
            Response.json(
              { ...colleagues, by: "ada", deploys: { jobs: [], note: null } },
              { status: 201 },
            ),
        ],
      };
      const table: string[] = [];
      for (const [name, answers] of Object.entries(ANSWERS)) {
        const store = makeAccountStore(AtomRegistry.make());
        const presses: unknown[] = [];
        const operations = changeOperations(store, ({ method, body }) => {
          if (method !== "POST") return Response.json({ releases: [colleagues], more: false });
          const answer = answers[presses.push(body) - 1];
          if (answer === undefined || answer === null) throw new TypeError("Failed to fetch");
          return answer();
        });
        yield* afterResends(
          operations.submit({
            kind: "release",
            orgId: ORG,
            appId: "app-1",
            tag: "v1.0.6",
            groupHead: HEAD,
            entries: [{ service: "api", sha: SHA }],
          }),
        );
        const receipt = store.state().operations.get("press-1")?.receipt;
        const ids = presses.map((body) => (body as { requestId?: string }).requestId).join(" ");
        table.push(`HQ ${name} | ${ids} | ${receipt?.acceptance.kind ?? "none"}`);
      }
      expect(table.join("\n")).toBe(
        [
          "HQ refuses it | press-1 | refused",
          "HQ answer lost, then refuses it | press-1 press-1 | refused",
          "HQ answer lost, then made it | press-1 press-1 | accepted",
        ].join("\n"),
      );
    }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | ? sendAgain(requestId, intent) → ? reconcile(requestId, intent, false, false)
it.effect(
  "OP-COLLEAGUES-RELEASE: A release whose answer was lost ends as HQ answers its own request, whatever a colleague released meanwhile; breaks: a person reads a colleague's release as their own, and theirs is never made",
  () =>
    Effect.gen(function* () {
      const RELEASE = {
        kind: "release",
        orgId: ORG,
        appId: "shop",
        tag: "v1.0.6",
        groupHead: HEAD,
        entries: [{ service: "api", sha: SHA }],
      } as const;
      const colleagues: Release = {
        tag: "v1.0.6",
        sha: HEAD,
        entries: [{ service: "api", sha: SHA }],
        by: "ben",
        at: "2026-11-28T10:00:00Z",
        state: "approved",
        reason: null,
        rollbackOf: "v1.0.1",
        effects: [],
        tags: [],
      };
      const table: string[] = [];
      for (const released of [false, true])
        for (const taken of [false, true]) {
          const store = makeAccountStore(AtomRegistry.make());
          detail(store, { releases: { kind: "releases", value: [] } });
          let presses = 0;
          const operations = changeOperations(store, ({ method }) => {
            if (method !== "POST") return Response.json({ releases: [], more: false });
            presses += 1;
            if (presses === 1) {
              if (released) detail(store, { releases: { kind: "releases", value: [colleagues] } });
              throw new TypeError("Failed to fetch");
            }
            return taken
              ? Response.json(
                  { ...colleagues, tag: "v1.0.7", by: "ada", deploys: { jobs: [], note: null } },
                  { status: 201 },
                )
              : Response.json({ code: "conflict", reason: "Main moved." }, { status: 409 });
          });
          yield* afterResends(operations.submit(RELEASE));
          const receipt = store.state().operations.get("press-1")?.receipt;
          table.push(
            [
              released ? "a colleague released" : "nobody released",
              taken ? "HQ made it" : "HQ refuses it",
              `${presses} sends`,
              receipt?.acceptance.kind === "accepted" ? receipt.operationId : "refused",
            ].join(" | "),
          );
        }
      expect(table.join("\n")).toBe(
        [
          "nobody released | HQ refuses it | 2 sends | refused",
          "nobody released | HQ made it | 2 sends | v1.0.7",
          "a colleague released | HQ refuses it | 2 sends | refused",
          "a colleague released | HQ made it | 2 sends | v1.0.7",
        ].join("\n"),
      );
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | if (cause.kind === "refused") → if (cause.kind === "refused" && cause.problems !== undefined)
it.effect(
  "OP-RELEASE-409: A Release HQ answers 409 is refused with HQ's code, with problems or without, and only a lost answer is uncertain; breaks: a release refused because what goes out moved reads as maybe made, and the press offers no Review again",
  () =>
    Effect.gen(function* () {
      const blocked = {
        code: "release_setup_missing",
        what: "api has no zerops.yaml at aaaaaaa",
        where: { appId: "app-1", service: "api" },
        rule: { source: "hq", code: "release_setup_missing" },
        next: { actor: "mate", action: "add_setup" },
      };
      const answers: Record<string, () => Response> = {
        "409 with problems": () =>
          Response.json(
            {
              code: "conflict",
              reason: blocked.what,
              reasonCode: "release_setup_missing",
              problems: [blocked],
            },
            { status: 409 },
          ),
        "409 with a code alone": () =>
          Response.json({ code: "conflict", reason: "candidate_moved" }, { status: 409 }),
        "lost answer": () => {
          throw new TypeError("connection reset");
        },
      };
      const ended: Record<string, unknown> = {};
      for (const [answer, respond] of Object.entries(answers)) {
        const store = makeAccountStore(AtomRegistry.make());
        const operations = changeOperations(store, respond);
        const requestId = yield* afterResends(
          operations.submit({
            kind: "release",
            orgId: ORG,
            appId: "app-1",
            tag: "v1.0.1",
            groupHead: HEAD,
            entries: [{ service: "api", sha: SHA }],
          }),
        );
        const progress = operationProgress.derive(readsOfState(store.state()), requestId);
        ended[answer] = {
          stage: progress?.stage,
          code: progress?.stage === "refused" ? progress.code : undefined,
          problems: progress?.stage === "refused" ? progress.problems?.length : undefined,
        };
      }
      expect(ended).toEqual({
        "409 with problems": { stage: "refused", code: "release_setup_missing", problems: 1 },
        "409 with a code alone": { stage: "refused", code: "candidate_moved", problems: undefined },
        "lost answer": { stage: "uncertain", code: undefined, problems: undefined },
      });
    }),
);

// witness: packages/client-runtime/src/data/operations/flowWrites.ts | if (attempt !== undefined && latest.id !== attempt.id) → if (false)
it.effect(
  "OP136: A Merge claim stays pending until its own attempt settles, keeping HQ's refusal code and reason",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const { status, body } = CHANGE_PRESSES.merge;
      const { merge } = yield* decodeMerge(body);
      const operations = changeOperations(store, () => Response.json(body, { status }));
      const requestId = yield* operations.submit(pressIntents.merge);
      const end = () => operationEnd.derive(readsOfState(store.state()), { orgId: ORG, requestId });

      expect(end()).toBeNull();
      detail(store, {
        changes: {
          kind: "changes",
          value: [{ ...draftChange, merge: { ...merge, id: "older-merge", state: "merged" } }],
          unread: 0,
        },
      });
      expect(end()).toBeNull();
      detail(store, {
        changes: {
          kind: "changes",
          value: [{ ...draftChange, merge: { ...merge, state: "refused", reason: "conflict" } }],
          unread: 0,
        },
      });
      const settled = end();
      expect(settled).toMatchObject({ stage: "done", outcome: "failed", operationId: merge.id });
      expect(operationStop(settled!, undefined)).toEqual({
        code: "conflict",
        reason: "It no longer merges cleanly.",
        uncertain: false,
      });
    }),
);

// witness: packages/client-runtime/src/data/operations/flowWrites.ts | return claimRead ? MERGE_DISPLACED : null; → return null;
it.effect(
  "OP-MERGE-DISPLACED: A Merge whose own claim the read already holds, shown with a newer attempt in its place, is unresolved and never credited with that attempt's end, while one in a read from before its claim is an older one it still waits past; breaks: a Merge press says merged for another attempt, or waits for ever on one a newer press displaced",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const { status, body } = CHANGE_PRESSES.merge;
      const { merge } = yield* decodeMerge(body);
      const committed = [{ scope: { kind: "app-detail", appId: "shop" }, cursor: "7" }];
      const operations = changeOperations(store, () =>
        Response.json({ ...body, committed }, { status }),
      );
      let held = 0;
      const demandDetail = () => {
        held += 1;
        return () => void (held -= 1);
      };
      const stop = holdStandingDemands({ store, demandDetail, revalidate: () => {} });
      const requestId = yield* operations.submit(pressIntents.merge);
      const progress = () => operationProgress.derive(readsOfState(store.state()), requestId);
      const newer = {
        changes: {
          kind: "changes" as const,
          value: [
            { ...draftChange, merge: { ...merge, id: "newer-merge", state: "merged" as const } },
          ],
          unread: 0,
        },
      };
      detail(store, newer, "6");
      expect(progress().stage).toBe("accepted");
      detail(store, newer, "7");
      expect(progress()).toMatchObject({ stage: "unresolved", operationId: merge.id });
      expect(held).toBe(0);
      stop();
    }),
);

/** Navigation's row for the press's application, listing these of its changes open. */
function navigationLists(store: AccountStore, changes: ReadonlyArray<HqChange>) {
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: [{ scope: hqAppChangesScope(ORG), generation: 0 }],
    reset: false,
    rows: [
      {
        family: "hqAppChanges",
        id: "shop",
        revision: { kind: "hq", incarnation: "i", revision: (revision += 1) },
        value: {
          id: "shop",
          changes: changes.map((change) => ({
            repos: [],
            number: change.number,
            mateProjectId: change.mateProjectId,
            title: change.title,
            state: "open",
            updatedAt: change.updatedAt,
            standing: { draft: null, change: null },
            may: ["merge"],
            asks: false,
            open: null,
          })),
        },
      } as never,
    ],
    removals: [],
  });
}

// witness: packages/client-runtime/src/data/operations/flowWrites.ts | return navigationRowDrawn(listed, record)?.state === "open" ? null : { kind: "succeeded" }; → return { kind: "succeeded" };
it.effect(
  "OP-MERGEDRAWN: A Merge whose attempt merged holds while the record its change's card stands from still lists the change open, and ends merged once that record no longer does; breaks: a card that did not press Merge offers Merge and Ask again between HQ's merge and navigation catching up",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const { status, body } = CHANGE_PRESSES.merge;
      const { merge } = yield* decodeMerge(body);
      navigationLists(store, [draftChange]);
      const operations = changeOperations(store, () => Response.json(body, { status }));
      const requestId = yield* operations.submit(pressIntents.merge);
      const progress = () => operationProgress.derive(readsOfState(store.state()), requestId);

      detail(store, {
        changes: {
          kind: "changes",
          value: [{ ...draftChange, state: "merged", merge: { ...merge, state: "merged" } }],
          unread: 0,
        },
      });
      expect(progress().stage).toBe("accepted");
      navigationLists(store, []);
      expect(progress()).toMatchObject({ stage: "done", outcome: "succeeded" });
    }),
);

/** HQ's app-work stream for the press's application, at a cursor, with no rows of its own. */
function workAt(store: AccountStore, cursor: string) {
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: [{ scope: hqAppWorkScope(ORG, "shop"), generation: 0 }],
    reset: false,
    hq: { key: hqDeliveryKey(ORG, { kind: "app-work", appId: "shop" }), cursor },
    rows: [],
    removals: [],
  });
}

/** The organization's navigation the account follows, as HQ delivered it up to `cursor`. */
function navigationAt(store: AccountStore, cursor: string) {
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: [{ scope: hqAppsScope(ORG), generation: 0 }],
    reset: false,
    hq: { key: hqDeliveryKey(ORG, { kind: "navigation" }), cursor },
    rows: [],
    removals: [],
  });
}

/** HQ's app-detail stream for the press's application (its changes' records), at a cursor. */
function detailAt(store: AccountStore, cursor: string, generation = 0) {
  store.dispatch({
    kind: "delivery",
    via: "hq-stream",
    scopes: [{ scope: hqAppDetailScope(ORG, "shop"), generation }],
    reset: false,
    hq: { key: hqDeliveryKey(ORG, { kind: "app-detail", appId: "shop" }), cursor },
    rows: [],
    removals: [],
  });
}

// witness: packages/client-runtime/src/data/operations/flowWrites.ts |       (scope.kind === "app-work" || scope.kind === "app-detail") && →       scope.kind === "app-work" &&
it.effect(
  "OP-PRESSOFFERS: A change press holds until both its change's record and the Work its stand comes from hold HQ's write, and never on a navigation HQ need not move; breaks: a send-back ends while the card still offers the Merge HQ just withdrew, or a press waits on a navigation write that never comes",
  () =>
    Effect.gen(function* () {
      const { status, body } = CHANGE_PRESSES.accept;
      const committed = [
        { scope: { kind: "app-work", appId: "shop" }, cursor: "7" },
        { scope: { kind: "app-detail", appId: "shop" }, cursor: "4" },
        { scope: { kind: "navigation" }, cursor: "9" },
      ];
      const store = makeAccountStore(AtomRegistry.make());
      workAt(store, "6");
      detailAt(store, "3");
      navigationAt(store, "8");
      const operations = changeOperations(store, () =>
        Response.json({ ...body, committed }, { status }),
      );
      const requestId = yield* operations.submit(pressIntents.accept);
      const answer = () =>
        changeReviewReceipt(operationProgress.derive(readsOfState(store.state()), requestId)).kind;
      workAt(store, "7");
      const workOnly = answer();
      detailAt(store, "4");
      expect([workOnly, answer()]).toEqual(["pending", "read"]);
    }),
);

// witness: packages/client-runtime/src/data/operations/flowWrites.ts |   return committedReached(read, intent.orgId, followed); →   return true;
it.effect(
  "OP-PRESSREREAD: A link that comes back mid-press ends the press only once each record its card reads holds HQ's position, and a full read made before HQ wrote the press counts for nothing; breaks: the card offers the press it just made once more, from a record read before it",
  () =>
    Effect.gen(function* () {
      const { status, body } = CHANGE_PRESSES.accept;
      const committed = [
        { scope: { kind: "app-work", appId: "shop" }, cursor: "41" },
        { scope: { kind: "app-detail", appId: "shop" }, cursor: "41" },
      ];
      const store = makeAccountStore(AtomRegistry.make());
      const record = hqAppDetailScope(ORG, "shop");
      workAt(store, "39");
      detailAt(store, "39");
      const stream = (key: LinkKey | ScopeKey, now: number, event: StreamEvent) =>
        store.dispatch({ kind: "stream", key, now, event });
      stream(linkKeys.hq(ORG), 0, { kind: "demand", demanded: true });
      stream(linkKeys.hq(ORG), 0, { kind: "handshake" });
      stream(linkKeys.hq(ORG), 0, { kind: "baseline-committed" });
      stream(record, 0, { kind: "demand", demanded: true });
      stream(record, 0, { kind: "attempt" });
      stream(record, 0, { kind: "handshake" });
      const operations = changeOperations(store, () => {
        // The record comes back after the press left and before HQ writes it.
        detailAt(store, "40", 1);
        stream(record, 11, { kind: "baseline-committed" });
        return Response.json({ ...body, committed }, { status });
      });
      yield* TestClock.adjust(10);
      const requestId = yield* operations.submit(pressIntents.accept);
      const answer = () =>
        changeReviewReceipt(operationProgress.derive(readsOfState(store.state()), requestId)).kind;
      workAt(store, "41");
      const before = answer();
      detailAt(store, "42", 1);
      expect([before, answer()]).toEqual(["pending", "read"]);
    }),
);

// witness: packages/client-runtime/src/data/projections/operation.ts | kind.endsReflected === true && → false &&
it.effect(
  "OP-PRESSWORK: A change press HQ answers as done holds until the application's Work the account follows holds HQ's write, then ends; one whose Work the account does not follow ends at HQ's answer; breaks: the card ends the press at HQ's 202 and, until its Work catches up, offers again the press it just made",
  () =>
    Effect.gen(function* () {
      const { status, body } = CHANGE_PRESSES.accept;
      const committed = [{ scope: { kind: "app-work", appId: "shop" }, cursor: "7" }];
      const press = (store: AccountStore) =>
        Effect.gen(function* () {
          const operations = changeOperations(store, () =>
            Response.json({ ...body, committed }, { status }),
          );
          const requestId = yield* operations.submit(pressIntents.accept);
          return () =>
            changeReviewReceipt(operationProgress.derive(readsOfState(store.state()), requestId))
              .kind;
        });
      const followed = makeAccountStore(AtomRegistry.make());
      workAt(followed, "6");
      const held = yield* press(followed);
      const before = held();
      workAt(followed, "7");
      const unfollowed = yield* press(makeAccountStore(AtomRegistry.make()));
      expect([before, held(), unfollowed()]).toEqual(["pending", "read", "read"]);
    }),
);

// witness: packages/client-runtime/src/zerops/changeAct.ts |       return unseen ? { kind: "unseen" as const } : { kind: "pending" as const }; →       return { kind: "pending" as const };
it.effect(
  "OP-PRESSUNSEEN: A change press HQ took holds while its Work is behind and HQ's link observes, however long, and ends unseen once the data layer can no longer follow it; breaks: a clock ends the press while the Work stream lags and the card offers the same press again, or a press waits forever after HQ's link stops observing",
  () =>
    Effect.gen(function* () {
      const { status, body } = CHANGE_PRESSES.accept;
      const committed = [{ scope: { kind: "app-work", appId: "shop" }, cursor: "7" }];
      const store = makeAccountStore(AtomRegistry.make());
      workAt(store, "6");
      const operations = changeOperations(store, () =>
        Response.json({ ...body, committed }, { status }),
      );
      const requestId = yield* operations.submit(pressIntents.accept);
      const answer = () => {
        const read = readsOfState(store.state());
        const end = operationEnd.derive(read, { requestId, orgId: ORG });
        return changeReviewReceipt(
          operationProgress.derive(read, requestId),
          end?.stage === "unobserved",
        ).kind;
      };
      const held = answer();
      store.dispatch({
        kind: "stream",
        key: linkKeys.hq(ORG),
        now: 0,
        event: {
          kind: "fault",
          fault: { outcome: "definitive-refusal", message: "Signed out." },
          jitter: 0,
        },
      });
      expect([held, answer()]).toEqual(["pending", "unseen"]);
    }),
);

const exercisePress = (press: Press) =>
  Effect.gen(function* () {
    const example = CHANGE_PRESSES[press];
    const intent = pressIntents[press];
    const store = makeAccountStore(AtomRegistry.make());
    const seen: Array<{ method?: string; path: string; body: unknown }> = [];
    const operations = changeOperations(store, (request) => {
      seen.push(request);
      if (seen.length === 1) throw new Error("The HTTP response was lost");
      return example.status === 204
        ? new Response(null, { status: 204 })
        : Response.json(example.body, { status: example.status });
    });
    const requestId = yield* afterResends(operations.submit(intent));
    expect(store.state().operations.get(requestId)?.receipt?.acceptance).toEqual({
      kind: "accepted",
      ...(example.status === 204
        ? {}
        : { result: "result" in example ? example.result : example.body }),
    });
    yield* operations.submit(intent);
    const { appId, number } = intent.link;
    const path = "/api/apps/" + appId + "/changes/" + String(number) + "/" + example.path;
    expect(seen).toEqual(
      ["press-1", "press-1", "press-2"].map((id) => ({
        path,
        method: example.method,
        body: { requestId: id, ...example.pin },
      })),
    );
  });

const refusedPress = (code: keyof typeof CHANGE_REFUSALS) => () =>
  Effect.gen(function* () {
    const store = makeAccountStore(AtomRegistry.make());
    const refusal = CHANGE_REFUSALS[code];
    const writes: unknown[] = [];
    const operations = changeOperations(store, ({ body }) => {
      writes.push(body);
      return Response.json(refusal.body, { status: refusal.status });
    });
    const requestId = yield* operations.submit(pressIntents[refusal.press]);
    expect(store.state().operations.get(requestId)?.receipt?.acceptance).toMatchObject({
      kind: "refused",
      code,
    });
    yield* operations.retry(requestId);
    expect(writes).toEqual([{ requestId, ...CHANGE_PRESSES[refusal.press].pin }]);
  });

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...request, wish: intent.wish } → ...request, wish: "merge" }
it.effect(
  "OP75: Accept pins the revision the author read and reuses its request id after a lost answer; breaks: the press can accept other text or queue two builds",
  () => exercisePress("accept"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...request, wish: intent.wish } → ...request, wish: "change" }
it.effect(
  "OP124: Accept and merge sends the merge wish with the reviewed revision under the same request id when sent again; breaks: the press only accepts",
  () => exercisePress("acceptAndMerge"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | api.stopAutomaticMerge(link, request) → api.stopAutomaticMerge(link, { ...request, basis: requestId })
it.effect(
  "OP125: Not now pins the version the person reviewed under the same request id when sent again; breaks: it stops a different automatic merge",
  () => exercisePress("notNow"),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | changePress(link, "try-again", request, readWriteCommit) → changePress(link, "not-now", request, readWriteCommit)
it.effect(
  "OP126: Let it try again resumes the rule with the original request id when sent again; breaks: the press stops a merge or resumes the rule twice",
  () => exercisePress("tryAgain"),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | changePress(link, "stop", request, decodeChangeWrite → changePress(link, "accept", request, decodeChangeWrite
it.effect(
  "OP76: Stop pins both the build and the revision or version it was building; breaks: Stop can affect the replacement build",
  () => Effect.andThen(exercisePress("stop"), exercisePress("stopRebuild")),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | changePress(link, "rebuild", request, readRebuiltVersion) → changePress(link, "accept", request, readRebuiltVersion)
it.effect(
  "OP77: Rebuild pins the accepted version it was asked for; breaks: it builds a version the person did not see",
  () => exercisePress("rebuild"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | api.mergeReviewedChange(link, intent.variant, request) → api.mergeReviewedChange(link, intent.variant, { ...request, basis: requestId })
it.effect(
  "OP78: Merge sends the basis of the reviewed version or setup; breaks: another version or recipe head lands",
  () => Effect.andThen(exercisePress("merge"), exercisePress("mergeRecipe")),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | userIds: intent.userIds } → userIds: [requestId] }
it.effect(
  "OP79: Ask passes the reviewed version and the people picked; breaks: the request can ask someone else to merge",
  () => exercisePress("ask"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | api.takeBackVersionMergeAsk(link, request) → api.takeBackVersionMergeAsk(link, { ...request, basis: requestId })
it.effect(
  "OP80: Take back withdraws the offered set of asks; breaks: it creates an ask or takes back a newer version's",
  () => exercisePress("takeBack"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | api.declineVersionMergeAsk(link, request) → api.declineVersionMergeAsk(link, { ...request, basis: requestId })
it.effect(
  "OP-MERGE-NOTNOW: Not now answers the ask on screen by its basis; breaks: it answers a newer ask the person never saw",
  () => exercisePress("notNowToAsk"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | { note: intent.note }), → { note: intent.note.toLowerCase() }),
it.effect(
  "OP140: Send back sends the person's note to the Draft's send-back route under the same request id when sent again; breaks: the Mate gets other words, or the note twice",
  () => exercisePress("sendBack"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: "refused" } : {})
it.effect(
  "OP81: A change press refused with revision_moved reaches its caller with that code and is never replayed",
  refusedPress("revision_moved"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: "refused" } : {})
it.effect(
  "OP82: A change press refused with invalid reaches its caller with that code and is never replayed",
  refusedPress("invalid"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: "refused" } : {})
it.effect(
  "OP83: A change press refused with session_required reaches its caller with that code and is never replayed",
  refusedPress("session_required"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: "refused" } : {})
it.effect(
  "OP84: A change press refused with app_not_found reaches its caller with that code and is never replayed",
  refusedPress("app_not_found"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: "refused" } : {})
it.effect(
  "OP85: A change press refused with change_not_found reaches its caller with that code and is never replayed",
  refusedPress("change_not_found"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: "refused" } : {})
it.effect(
  "OP86: A change press refused with build_not_found reaches its caller with that code and is never replayed",
  refusedPress("build_not_found"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: "refused" } : {})
it.effect(
  "OP87: A change press refused with too_large reaches its caller with that code and is never replayed",
  refusedPress("too_large"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP88: A change press refused with not_your_change reaches its caller with that code and is never replayed",
  refusedPress("not_your_change"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP89: A change press refused with not_your_mate reaches its caller with that code and is never replayed",
  refusedPress("not_your_mate"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP90: A change press refused with not_author_or_admin reaches its caller with that code and is never replayed",
  refusedPress("not_author_or_admin"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP91: A change press refused with not_app_developer reaches its caller with that code and is never replayed",
  refusedPress("not_app_developer"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP92: A change press refused with not_app_merger reaches its caller with that code and is never replayed",
  refusedPress("not_app_merger"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP93: A change press refused with not_active_member reaches its caller with that code and is never replayed",
  refusedPress("not_active_member"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP94: A change press refused with revision_not_ready reaches its caller with that code and is never replayed",
  refusedPress("revision_not_ready"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP95: A change press refused with change_not_open reaches its caller with that code and is never replayed",
  refusedPress("change_not_open"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP96: A change press refused with acceptance_open reaches its caller with that code and is never replayed",
  refusedPress("acceptance_open"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP97: A change press refused with build_open reaches its caller with that code and is never replayed",
  refusedPress("build_open"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP98: A change press refused with change_merging reaches its caller with that code and is never replayed",
  refusedPress("change_merging"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP99: A change press refused with mate_gone reaches its caller with that code and is never replayed",
  refusedPress("mate_gone"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP100: A change press refused with preview_not_showing_version reaches its caller with that code and is never replayed",
  refusedPress("preview_not_showing_version"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP101: A change press refused with build_not_passed reaches its caller with that code and is never replayed",
  refusedPress("build_not_passed"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: "refused" } : {})
it.effect(
  "OP102: A change press refused with conflict reaches its caller with that code and is never replayed",
  refusedPress("conflict"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP103: A change press refused with empty reaches its caller with that code and is never replayed",
  refusedPress("empty"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP104: A change press refused with already_merged reaches its caller with that code and is never replayed",
  refusedPress("already_merged"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP105: A change press refused with unrelated reaches its caller with that code and is never replayed",
  refusedPress("unrelated"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP106: A change press refused with no_change reaches its caller with that code and is never replayed",
  refusedPress("no_change"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP107: A change press refused with github_no_pull reaches its caller with that code and is never replayed",
  refusedPress("github_no_pull"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP108: A change press refused with github_branch_not_in_step reaches its caller with that code and is never replayed",
  refusedPress("github_branch_not_in_step"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP109: A change press refused with github_closed reaches its caller with that code and is never replayed",
  refusedPress("github_closed"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP110: A change press refused with github_wrong_base reaches its caller with that code and is never replayed",
  refusedPress("github_wrong_base"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP111: A change press refused with github_checks_required reaches its caller with that code and is never replayed",
  refusedPress("github_checks_required"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP112: A change press refused with github_review_required reaches its caller with that code and is never replayed",
  refusedPress("github_review_required"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP113: A change press refused with head_moved reaches its caller with that code and is never replayed",
  refusedPress("head_moved"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP114: A change press refused with main_moved reaches its caller with that code and is never replayed",
  refusedPress("main_moved"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP115: A change press refused with github_blocked reaches its caller with that code and is never replayed",
  refusedPress("github_blocked"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP116: A change press refused with github_refused reaches its caller with that code and is never replayed",
  refusedPress("github_refused"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP117: A change press refused with github_unreachable reaches its caller with that code and is never replayed",
  refusedPress("github_unreachable"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP118: A change press refused with recipe_validation_invalid reaches its caller with that code and is never replayed",
  refusedPress("recipe_validation_invalid"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP119: A change press refused with recipe_validation_unavailable reaches its caller with that code and is never replayed",
  refusedPress("recipe_validation_unavailable"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP120: A change press refused with ask_not_needed reaches its caller with that code and is never replayed",
  refusedPress("ask_not_needed"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(keepCode ? { code: cause.reason ?? cause.code } : {}) → ...(keepCode ? { code: cause.code } : {})
it.effect(
  "OP121: A change press refused with recipient_cannot_merge reaches its caller with that code and is never replayed",
  refusedPress("recipient_cannot_merge"),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | if (core === null || !supportsHqCore(core)) → if (core === null)
it.effect(
  "OP122: A protocol 1 Core receives no version press; breaks: a pinned Merge is sent to an incompatible endpoint",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const writes: unknown[] = [];
      const operations = changeOperations(
        store,
        ({ body }) => {
          writes.push(body);
          return Response.json(CHANGE_PRESSES.merge.body, { status: 202 });
        },
        1,
      );
      const id = yield* operations.submit(pressIntents.merge);
      expect(store.state().operations.get(id)?.receipt?.acceptance).toMatchObject({
        kind: "refused",
        code: "unreadable",
      });
      expect(writes).toEqual([]);
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ports.store === undefined ? null : yield* declaredCore(ports.store, intent.orgId); → ports.store === undefined ? null : hqProtocolOf(readsOfState(ports.store.state()), intent.orgId);
it.effect(
  "OP-PROTOCOL-WAIT: A change press made before the stream declares HQ's Core again waits for that declaration and is then sent; breaks: a Merge pressed while the stream re-subscribes reads as HQ and this Mate disagreeing on changes",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const writes: unknown[] = [];
      const operations = changeOperations(
        store,
        ({ body }) => {
          writes.push(body);
          return Response.json(CHANGE_PRESSES.merge.body, { status: CHANGE_PRESSES.merge.status });
        },
        null,
      );
      const press = yield* Effect.forkChild(operations.submit(pressIntents.merge));
      yield* Effect.yieldNow;
      expect(writes).toEqual([]);
      declareProtocol(store, 2);
      const id = yield* Fiber.join(press);
      expect(store.state().operations.get(id)?.receipt?.acceptance.kind).not.toBe("refused");
      expect(writes).toHaveLength(1);
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | if (write && response.status >= 500 && response.status !== 503) { → if (write && response.status >= 500) {
it.effect(
  "OP123: A 503 leaves a change press unsent and retryable under the same id; breaks: HQ's outage shows a completed press or a lost outcome",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const writes: unknown[] = [];
      const example = CHANGE_PRESSES.accept;
      const operations = changeOperations(store, ({ body }) => {
        writes.push(body);
        return writes.length === 1
          ? Response.json(HQ_STANDING_UNAVAILABLE.body, { status: HQ_STANDING_UNAVAILABLE.status })
          : Response.json(example.body, { status: example.status });
      });
      const requestId = yield* afterResends(operations.submit(pressIntents.accept));
      expect(store.state().operations.get(requestId)?.submission).toBe("unsent");
      yield* operations.retry(requestId);
      expect(store.state().operations.get(requestId)?.receipt?.acceptance).toEqual({
        kind: "accepted",
        result: example.body,
      });
      expect(writes).toEqual([1, 2].map(() => ({ requestId, ...example.pin })));
    }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | return Effect.andThen(baselineOf(record.intent), (baseline) => { → return Effect.andThen(Effect.map(baselineOf(record.intent), (b) => ({ ...b, sentAt: record.sentAt })), (baseline) => {
it.effect(
  "OP-KEPTNEWTRY: A press pressed again after a 503 counts its resends from the new sending; breaks: the next try gets no second send",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const { body, status } = HQ_STANDING_UNAVAILABLE;
      const operations = changeOperations(store, () => Response.json(body, { status }));
      const sentAt = () => store.state().operations.get("press-1")?.sentAt ?? 0;
      yield* afterResends(operations.submit(pressIntents.accept));
      const first = sentAt();
      yield* TestClock.adjust(1_000);
      yield* afterResends(operations.retry("press-1"));
      expect(sentAt()).toBeGreaterThan(first);
    }),
);

const saved: SavedPress = { ...reviewed, requestId: "press-1", kind: "accept-revision", sentAt: 0 };

// Written by hand until the settlement recordings arrive.
function windowPress(
  answer: () => Response = () => Response.json({ became: "done" }),
  later?: () => Response,
) {
  const store = makeAccountStore(AtomRegistry.make());
  const calls: string[] = [];
  const events: PressEvent[] = [];
  const operations = changeOperations(
    store,
    ({ path, body }) => {
      if (path === "/api/presses/settle") {
        calls.push("settle:" + (body as { requestId: string }).requestId);
        return answer();
      }
      calls.push((body as { requestId: string }).requestId);
      if (calls.length > 2 && later) return later();
      throw new Error("Lost answer");
    },
    2,
    (press, event) => {
      events.push(event);
      if (event === "save") calls.push("save:" + press.requestId);
    },
  );
  return { store, calls, events, operations };
}
const settlePath = "settle:press-1";

// witness: packages/client-runtime/src/data/operations/coordinator.ts | if (press) options.onPress?.(press, "save"); → if(press && lost)options.onPress?.(press,"save");
it.effect("OP-KEPTBEFORE: A converted press attempts to save its ID before the first send", () =>
  Effect.gen(function* () {
    const p = windowPress();
    yield* Effect.forkChild(p.operations.submit(pressIntents.accept));
    yield* TestClock.adjust(1);
    expect(p.calls.slice(0, 2)).toEqual(["save:press-1", "press-1"]);
  }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | if (saved(requestId, intent)) return yield* resumePress(press); → if (saved(requestId, intent)) return yield* reconcile(requestId, intent, false, false);
it.effect(
  "OP-KEPTEND: A lost converted press settles after its resend minute under its original ID",
  () =>
    Effect.gen(function* () {
      const p = windowPress();
      yield* afterResends(p.operations.submit(pressIntents.accept));
      expect(p.calls.at(-1)).toBe(settlePath);
      yield* p.operations.retry("press-1");
      expect(p.calls).toEqual(["save:press-1", ...Array(5).fill("press-1"), settlePath]);
    }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | press?.sentAt ?? (yield* Clock.currentTimeMillis) → yield* Clock.currentTimeMillis
it.effect(
  "OP-KEPTSLEEP: A press asleep during its first call wakes after an hour and asks only for its end",
  () =>
    Effect.gen(function* () {
      const calls: string[] = [];
      const operations = makeOperations({
        store: makeAccountStore(AtomRegistry.make()),
        makeId: () => saved.requestId,
        executors: {
          hq: {
            submit: () =>
              Effect.gen(function* () {
                calls.push("post");
                yield* Effect.sleep(3600000);
                return yield* Effect.fail({
                  outcome: "uncertain-acceptance",
                  message: "Lost",
                } as const);
              }),
            settlePress: () =>
              Effect.sync(() => {
                calls.push("settle");
                return { became: "done" as const };
              }),
          },
        },
      });
      yield* Effect.forkChild(operations.submit(pressIntents.accept));
      yield* TestClock.adjust(3601000);
      expect(calls).toEqual(["post", "settle"]);
    }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | const CHECK_AFTER_MS = 10_000; → const CHECK_AFTER_MS = 1_000;
it.effect(
  "OP-KEPTRELOAD: A returning page settles ten seconds after the original send or immediately if later without its original words",
  () =>
    Effect.gen(function* () {
      const p = windowPress();
      yield* TestClock.adjust(2000);
      yield* Effect.forkChild(p.operations.resumePress(saved));
      yield* TestClock.adjust(7999);
      expect(p.calls).toEqual([]);
      yield* TestClock.adjust(1);
      yield* p.operations.resumePress({ ...saved, requestId: "second" });
      expect(p.calls).toEqual([settlePath, "settle:second"]);
    }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | if (checking.get(requestId) === signal) checking.delete(requestId); → if(signal.aborted)checking.delete(requestId);
it.effect("OP-KEPTAGAIN: An interrupted settlement retries only settlement", () =>
  Effect.gen(function* () {
    let lost = true;
    const answer = () => {
      if (lost) throw new Error("Lost");
      return Response.json({ became: "done" });
    };
    const p = windowPress(answer);
    yield* TestClock.adjust(12000);
    yield* p.operations.resumePress(saved);
    lost = false;
    yield* p.operations.resumePress(saved);
    expect(p.calls).toEqual([settlePath, settlePath]);
    expect(p.events.at(-1)).toMatchObject({ became: "done" });

    lost = true;
    const original = windowPress(answer);
    const id = yield* afterResends(original.operations.submit(pressIntents.accept));
    lost = false;
    yield* original.operations.retry(id);
    expect(original.calls.slice(-2)).toEqual([settlePath, settlePath]);
  }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | (!press || kept) && → true &&
it.effect("OP-KEPTDENIED: A later denial cannot erase an earlier unanswered send", () =>
  Effect.gen(function* () {
    for (const status of [403, 404]) {
      const p = windowPress(undefined, () => Response.json({ code: "forbidden" }, { status }));
      const id = yield* afterResends(p.operations.submit(pressIntents.accept));
      expect(p.store.state().operations.get(id)?.receipt?.acceptance.kind).toBe("accepted");
    }
  }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | // Files the answer, then tells its end. → if (answer && "acceptance" in answer) options.onPress?.(saved(requestId, store.state().operations.get(requestId)!.intent)!, { became: "done", committed: [] });
it.effect(
  "OP-KEPTRECEIPT: A press whose answer comes has its receipt when its end is told; breaks: whoever lets the press go takes an answered one for unanswered, and its next press starts under a new ID",
  () =>
    Effect.gen(function* () {
      const store = makeAccountStore(AtomRegistry.make());
      const received: Array<string | undefined> = [];
      const operations = makeOperations({
        store,
        makeId: () => saved.requestId,
        executors: {
          hq: {
            submit: (requestId) =>
              Effect.succeed({
                requestId,
                operationId: requestId,
                executor: "hq",
                affected: [],
                handles: [],
                acceptance: { kind: "accepted", committed: [] },
                outcome: { kind: "pending" },
              }),
          },
        },
        onPress: ({ requestId }, event) => {
          if (typeof event === "object")
            received.push(store.state().operations.get(requestId)?.receipt?.acceptance.kind);
        },
      });
      yield* operations.submit(pressIntents.accept);
      expect(received).toEqual(["accepted"]);
    }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | (!press || kept) && → !press &&
it.effect(
  "OP-KEPTANSWERED: A refusal HQ kept ends a lost press at its next send; breaks: a changed Draft is said to have changed a minute later",
  () =>
    Effect.gen(function* () {
      const p = windowPress(undefined, () =>
        Response.json({ code: "conflict", reason: "revision_moved" }, { status: 409 }),
      );
      const id = yield* afterResends(p.operations.submit(pressIntents.accept));
      expect(p.calls).toEqual(["save:press-1", "press-1", "press-1"]);
      expect(p.events.at(-1)).toBe("forget");
      expect(p.store.state().operations.get(id)?.receipt?.acceptance).toMatchObject({
        kind: "refused",
        code: "revision_moved",
      });
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | cause.status === 410 && cause.code === "never_arrived" → cause.status === 409 && cause.code === "never_arrived"
it.effect(
  "OP-KEPTCLOSED: A late resend under a closed ID agrees with the returning page's settlement",
  () =>
    Effect.gen(function* () {
      const p = windowPress(undefined, () =>
        Response.json({ code: "never_arrived", reason: "never_arrived" }, { status: 410 }),
      );
      yield* afterResends(p.operations.submit(pressIntents.accept));
      expect(p.calls).toEqual(["save:press-1", "press-1", "press-1"]);
      expect(p.events.at(-1)).toMatchObject({
        became: "never_arrived",
        message: "It didn't go through.",
      });
    }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | code === "revision_moved" → code === "revision"
it.effect(
  "OP-KEPTREFUSED: A recovered refusal gives its own reason and frees the next intention",
  () =>
    Effect.gen(function* () {
      const refusal = { code: "conflict", reason: "changed", line: "Open the updated change." };
      for (const press of [
        windowPress(undefined, () => Response.json(refusal, { status: 409 })),
        windowPress(() => Response.json({ ...refusal, became: "refused" })),
      ]) {
        const request = yield* afterResends(press.operations.submit(pressIntents.accept));
        expect(operationProgress.derive(readsOfState(press.store.state()), request)).toMatchObject({
          stage: "refused",
          code: refusal.reason,
          reason: refusal.line,
        });
      }
      const p = windowPress(() =>
        Response.json({ became: "refused", code: "revision_moved", reason: "revision_moved" }),
      );
      const id = yield* afterResends(p.operations.submit(pressIntents.accept));
      expect(operationProgress.derive(readsOfState(p.store.state()), id)).toMatchObject({
        stage: "refused",
        code: "revision_moved",
        reason: "It changed since you saw it, so nothing was done.",
      });
      expect(yield* afterResends(p.operations.submit(pressIntents.accept))).not.toBe(id);
    }),
);

// witness: packages/client-runtime/src/data/operations/flowWrites.ts | read.demanded( → false && read.demanded(
plainIt(
  "OP-KEPTDRAWN: A recovered success waits for every followed position and owes no wait for an omitted empty list",
  () => {
    const store = makeAccountStore(AtomRegistry.make());
    const press = { orgId: ORG, link: { appId: "shop", number: 1 } };
    const positions = [
      { scope: { kind: "app-work", appId: "shop" }, cursor: "8" },
      { scope: { kind: "app-detail", appId: "shop" }, cursor: "9" },
    ] as const;
    const drawn = () => changePressDrawn(readsOfState(store.state()), press, positions);
    store.dispatch({
      kind: "stream",
      key: hqAppWorkScope(ORG, "shop"),
      now: 0,
      event: { kind: "demand", demanded: true },
    });
    detailAt(store, "9");
    expect(drawn()).toBe(false);
    expect(changePressDrawn(readsOfState(store.state()), press, [])).toBe(true);
    workAt(store, "7");
    expect(drawn()).toBe(false);
    workAt(store, "8");
    expect(drawn()).toBe(true);
  },
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | ? ({ kind: "pending" } as const) → ? ({ kind: "succeeded", evidence: "Admitted" } as const)
it.effect("OP-KEPTMERGE: Admission alone cannot identify a Merge's successful attempt", () =>
  Effect.gen(function* () {
    const p = windowPress();
    const id = yield* afterResends(p.operations.submit(pressIntents.merge));
    const { merge } = yield* decodeMerge(CHANGE_PRESSES.merge.body);
    detail(p.store, {
      changes: {
        kind: "changes",
        value: [{ ...draftChange, merge: { ...merge, id: "later", state: "merged" } }],
        unread: 0,
      },
    });
    expect(operationProgress.derive(readsOfState(p.store.state()), id)).toEqual({
      stage: "accepted",
      operationId: id,
    });
  }),
);

// witness: packages/client-runtime/src/data/operations/flowWrites.ts | if (attempt === undefined && !claimRead) return null; → if (attempt === undefined) return null;
it.effect(
  "OP-KEPTMERGEEND: A Merge settled after its answer was lost ends with the attempt a read of HQ's commit shows, and then lets the application's detail go; breaks: a merged change says Merging until the account closes, its detail held all that time",
  () =>
    Effect.gen(function* () {
      const committed = [
        { scope: { kind: "navigation" }, cursor: "7" },
        { scope: { kind: "app-work", appId: "shop" }, cursor: "7" },
        { scope: { kind: "app-detail", appId: "shop" }, cursor: "7" },
      ];
      const { merge } = yield* decodeMerge(CHANGE_PRESSES.merge.body);
      for (const [state, outcome] of [
        ["merged", "succeeded"],
        ["refused", "failed"],
      ] as const) {
        const p = windowPress(() => Response.json({ became: "done", committed }));
        let held = 0;
        const stop = holdStandingDemands({
          store: p.store,
          demandDetail: () => {
            held += 1;
            return () => void (held -= 1);
          },
          revalidate: () => {},
        });
        const id = yield* afterResends(p.operations.submit(pressIntents.merge));
        const shows = (attempt: typeof merge.state, cursor: string) => {
          detail(
            p.store,
            {
              changes: {
                kind: "changes",
                value: [{ ...draftChange, merge: { ...merge, state: attempt } }],
                unread: 0,
              },
            },
            cursor,
          );
          return operationProgress.derive(readsOfState(p.store.state()), id);
        };
        expect(shows(state, "6")).toMatchObject({ stage: "accepted" });
        expect(shows("claimed", "7")).toMatchObject({ stage: "accepted" });
        expect(held).toBe(1);
        expect(shows(state, "8")).toMatchObject({ stage: "done", outcome });
        expect(held).toBe(0);
        stop();
      }
    }),
);

/** Every send of a release loses its answer; HQ settles it, and says at a later send what it made. */
function releaseWindow(settled: object) {
  const store = makeAccountStore(AtomRegistry.make());
  const calls: string[] = [];
  const bodies: unknown[] = [];
  const events: PressEvent[] = [];
  const operations = changeOperations(
    store,
    ({ path, body }) => {
      calls.push(path);
      if (path === "/api/presses/settle") return Response.json(settled);
      bodies.push(body);
      if (!calls.includes("/api/presses/settle")) throw new Error("Lost answer");
      return Response.json({ did: { tag: "v0.1.3" }, committed: [] });
    },
    2,
    (_press, event) => events.push(event),
  );
  return { store, calls, bodies, events, operations };
}
const seenRollback = {
  kind: "roll-back",
  orgId: ORG,
  appId: "shop",
  tag: "v1",
  basis: "rb1.x",
} as const;
const rollbackPath = "/api/web/apps/shop/releases/v1/rollback";

// witness: packages/client-runtime/src/data/operations/coordinator.ts | registered.answerByReplay === true && → false &&
it.effect(
  "OP-RB-CUT: A roll back whose answer was cut after HQ committed it is found again under its own id with the release it made; breaks: a forgotten press, or a second release",
  () =>
    Effect.gen(function* () {
      const p = releaseWindow({ became: "done", committed: [] });
      const id = yield* afterResends(p.operations.submit(seenRollback));
      expect(p.calls).toEqual([
        ...Array(5).fill(rollbackPath),
        "/api/presses/settle",
        rollbackPath,
      ]);
      expect(p.bodies).toEqual(Array(6).fill({ requestId: id, basis: "rb1.x" }));
      expect(p.store.state().operations.get(id)?.receipt).toMatchObject({
        operationId: "v0.1.3",
        acceptance: { kind: "accepted", result: { tag: "v0.1.3" } },
      });
      expect(p.events.at(-1)).toMatchObject({ became: "done" });
    }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts | result.became === "done" && → result.became !== "never_arrived" &&
it.effect(
  "OP-NO-STAYS: A release HQ refused stays refused once its lost answer is settled and nothing is sent after it; breaks: it goes through at the return",
  () =>
    Effect.gen(function* () {
      const p = releaseWindow({
        became: "refused",
        code: "conflict",
        reason: "nothing_to_change",
      });
      const id = yield* afterResends(p.operations.submit(seenRollback));
      expect(p.calls.at(-1)).toBe("/api/presses/settle");
      expect(operationProgress.derive(readsOfState(p.store.state()), id)).toMatchObject({
        stage: "refused",
        reason: "Production runs these already.",
      });
      const sends = p.calls.length;
      yield* p.operations.resumePress({
        kind: "roll-back",
        orgId: ORG,
        appId: "shop",
        tag: "v1",
        requestId: "reopened",
        sentAt: 0,
      });
      expect(p.calls.slice(sends)).toEqual(["/api/presses/settle"]);
    }),
);

// witness: packages/client-runtime/src/data/operations/flowWrites.ts | keptPress: changePressKey, → keptPress: kind==="send-back-draft" ? undefined : changePressKey,
it.effect("OP-KEPTACTS: Only the converted route variants can close an unanswered ID", () =>
  Effect.gen(function* () {
    const kinds = OPERATION_KINDS.filter((k) => k.keptPress && !k.answerByReplay).map(
      (k) => k.kind,
    );
    expect(kinds.sort()).toEqual(
      [
        ...new Set([
          ...Object.values(pressIntents).map((i) => i.kind),
          "close-reviewed-change",
          "task-source",
        ]),
        ...PROJECT_PRESS_KINDS,
      ].sort(),
    );
    for (const intent of Object.values(pressIntents)) {
      expect(operationKind(OPERATION_KINDS, intent).keptPress?.(intent, "id", 1)).toEqual({
        kind: intent.kind,
        link: intent.link,
        orgId: ORG,
        requestId: "id",
        sentAt: 1,
        // That the person's words went with it, never the words.
        ...("note" in intent && { withNote: true }),
      });
    }

    const calls: string[] = [];
    const operations = makeOperations({
      store: makeAccountStore(AtomRegistry.make()),
      makeId: () => String(calls.length),
      executors: {
        hq: {
          submit: (_, intent) => {
            calls.push(intent.kind);
            return Effect.fail({ outcome: "uncertain-acceptance", message: "Lost" });
          },
          settlePress: () => {
            calls.push("settle");
            return Effect.succeed({
              became: "never_arrived",
              code: "never_arrived",
              reason: "never_arrived",
            });
          },
        },
      },
    });
    yield* afterResends(
      operations.submit({
        kind: "release",
        orgId: ORG,
        appId: "app",
        tag: "v1",
        groupHead: HEAD,
        entries: [],
      }),
    );
    yield* afterResends(
      operations.submit({
        kind: "start-mate-handover",
        orgId: ORG,
        projectId: "project",
        id: "id",
        ownerUserId: "owner",
      }),
    );
    expect(calls).not.toContain("settle");
  }),
);

// witness: packages/client-runtime/src/zerops/changeAct.ts | endTask: picture.endTask → endTask: !picture.endTask
it.effect("OP-OFFERBODY: Each new write sends the captured offer and only its choices.", () =>
  Effect.gen(function* () {
    const old = decodeChange(DRAFT_CHANGE);
    const look = changeReviewLook(old, undefined);
    expect(changeReviewActions(old, look)).toEqual([]);
    const offered = handOffers("force-merge", "review", "ask", "rebuild-merge", "stop", "drop");
    const change = decodeChange({ ...DRAFT_CHANGE, said: offered, may: ["accept"] });
    const actions = changeReviewActions(change, changeReviewLook(change, undefined));
    expect(actions.map(({ press }) => press)).toEqual([
      "force-merge",
      "review",
      "ask",
      "rebuild-merge",
      "drop",
    ]);
    const ask = actions[2]!;
    expect(askingPeople(ask, [])).toBeUndefined();
    expect(askingPeople(ask, [""])).toBeUndefined();
    expect(askingPeople(ask, Array(201).fill("a"))).toBeUndefined();
    expect(askingPeople(ask, ["b", "a"])).toMatchObject({
      write: { basis: "ask", userIds: ["b", "a"] },
    });
    const action = actions.find((a) => a.press === "drop");
    expect(action).toBeDefined();
    if (!action || !("write" in action)) return;
    const bodies: unknown[] = [];
    const ops = changeOperations(makeAccountStore(AtomRegistry.make()), ({ body }) => {
      bodies.push(body);
      return Response.json({ state: "closed" });
    });
    const requestId = yield* afterResends(ops.submit({ ...action.write, orgId: ORG }));
    expect(bodies).toEqual([{ requestId, basis: "drop", endTask: true }]);
    const current = decodeChange({
      ...DRAFT_CHANGE,
      said: {
        ...offered,
        may: [{ act: "drop", basis: "changed" }],
        drop: { ...offered.drop, endTask: false },
      },
    });
    const [later] = changeReviewActions(current, changeReviewLook(current, undefined));
    expect(later).toMatchObject({ write: { basis: "changed", endTask: false } });
    if (!later || !("write" in later)) return;
    const next = yield* afterResends(ops.submit({ ...later.write, orgId: ORG }));
    expect(bodies.at(-1)).toEqual({ requestId: next, basis: "changed", endTask: false });
  }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ? { basis: intent.basis } → ? { basis: requestId }
it.effect(
  "OP-SAVEDBACK: A delayed Send back preserves message, identity and original subject through recovery.",
  () =>
    Effect.gen(function* () {
      const change = decodeChange({
        ...DRAFT_CHANGE,
        may: ["send-back"],
        said: handOffers("send-back"),
      });
      const [action] = changeReviewActions(change, changeReviewLook(change, undefined));
      expect(action).toMatchObject({ write: { basis: "send-back", link: CHANGE_LINK } });
      if (!action || !("write" in action)) return;
      if (action.write.kind !== "send-back-draft") throw new Error("Missing Send back");
      const bodies: unknown[] = [];
      const wires: unknown[] = [];
      const ops = changeOperations(
        makeAccountStore(AtomRegistry.make()),
        ({ path, body }, wire) => {
          if (path === "/api/presses/settle") return Response.json({ became: "done" });
          wires.push(wire);
          bodies.push(body);
          throw new Error("Lost answer");
        },
      );
      const requestId = yield* afterResends(
        ops.submit({ ...action.write, orgId: ORG, note: "Check the worker." }),
      );
      expect(bodies).toEqual(
        Array(5).fill({ requestId, basis: "send-back", note: "Check the worker." }),
      );
      const pins = { expectedText: "Originally saved", expectedHeads: { web: HEAD } };
      const legacy = changeOperations(makeAccountStore(AtomRegistry.make()), ({ body }, wire) => {
        wires.push(wire);
        bodies.push(body);
        return Response.json({});
      });
      const saved = yield* afterResends(
        legacy.submit({ kind: "send-back-draft", orgId: ORG, link: CHANGE_LINK, ...pins }),
      );
      expect(bodies.at(-1)).toEqual({ requestId: saved, ...pins });
      // HQ takes pins only under the number they were written for.
      expect(wires).toEqual([...Array(5).fill("18"), "17"]);
    }),
);
