import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import { AtomRegistry } from "effect/reactivity";
import * as TestClock from "effect/testing/TestClock";
import { HqError, makeHqApi } from "../../zerops/hq/client.ts";
import { knownRefusalWords } from "../../zerops/hq/refusals.ts";
import { liveZerops, ORG } from "../__fixtures__/account.ts";
import { afterResends } from "../__fixtures__/operations.ts";
import { gitEnvironment } from "../__fixtures__/hqWire.ts";
import { seedHqNavigation, type SeededHq } from "../__fixtures__/hqNavigation.ts";
import { HQ_AWAY_BUDGET_MS, hqAwayAnswer } from "../projections/hqLink.ts";
import { hqNavigation } from "../projections/hqNavigation.ts";
import { operationProgress } from "../projections/operation.ts";
import { mateProjectChangeOf } from "../projections/mateProjectChange.ts";
import { mateRestartsAtZerops } from "../projections/mateRestart.ts";
import { recoveryOutcome } from "../projections/restartEvidence.ts";
import type { AccountInput } from "../reducer.ts";
import { makeAccountStore, readsOfState, type AccountStore } from "../store.ts";
import { linkKeys, operationResult } from "../model.ts";
import { makeOperations } from "./coordinator.ts";
import { makeHqExecutor, type HqWrites } from "./executors/hq.ts";
import { HQ_WRITE_KINDS } from "./hqWrites.ts";
import { mateRestartIntent } from "./mateRestart.ts";
import { personaTemplatesScope } from "../families/hqPersonaTemplates.ts";
import {
  hqAppsScope,
  hqOrgWaitsScope,
  placementFamily,
  placementsScope,
} from "../families/hqNavigation.ts";
import { personaTemplateWrite } from "../projections/hqPersonaTemplates.ts";
import { hqBirthDeletionFamily, hqBirthDeletionsScope } from "../families/hqBirthDeletion.ts";
import {
  birthDeletionAcknowledgementId,
  birthDeletionOutcomes,
} from "../projections/birthDeletion.ts";

function account(navigation: SeededHq = {}) {
  const store = makeAccountStore(AtomRegistry.make());
  liveZerops({ running: [] }).forEach(store.dispatch);
  seedHqNavigation(store, ORG, navigation);
  return store;
}

function operationsOf(store: AccountStore, api: Partial<HqWrites>) {
  return makeOperations({
    store,
    makeId: () => "r1",
    executors: {
      hq: makeHqExecutor({
        store,
        apiOf: () => api as HqWrites,
        active: () => true,
      }),
    },
  });
}

const progress = (store: AccountStore, id: string) =>
  operationProgress.derive(readsOfState(store.state()), id);

type App = NonNullable<SeededHq["structure"]>["apps"][number];
const shop: App = { id: "app-1", name: "Shop", projects: [], births: [], environments: [] };
const lost = new HqError({ kind: "uncertain", code: "network", message: "The answer was lost." });
const expiry = "2099-01-01T00:00:00.000Z";
const hqLostAt = 1_000;

function beforeHqAnswers() {
  const store = makeAccountStore(AtomRegistry.make());
  const key = linkKeys.hq(ORG);
  store.dispatch({ kind: "stream", key, now: 0, event: { kind: "demand", demanded: true } });
  store.dispatch({ kind: "stream", key, now: 0, event: { kind: "handshake" } });
  return store;
}

function afterHqLoss(kind: "restarting" | "unreachable") {
  const store = account();
  const key = linkKeys.hq(ORG);
  store.dispatch({
    kind: "stream",
    key,
    now: hqLostAt,
    event: {
      kind: "fault",
      fault: {
        outcome: "transient",
        message: "reset",
        ...(kind === "restarting" ? { plannedEnd: true } : {}),
      },
      jitter: 0,
    },
  });
  store.dispatch({
    kind: "stream",
    key,
    now: hqLostAt + HQ_AWAY_BUDGET_MS[kind] + 1,
    event: { kind: "grace-over", since: hqLostAt },
  });
  return store;
}

function hqDoor(answer: NonNullable<Parameters<typeof makeHqApi>[0]["fetch"]>) {
  return makeHqApi({
    reloadRequired: () => {},
    orgId: ORG,
    address: "https://hq.example",
    now: () => 0,
    accessToken: async () => ({ token: "person-token", expiresAt: expiry }),
    openSocket: () => {
      throw new Error("No socket in this case");
    },
    fetch: async (url, init) =>
      new URL(url).pathname === "/api/door"
        ? Response.json({ session: "session-1", expiresAt: expiry })
        : answer(url, init),
  });
}

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | intent.kind === "start-mate-stop" ? "stop" : "start" → "start"
it.effect(
  "OP71: A Mate's Stop and Start each carry just the request id and person's token with expiry to the matching HQ endpoint, and a lost answer follows only the matching navigation operation",
  () =>
    Effect.gen(function* () {
      const project = { projectId: "mate-1", name: "Shop", mate: { face: "sky" } };
      for (const [intent, verb, operationKind, phase] of [
        ["start-mate-stop", "stop", "mate_stop", "stop_requested"],
        ["start-mate-start", "start", "mate_start", "start_requested"],
      ] as const) {
        const store = account();
        const scope = placementsScope(ORG);
        const generation = readsOfState(store.state()).stream(scope).generation;
        let revision = 0;
        const publish = (id: string) => {
          const value = placementFamily.hq!.decode(
            {
              ...project,
              appId: null,
              kind: "mate",
              operation: {
                id,
                kind: operationKind,
                phase,
                at: "now",
                acceptedAt: "now",
                continueBy: "maker",
                offers: ["continue", "end"],
                failure: { step: verb, code: "token_expired", at: "now", origin: "hq" },
              },
            },
            `project:${project.projectId}`,
          );
          expect(value).not.toBeNull();
          store.dispatch({
            kind: "delivery",
            via: "hq-stream",
            scopes: [{ scope, generation }],
            reset: false,
            removals: [],
            rows: [
              {
                family: "placement",
                id: project.projectId,
                value: value!,
                revision: { kind: "hq", incarnation: "seed", revision: ++revision },
              },
            ],
          });
        };
        const starts: unknown[] = [];
        const operations = operationsOf(
          store,
          hqDoor(async (url, init) => {
            starts.push({
              path: new URL(url).pathname,
              method: init?.method,
              body: JSON.parse(String(init?.body)),
            });
            throw new Error("The answer was lost");
          }),
        );
        yield* afterResends(
          operations.submit({
            kind: intent,
            orgId: ORG,
            projectId: project.projectId,
            id: "ours",
          }),
        );
        expect(starts.length).toBeGreaterThan(1);
        for (const start of starts)
          expect(start).toEqual({
            path: `/api/projects/mate-1/${verb}`,
            method: "POST",
            body: { id: "ours", accessToken: "person-token", expiresAt: expiry },
          });
        publish("theirs");
        expect(progress(store, "r1")).toMatchObject({ stage: "uncertain" });
        publish("ours");
        yield* afterResends(operations.retry("r1"));
        expect(progress(store, "r1")).toMatchObject({ stage: "done", outcome: "succeeded" });
        const placement = readsOfState(store.state()).fact("placement", project.projectId);
        expect(
          mateProjectChangeOf(placement.kind === "known" ? placement.value.operation : undefined),
        ).toMatchObject({
          kind: operationKind,
          standing: { kind: "waiting", id: "ours", yours: true, endable: true },
        });
        if (verb === "start")
          expect(
            recoveryOutcome.derive(readsOfState(store.state()), {
              requestId: "r1",
              action: "start",
            }).text,
          ).toBe("The start request was accepted.");
      }
    }),
);

// witness: packages/client-runtime/src/data/projections/restartEvidence.ts | record?.intent.kind !== "mate-restart", → false,
it.effect(
  "OP-RESTARTHQ: A Mate's restart is one HQ operation under the press's id: a lost answer follows that one, and its end says the request was accepted, not that the Mate is back; breaks: a lost answer restarts the Mate twice, or a Mate still down reads as restarted",
  () =>
    Effect.gen(function* () {
      const mate = { projectId: "mate-1", name: "Shop", mate: { face: "sky" } };
      const store = account({ structure: { apps: [], ungrouped: [mate] } as never });
      const ids: unknown[] = [];
      const operations = operationsOf(
        store,
        hqDoor(async (url, init) => {
          expect(new URL(url).pathname).toBe("/api/projects/mate-1/restart");
          ids.push(JSON.parse(String(init?.body)).id);
          throw new Error("The answer was lost");
        }),
      );
      const intent = mateRestartIntent({
        orgId: ORG,
        projectId: "mate-1",
        serviceId: "s",
        atZerops: mateRestartsAtZerops.derive(readsOfState(store.state()), {
          orgId: ORG,
          projectId: "mate-1",
          serviceId: "s",
        }),
        id: "ours",
      });
      yield* afterResends(operations.submit(intent));
      const operation = {
        id: "ours",
        kind: "mate_restart",
        phase: "restart_requested",
        at: "now",
        acceptedAt: "now",
      };
      seedHqNavigation(store, ORG, {
        structure: { apps: [], ungrouped: [{ ...mate, operation }] } as never,
      });
      yield* afterResends(operations.retry("r1"));
      expect(new Set(ids)).toEqual(new Set(["ours"]));
      expect(
        recoveryOutcome.derive(readsOfState(store.state()), { requestId: "r1", action: "restart" })
          .text,
      ).toBe("The restart request was accepted.");
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | value: intent.follows ? "every-push" : "manual" → value: "every-push"
it.effect(
  "OP-STAGESWITCH: Holding a Mate's stage, or letting it follow main again, writes the Mate's own After merge at HQ; breaks: a stage a person holds is still deployed at every merge",
  () =>
    Effect.gen(function* () {
      const sent: Array<unknown> = [];
      const own = (value: "every-push" | "manual") => ({
        set: value,
        value,
        from: "mate",
        setBy: "Ada",
        setAt: "2026-12-22T00:00:00.000Z",
        choices: ["every-push", "manual"],
      });
      const operations = operationsOf(
        account(),
        hqDoor(async (url, init) => {
          sent.push([init?.method, new URL(url).pathname, JSON.parse(String(init?.body))]);
          return Response.json({
            afterAccept: own("manual"),
            afterMerge: own("manual"),
            may: ["set"],
          });
        }),
      );
      for (const follows of [false, true])
        yield* operations.submit(
          {
            kind: "set-mate-stage-follows",
            orgId: ORG,
            projectId: "mate-1",
            follows,
          },
          String(follows),
        );
      expect(sent).toEqual([
        ["PUT", "/api/mates/mate-1/follow", { setting: "afterMerge", value: "manual" }],
        ["PUT", "/api/mates/mate-1/follow", { setting: "afterMerge", value: "every-push" }],
      ]);
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | api.startMateRename(intent.projectId, { id: intent.id, name: intent.name }) → api.startMateRename(intent.projectId, { id: intent.id, name: intent.projectId })
it.effect(
  "OP72: Renaming a Mate sends the full name and the person's token to HQ's project rename once",
  () =>
    Effect.gen(function* () {
      const store = account();
      const writes: unknown[] = [];
      const operations = operationsOf(
        store,
        hqDoor(async (url, init) => {
          writes.push([new URL(url).pathname, init?.method, JSON.parse(String(init?.body))]);
          return Response.json(
            { operation: { id: "rename-1", kind: "mate_rename" } },
            { status: 202 },
          );
        }),
      );
      yield* operations.submit({
        kind: "start-mate-rename",
        orgId: ORG,
        projectId: "mate-1",
        id: "rename-1",
        name: "Shop - Echo",
      });
      expect(writes).toEqual([
        [
          "/api/projects/mate-1/rename",
          "POST",
          {
            id: "rename-1",
            name: "Shop - Echo",
            accessToken: "person-token",
            expiresAt: expiry,
          },
        ],
      ]);
      expect(progress(store, "r1")).toMatchObject({ stage: "done", outcome: "succeeded" });
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | api.startEnvironment(intent.appId, intent.start) → api.startEnvironment(intent.appId, { ...intent.start, tier: "production" })
it.effect(
  "OP73: A plain stage asks HQ to create the named stage from its recipe and keeps HQ's refusal when the tier is gone",
  () =>
    Effect.gen(function* () {
      const store = account();
      const writes: unknown[] = [];
      const operations = operationsOf(
        store,
        hqDoor(async (url, init) => {
          writes.push([new URL(url).pathname, init?.method, JSON.parse(String(init?.body))]);
          return Response.json({ code: "conflict", reason: "recipe_tier_absent" }, { status: 409 });
        }),
      );
      yield* operations.submit({
        kind: "start-environment",
        orgId: ORG,
        appId: shop.id,
        start: {
          id: "stage-1",
          tier: "stage",
          create: { name: "Shop - Stage", access: { changes: [] } },
        },
      });
      expect(writes).toEqual([
        [
          "/api/apps/app-1/environments",
          "POST",
          {
            id: "stage-1",
            tier: "stage",
            create: { name: "Shop - Stage", access: { changes: [] } },
            accessToken: "person-token",
            expiresAt: expiry,
          },
        ],
      ]);
      expect(progress(store, "r1")).toMatchObject({
        stage: "refused",
        reason: "This project's recipe no longer declares that tier. Read the recipe again.",
      });
    }),
);

// witness: packages/client-runtime/src/data/operations/coordinator.ts |               ...(fault.recipe === undefined ? {} : { recipe: fault.recipe }), →               ...{},
it.effect(
  "OP-STAGE-MOVED: A Stage's start carries the commit its person saw, and HQ's refusal of a moved one keeps the commit and the file the Stage would get now; breaks: a Stage is made with services nobody was shown, or its refusal has nothing to show",
  () =>
    Effect.gen(function* () {
      const store = account();
      const [seen, now] = ["a".repeat(40), "b".repeat(40)];
      const importYaml = "services:\n  - hostname: search\n    type: meilisearch@1.20\n";
      const heads: unknown[] = [];
      const operations = operationsOf(
        store,
        hqDoor(async (_url, init) => {
          heads.push(JSON.parse(String(init?.body)).recipeHead);
          return Response.json(
            { code: "conflict", reason: "group_moved", revision: now, importYaml },
            { status: 409 },
          );
        }),
      );
      yield* operations.submit({
        kind: "start-environment",
        orgId: ORG,
        appId: shop.id,
        start: {
          id: "stage-1",
          tier: "stage",
          recipeHead: seen,
          create: { name: "Shop - Stage", access: { changes: [] } },
        },
      });
      expect(heads).toEqual([seen]);
      expect(progress(store, "r1")).toMatchObject({
        stage: "refused",
        code: "group_moved",
        recipe: { revision: now, importYaml },
      });
    }),
);

// witness: packages/client-runtime/src/data/operations/hqWrites.ts | return { ...shown(...declared), replayByRequestId: true }; → return shown(...declared);
it.effect(
  "OP-PUT-LIVE-LOST: A Put live whose answer was lost is sent again by itself under its own id, and stands as asked, never as unconfirmed, until HQ answers; breaks: a person whose network changed at the press is told to check the project, or a second production is started",
  () =>
    Effect.gen(function* () {
      const store = account();
      const sent: unknown[] = [];
      const operations = operationsOf(
        store,
        hqDoor(async (_url, init) => {
          sent.push(JSON.parse(String(init?.body)));
          if (sent.length === 1) throw new TypeError("network error");
          return Response.json({ id: "live-1" }, { status: 202 });
        }),
      );
      const pressed = yield* operations
        .submit(
          {
            kind: "start-put-live",
            orgId: ORG,
            appId: shop.id,
            start: {
              id: "live-1",
              production: { name: "Shop - Production", access: { changes: [] } },
              release: { tag: "v0.1.0", groupHead: "a".repeat(40), entries: [] },
              approves: [],
            },
          } as never,
          "live-1",
        )
        .pipe(Effect.forkChild);
      yield* Effect.promise(() => new Promise<void>((next) => setImmediate(next)));
      yield* TestClock.adjust(900);
      expect(sent).toHaveLength(1);
      expect(progress(store, "live-1")).toEqual({ stage: "uncertain", next: "asking-owner" });
      yield* TestClock.adjust(100);
      yield* Fiber.join(pressed);
      expect(sent).toHaveLength(2);
      expect(sent[1]).toEqual(sent[0]);
      expect(progress(store, "live-1").stage).not.toBe("uncertain");
    }),
);

// witness: packages/client-runtime/src/data/operations/hqWrites.ts | return outcome === "done" || outcome === "unconfirmed_setup" ? { kind: "succeeded" } : null; → return outcome === "done" ? { kind: "succeeded" } : null;
it.effect(
  "OP67: A birth deletion sends its own id, follows its HQ navigation outcome and presents an unconfirmed-setup warning once before acknowledging it, staying ended afterward; breaks: an accepted start is mistaken for completion, another deletion is followed, the warning repeats, or an acknowledged deletion reopens",
  () =>
    Effect.gen(function* () {
      const store = account();
      const scope = hqBirthDeletionsScope(ORG);
      for (const event of [
        { kind: "demand", demanded: true },
        { kind: "attempt" },
        { kind: "handshake" },
      ] as const)
        store.dispatch({ kind: "stream", key: scope, now: 0, event });
      const generation = readsOfState(store.state()).stream(scope).generation;
      let revision = 0;
      const publish = (id: string, outcome?: "unconfirmed_setup", waiting = false) => {
        const value = {
          id,
          birthId: "birth-1",
          projectId: "project-1",
          operation: {
            id,
            kind: "birth_deletion",
            phase: "accepted",
            at: "now",
            acceptedAt: "now",
            ...(waiting
              ? {
                  failure: { step: "delete", code: "token_expired", at: "now", origin: "hq" },
                  continueBy: "maker",
                  offers: ["continue", "end"],
                }
              : {}),
          },
          ...(outcome === undefined
            ? {}
            : { outcome, unconfirmedSetup: ["mate_key", "zcp_service"] }),
        };
        const decoded = hqBirthDeletionFamily.hq!.decode(value, `birth-deletion:${id}`);
        expect(decoded).toEqual(value);
        store.dispatch({
          kind: "delivery",
          via: "hq-stream",
          scopes: [{ scope, generation }],
          reset: false,
          rows: [
            {
              family: "hqBirthDeletion",
              id,
              value: decoded!,
              revision: { kind: "hq", incarnation: "core", revision: ++revision },
            },
          ],
          removals: [],
        });
        store.dispatch({ kind: "hq-ready", scopes: [{ scope, generation }] });
      };
      const sent: unknown[] = [];
      const operations = operationsOf(store, {
        deleteBirth: async (...args) => {
          sent.push(["delete", ...args]);
        },
        acknowledgeBirthDeletion: async (...args) => {
          sent.push(["acknowledge", ...args]);
        },
      });
      yield* operations.submit({
        kind: "delete-birth",
        orgId: ORG,
        appId: "app-1",
        birthId: "birth-1",
        id: "ours",
      });
      expect(sent).toEqual([["delete", "birth-1", { id: "ours" }]]);
      expect(progress(store, "r1").stage).toBe("accepted");
      publish("other", "unconfirmed_setup");
      expect(progress(store, "r1").stage).toBe("accepted");
      publish("ours");
      expect(progress(store, "r1").stage).toBe("reflected");
      publish("ours", undefined, true);
      expect(progress(store, "r1").stage).toBe("reflected");
      expect(
        birthDeletionOutcomes
          .derive(readsOfState(store.state()), ORG)
          .some((item) => item.id === "ours"),
      ).toBe(false);
      publish("ours", "unconfirmed_setup");
      expect(progress(store, "r1")).toMatchObject({ stage: "done", outcome: "succeeded" });
      const outcomes = birthDeletionOutcomes.derive(readsOfState(store.state()), ORG);
      expect(outcomes.find((item) => item.id === "ours")?.unconfirmedSetup).toEqual([
        "mate_key",
        "zcp_service",
      ]);
      yield* operations.submit(
        {
          kind: "acknowledge-birth-deletion",
          orgId: ORG,
          id: "ours",
          settlement: { kind: "succeeded" },
        },
        birthDeletionAcknowledgementId(ORG, "ours"),
      );
      expect(sent).toEqual([
        ["delete", "birth-1", { id: "ours" }],
        ["acknowledge", "ours"],
      ]);
      expect(
        birthDeletionOutcomes
          .derive(readsOfState(store.state()), ORG)
          .some((item) => item.id === "ours"),
      ).toBe(false);
      store.dispatch({
        kind: "delivery",
        via: "hq-stream",
        scopes: [{ scope, generation }],
        reset: false,
        rows: [],
        removals: [{ family: "hqBirthDeletion", id: "ours" }],
      });
      expect(progress(store, "r1")).toMatchObject({ stage: "done", outcome: "succeeded" });
    }),
);

function hqSays(store: AccountStore, apps: readonly App[]) {
  seedHqNavigation(store, ORG, { structure: { apps, ungrouped: [] } });
}

// witness: packages/client-runtime/src/data/operations/hqWrites.ts | if (structureOf(read, intent.appId)?.operation?.id === intent.id) return [intent.id]; → if (structureOf(read, intent.appId)?.operation?.id === intent.id) return [intent.appId];
it.effect(
  "OP60: A same-name application rename with a lost answer adopts only its own new operation; breaks: a retry already accepted by HQ remains uncertain because the name was already current",
  () =>
    Effect.gen(function* () {
      const previous = {
        id: "failed-1",
        kind: "app_rename",
        phase: "failed",
        at: "2026-11-22T10:00:05Z",
        acceptedAt: "2026-11-22T10:00:00Z",
        failure: {
          step: "rename_projects",
          code: "renames_left",
          at: "2026-11-22T10:00:05Z",
          origin: "hq",
        },
      };
      const store = account({
        structure: { apps: [{ ...shop, operation: previous }], ungrouped: [] },
      });
      yield* afterResends(
        operationsOf(store, {
          startAppRename: async (_appId, start) => {
            hqSays(store, [
              { ...shop, operation: { ...previous, id: start.id, phase: "renaming" } },
            ]);
            throw lost;
          },
        }).submit({
          kind: "start-app-rename",
          orgId: ORG,
          appId: shop.id,
          id: "retry-1",
          name: shop.name,
        }),
      );
      expect(progress(store, "r1")).toMatchObject({ stage: "done", outcome: "succeeded" });

      const unchanged = account({
        structure: { apps: [{ ...shop, operation: previous }], ungrouped: [] },
      });
      yield* afterResends(
        operationsOf(unchanged, {
          startAppRename: async () => {
            throw lost;
          },
        }).submit({
          kind: "start-app-rename",
          orgId: ORG,
          appId: shop.id,
          id: "retry-2",
          name: shop.name,
        }),
      );
      expect(progress(unchanged, "r1")).toEqual({ stage: "uncertain", next: "ask-owner-again" });
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | await api.setAutoUpdatePolicy(intent.enabled); → await api.setAutoUpdatePolicy(intent.enabled).catch(() => api.setAutoUpdatePolicy(intent.enabled));
it.effect(
  "OP32: A lost policy answer is never sent again, nor adopted from another admin's matching choice",
  () =>
    Effect.gen(function* () {
      const store = account();
      const writes: boolean[] = [];
      const operations = operationsOf(store, {
        setAutoUpdatePolicy: async (enabled) => {
          writes.push(enabled);
          throw lost;
        },
      });
      yield* operations.submit({ kind: "set-auto-update-policy", orgId: ORG, enabled: false });
      const policy = { orgId: ORG, enabled: false, revision: 4 };
      const scope = `hq:${policy.orgId}:auto-update-policy` as const;
      store.dispatch({
        kind: "rows",
        scope,
        generation: readsOfState(store.state()).stream(scope).generation,
        method: "read",
        via: "hq-stream",
        rows: [
          {
            family: "hqAutoUpdatePolicy",
            id: policy.orgId,
            value: policy,
            revision: { kind: "hq", incarnation: "core", revision: policy.revision },
          },
        ],
      });

      yield* operations.retry("r1");
      expect(progress(store, "r1")).toMatchObject({ stage: "uncertain" });
      expect(writes).toEqual([false]);
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | yield* Effect.tryPromise({ try: call, catch: (cause) => faultOf(cause, true) }); → yield* Effect.tryPromise({ try: call, catch: (cause) => faultOf(cause) });
it.effect(
  "OP33: A save over a revision HQ no longer holds offers HQ's version and is never sent again",
  () =>
    Effect.gen(function* () {
      const SAVE = {
        kind: "save-persona-template",
        orgId: ORG,
        templateId: "t-1",
        revision: 2,
        name: "Reviewer",
        description: "Reads every change twice.",
        instructions: "Review before you merge.",
      } as const;

      const store = account();
      const observe = (revision: number, instructions: string) => {
        const scope = personaTemplatesScope(ORG);
        store.dispatch({
          kind: "rows",
          scope,
          generation: readsOfState(store.state()).stream(scope).generation,
          method: "read",
          via: "hq-stream",
          rows: [
            {
              family: "hqPersonaTemplates",
              id: ORG,
              value: {
                templates: [
                  {
                    id: SAVE.templateId,
                    name: SAVE.name,
                    description: SAVE.description,
                    instructions,
                    revision,
                  },
                ],
                unreadable: [],
              },
              revision: { kind: "hq", incarnation: "core", revision },
            },
          ],
        });
      };
      observe(2, SAVE.instructions);
      const revisions: number[] = [];
      const operations = operationsOf(store, {
        savePersonaTemplate: async (_id, input) => {
          revisions.push(input.revision);
          observe(3, "Ship fast.");
          throw new HqError({
            kind: "refused",
            code: "conflict",
            reason: "revision_conflict",
            status: 409,
            message: "Someone else changed this template meanwhile.",
          });
        },
      });
      yield* operations.submit(SAVE);
      yield* operations.retry("r1");
      expect(personaTemplateWrite.derive(readsOfState(store.state()), "r1")).toEqual({
        stage: "conflict",
        current: {
          id: "t-1",
          name: "Reviewer",
          description: "Reads every change twice.",
          instructions: "Ship fast.",
          revision: 3,
        },
      });
      expect(revisions).toEqual([2]);
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | : { mates: intent.mates }), → : {}),
it.effect(
  "OP34: Deleting an application sends HQ one start under one id naming every live Mate, exactly the stages, Zerops projects and productions set to go, the repositories that go and, only where it was said, that nothing stays, and the web deletes no Mate, stage or production project itself",
  () =>
    Effect.gen(function* () {
      const sent: unknown[] = [];
      const operations = operationsOf(account(), {
        startAppDeletion: async (...args) => {
          sent.push(["start-app-deletion", ...args]);
        },
        startMateDeletion: async (...args) => {
          sent.push(["start-mate-deletion", ...args]);
        },
      });
      yield* operations.submit({
        kind: "start-app-deletion",
        orgId: ORG,
        appId: "app-1",
        id: "op-1",
        mates: ["p-mate", "p-other"],
        stages: ["p-stage-a", "p-stage-b"],
        plains: ["p-plain"],
        productions: ["p-prod"],
        nothingStays: true,
        deleteRepos: ["docs"],
        deleteEnvironments: ["env-git"],
        openBirths: ["birth-1"],
        names: { "p-stage-a": "stage", "p-plain": "plain", "p-prod": "production" },
      });
      expect(sent).toEqual([
        [
          "start-app-deletion",
          "app-1",
          {
            id: "op-1",
            mates: ["p-mate", "p-other"],
            stages: ["p-stage-a", "p-stage-b"],
            plains: ["p-plain"],
            productions: ["p-prod"],
            nothingStays: true,
            deleteRepos: ["docs"],
            deleteEnvironments: ["env-git"],
            openBirths: ["birth-1"],
            names: { "p-stage-a": "stage", "p-plain": "plain", "p-prod": "production" },
          },
        ],
      ]);
      for (const optional of [
        {},
        {
          names: {},
          mates: [],
          plains: [],
          productions: [],
          deleteRepos: [],
          deleteEnvironments: [],
          openBirths: [],
        },
        { plains: [], deleteRepos: [] },
      ] as const) {
        const withoutNames: unknown[] = [];
        const next = operationsOf(account(), {
          startAppDeletion: async (...args) => {
            withoutNames.push(args);
          },
        });
        yield* next.submit({
          kind: "start-app-deletion",
          orgId: ORG,
          appId: "app-1",
          id: "op-2",
          stages: [],
          ...optional,
        });
        expect(withoutNames).toEqual([["app-1", { id: "op-2", stages: [] }]]);
      }
    }),
);

// witness: packages/client-runtime/src/data/operations/hqWrites.ts |   (read, { appId, start }) => appOperation(read, appId, start.id) !== undefined, →   (read, { appId }) => structureOf(read, appId)?.operation !== undefined,
it.effect(
  "OP59: After a lost answer an environment start is adopted only when HQ's navigation shows the application's operation under the id its press fixed, never another operation running there",
  () =>
    Effect.gen(function* () {
      const going = (id: string): App => ({
        ...shop,
        operation: {
          id,
          kind: "environment",
          phase: "accepted",
          at: "2026-11-23T10:00:00.000Z",
          acceptedAt: "2026-11-23T10:00:00.000Z",
        },
      });
      for (const [shownId, adopted] of [
        ["op-1", true],
        ["op-other", false],
      ] as const) {
        const store = account({ structure: { apps: [shop], ungrouped: [] } });
        yield* afterResends(
          operationsOf(store, {
            startEnvironment: async () => {
              hqSays(store, [going(shownId)]);
              throw lost;
            },
          }).submit({
            kind: "start-environment",
            orgId: ORG,
            appId: "app-1",
            start: { id: "op-1", tier: "stage", projectId: "p-stage" },
          }),
        );
        expect(progress(store, "r1").stage === "done", shownId).toBe(adopted);
      }
    }),
);

// witness: packages/client-runtime/src/data/projections/hqLink.ts | || hqAwaySaidAt(link) === null) return null; → ) return null;
it.effect(
  "OP61: A person's access change pressed before this tab's HQ link first answered is sent to HQ, as is one pressed while the menu's read keeps failing on a live link, one pressed while the link is lost after answering or once the sign-in ended is said at once and not sent, and HQ's refusal is said in its words; breaks: a Remove pressed while a member's page is still loading is refused as HQ not reachable",
  () =>
    Effect.gen(function* () {
      const remove = {
        kind: "start-access-changes",
        orgId: ORG,
        changes: [
          {
            id: "op-1",
            change: {
              kind: "remove",
              userId: "u1",
              membership: "m1",
              status: "ACTIVE",
              from: {
                roleCode: "NO_ACCESS",
                canCreateProjects: false,
                canViewFinances: false,
                canEditFinances: false,
              },
              seen: [],
            },
          },
        ],
      } as const;
      const notAnswered = () => {
        const store = makeAccountStore(AtomRegistry.make());
        liveZerops({ running: [] }).forEach(store.dispatch);
        return store;
      };
      const lostAfterAnswering = () => {
        const store = account();
        store.dispatch({
          kind: "stream",
          key: linkKeys.hq(ORG),
          now: 1_000,
          event: { kind: "fault", fault: { outcome: "transient", message: "reset" }, jitter: 0 },
        });
        return store;
      };
      const menuReadFailing = () => {
        const store = account();
        const key = hqAppsScope(ORG);
        const fault = { outcome: "transient", message: "HQ could not read this." } as const;
        store.dispatch({
          kind: "stream",
          key,
          now: 1_000,
          event: { kind: "fault", fault, jitter: 0 },
        });
        store.dispatch({
          kind: "stream",
          key,
          now: 6_001,
          event: { kind: "grace-over", since: 1_000 },
        });
        const read = readsOfState(store.state());
        expect(hqNavigation.derive(read, ORG)).toMatchObject({
          link: { kind: "unreachable" },
          writesHeld: false,
        });
        return store;
      };
      const inFlight = new HqError({
        kind: "refused",
        code: "conflict",
        reason: "operation_in_flight",
        status: 409,
        message: "A change for this person is still running. Try again once it ends.",
      });
      for (const { name, store, active, refuse, sent, said } of [
        {
          name: "not answered yet",
          store: notAnswered(),
          active: true,
          refuse: false,
          sent: true,
          said: null,
        },
        { name: "live", store: account(), active: true, refuse: false, sent: true, said: null },
        {
          name: "the menu's read failing",
          store: menuReadFailing(),
          active: true,
          refuse: false,
          sent: true,
          said: null,
        },
        {
          name: "refused by HQ",
          store: account(),
          active: true,
          refuse: true,
          sent: true,
          said: "A change for this person is still running. Try again once it ends.",
        },
        {
          name: "lost after answering",
          store: lostAfterAnswering(),
          active: true,
          refuse: false,
          sent: false,
          said: "Mate's servers aren't reachable. Try again shortly.",
        },
        {
          name: "sign-in ended",
          store: account(),
          active: false,
          refuse: false,
          sent: false,
          said: "This Zerops sign-in has ended.",
        },
      ]) {
        const calls: string[] = [];
        const operations = makeOperations({
          store,
          makeId: () => "r1",
          executors: {
            hq: makeHqExecutor({
              store,
              apiOf: () =>
                ({
                  startAccessChanges: async (changes) => {
                    calls.push(...changes.map(({ id }) => id));
                    if (refuse) throw inFlight;
                    return { operations: changes.map(({ id }) => ({ id })) };
                  },
                }) as Partial<HqWrites> as HqWrites,
              active: () => active,
            }),
          },
        });
        yield* operations.submit(remove);
        expect(calls, name).toEqual(sent ? ["op-1"] : []);
        expect(progress(store, "r1"), name).toMatchObject(
          said === null
            ? { stage: "done", outcome: "succeeded" }
            : { stage: "refused", reason: said },
        );
      }
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | const refusal = hqWriteRefusal(orgId); → const refusal = hqWriteRefusal("");
it("OP133: A base repair reaches the Mate once before HQ first answers and is refused without a handoff when HQ is restarting", () => {
  const requests: string[] = [];
  const api = hqDoor(async (url) => {
    requests.push(new URL(url).pathname);
    return new Response(null, { status: 204 });
  });
  const ask = (store: AccountStore) =>
    makeHqExecutor({ store, apiOf: () => api }).sendBaseRepair(ORG, () => {
      requests.push("mate-1/web#7");
    });
  expect(ask(afterHqLoss("restarting"))).toBe(
    hqAwayAnswer({ kind: "restarting", since: hqLostAt }),
  );
  expect(requests).toEqual([]);
  expect(ask(beforeHqAnswers())).toBeUndefined();
  expect(requests).toEqual(["mate-1/web#7"]);
});

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | const refusal = hqWriteRefusal(intent.orgId); → const refusal = intent.kind === "set-new-work-start" ? undefined : hqWriteRefusal(intent.orgId);
it.effect(
  "OP134: Each draft settings choice sends one value before HQ first answers and is refused without a write when HQ is away",
  () =>
    Effect.gen(function* () {
      const target = { orgId: ORG, appId: shop.id };
      for (const [intent, path, body] of [
        [
          { kind: "set-new-work-start", ...target, value: "main" },
          "new-work-start",
          { value: "main" },
        ],
        [
          { kind: "set-drop-deletes-branch", ...target, value: true },
          "drop-deletes-branch",
          { value: true },
        ],
      ] as const) {
        const puts: unknown[] = [];
        const api = hqDoor(async (url, init) => {
          puts.push({
            path: new URL(url).pathname,
            method: init?.method,
            body: JSON.parse(String(init?.body)),
          });
          return Response.json({ code: "forbidden" }, { status: 403 });
        });
        const unreachable = afterHqLoss("unreachable");
        const refused = operationsOf(unreachable, api);
        const id = yield* refused.submit(intent);
        expect(progress(unreachable, id)).toMatchObject({
          stage: "refused",
          reason: hqAwayAnswer({ kind: "unreachable", since: hqLostAt }),
        });
        yield* refused.retry(id);
        expect(puts).toEqual([]);

        yield* operationsOf(beforeHqAnswers(), api).submit(intent);
        expect(puts).toEqual([{ path: `/api/apps/app-1/${path}`, method: "PUT", body }]);
      }
    }),
);

// witness: packages/client-runtime/src/data/operations/hqWrites.ts | operation.failure?.code === "ended"; → operation.continueBy === undefined;
it("OP62: A lost End answer counts as ended only when HQ shows that operation ended or no longer shows it, never while it runs on; breaks: an End that lost to the maker's Continue is reported done while the operation keeps acting", () => {
  const end = HQ_WRITE_KINDS.find((kind) => kind.kind === "end-operation");
  for (const holder of [{ appId: "app" }, { projectId: "project" }]) {
    const intent = { kind: "end-operation", orgId: ORG, id: "op", ...holder } as const;
    const shows = (operation: unknown) =>
      end?.reflected(
        { fact: () => ({ kind: "known", value: { operation } }) } as never,
        intent as never,
        {} as never,
      );
    expect(shows({ id: "op" })).toBe(false);
    expect(shows({ id: "op", continueBy: "maker" })).toBe(false);
    expect(shows({ id: "op", failure: { code: "ended" } })).toBe(true);
    expect(shows(undefined)).toBe(true);
  }
});

// witness: packages/client-runtime/src/data/operations/hqWrites.ts |       return endedOn(appOperation(read, intent.appId, intent.id), intent.id); →       return true;
it.effect(
  "OP63: A lost answer to ending a production's removal is adopted only once HQ shows that removal ended or no longer shows it; breaks: an End HQ never took reads as done while the application stays held",
  () =>
    Effect.gen(function* () {
      const removal = {
        id: "removal-1",
        kind: "production_removal",
        phase: "delete_requested",
        at: "2026-11-23T10:00:05Z",
        acceptedAt: "2026-11-23T10:00:00Z",
        continueBy: "u-maker",
        offers: ["end"],
        failure: {
          step: "delete_project",
          code: "token_expired",
          at: "2026-11-23T10:00:05Z",
          origin: "hq",
        },
      };
      const production = { ...gitEnvironment, jobs: [], operation: removal };
      const held = { ...shop, environments: [production] } as unknown as App;
      const intent = { kind: "end-operation", orgId: ORG, id: removal.id, appId: shop.id } as const;

      const unchanged = account({ structure: { apps: [held], ungrouped: [] } });
      yield* operationsOf(unchanged, {
        endOperation: async () => {
          throw lost;
        },
      }).submit(intent);
      expect(progress(unchanged, "r1")).toEqual({ stage: "uncertain", next: "ask-owner-again" });

      const ended = account({ structure: { apps: [held], ungrouped: [] } });
      yield* operationsOf(ended, {
        endOperation: async () => {
          const { continueBy: _gone, ...open } = removal;
          const stopped = { ...open, offers: [], failure: { ...removal.failure, code: "ended" } };
          hqSays(ended, [
            {
              ...shop,
              environments: [{ ...production, operation: stopped }],
            } as unknown as App,
          ]);
          throw lost;
        },
      }).submit(intent);
      expect(progress(ended, "r1")).toMatchObject({ stage: "done", outcome: "succeeded" });
    }),
);

// witness: packages/client-runtime/src/data/operations/hqWrites.ts | const operation = placement.kind === "known" ? placement.value.operation : undefined; → const operation = placement.kind === "known" && placement.value.operation?.failure === undefined ? placement.value.operation : undefined;
it("OP64: After a lost answer a Mate's deletion and an application's deletion are adopted only when HQ's navigation shows the operation under the id their press fixed, whatever its state, or their target gone; breaks: a colleague's running deletion is taken for the person's refused one, or the person's own start that failed at once stays uncertain.", () => {
  for (const intent of [
    { kind: "start-mate-deletion", orgId: ORG, projectId: "p", id: "ours" },
    { kind: "start-app-deletion", orgId: ORG, appId: "a", id: "ours", stages: [] },
  ] as const) {
    const kind = HQ_WRITE_KINDS.find((entry) => entry.kind === intent.kind);
    const operationKind = intent.kind === "start-mate-deletion" ? "mate_deletion" : "app_deletion";
    const failure = { step: "delete", code: "refused", at: "2026-11-23T10:00:00Z", origin: "hq" };
    const cases = [
      [{ kind: "known", value: { operation: { id: "ours", kind: operationKind } } }, true],
      [{ kind: "known", value: { operation: { id: "ours", kind: operationKind, failure } } }, true],
      [
        {
          kind: "known",
          value: { operation: { id: "ours", kind: operationKind, failure, continueBy: "maker" } },
        },
        true,
      ],
      [{ kind: "known", value: { operation: { id: "other", kind: operationKind } } }, false],
      [{ kind: "known", value: {} }, false],
      [{ kind: "unknown" }, false],
      [{ kind: "withheld", reason: "removed" }, true],
      [{ kind: "withheld", reason: "denied" }, false],
    ] as const;
    for (const [fact, expected] of cases) {
      const read = { fact: () => fact };
      expect(
        kind?.reflected(read as never, intent as never, {} as never),
        JSON.stringify([intent.kind, fact]),
      ).toBe(expected);
    }
  }
});

// witness: packages/client-runtime/src/data/operations/hqWrites.ts | if (intent.birthId !== undefined) return false; → if (false) return false;
it.effect(
  "OP66: A birth's End is sent once and a lost answer stays uncertain even when it disappears from navigation; a refusal keeps HQ's words; breaks: a cleanup the maker continued reads as ended or a refused End goes again",
  () =>
    Effect.gen(function* () {
      const at = "2026-11-27T10:00:00.000Z";
      const birth = {
        id: "birth",
        face: "rose:seal",
        operation: { kind: "birth", phase: "delete_requested", at, acceptedAt: at },
        state: "waiting_for_maker",
        offers: ["end"],
      } as const;
      const intent = {
        kind: "end-operation",
        orgId: ORG,
        id: birth.id,
        appId: shop.id,
        birthId: birth.id,
      } as const;
      const end = HQ_WRITE_KINDS.find((kind) => kind.kind === "end-operation");
      const shows = (fact: unknown) =>
        end?.reflected({ fact: () => fact } as never, intent as never, {} as never);
      expect(shows({ kind: "unknown" })).toBe(false);
      expect(shows({ kind: "known", value: {} })).toBe(false);
      expect(shows({ kind: "known", value: { births: [birth] } })).toBe(false);
      // An Admin stops seeing the unbound birth when its maker continues it, too.
      expect(shows({ kind: "known", value: { births: [] } })).toBe(false);
      const held = { ...shop, births: [birth] };
      for (const outcome of ["lost", "refused", "hidden", "answered"] as const) {
        const store = account({ structure: { apps: [held], ungrouped: [] } });
        const calls: string[] = [];
        const operations = operationsOf(store, {
          endOperation: async (id) => {
            calls.push(id);
            if (outcome === "hidden") hqSays(store, [{ ...shop, births: [] }]);
            if (outcome === "refused")
              throw new HqError({
                kind: "refused",
                code: "conflict",
                reason: "operation_not_waiting",
                message: "This operation is no longer waiting.",
              });
            if (outcome !== "answered") throw lost;
          },
        });
        yield* operations.submit(intent);
        expect(calls).toEqual(["birth"]);
        expect(progress(store, "r1")).toMatchObject(
          outcome === "lost" || outcome === "hidden"
            ? { stage: "uncertain" }
            : outcome === "refused"
              ? { stage: "refused", reason: "This operation is no longer waiting." }
              : { stage: "done", outcome: "succeeded" },
        );
      }
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | intent.kind === "continue-operation" → intent.kind === "end-operation"
it.effect(
  "OP-CONTINUEAGAIN: A Continue lost on its way goes to HQ again at the person's next press while its operation still waits, never by itself; breaks: every further press of Continue only looks and the operation waits for good",
  () =>
    Effect.gen(function* () {
      const store = account({ structure: { apps: [shop], ungrouped: [] } });
      const scope = hqOrgWaitsScope(ORG);
      const waits: ReadonlyArray<AccountInput> = [
        { kind: "baseline-begin", scope, generation: 1 },
        {
          kind: "baseline-commit",
          scope,
          generation: 1,
          via: "hq-stream",
          members: [ORG],
          rows: [
            {
              family: "hqOrgWaits",
              id: ORG,
              value: { rows: [{ kind: "operation", key: "op-1", need: "token_expired" }] },
              revision: { kind: "hq", incarnation: "i", revision: 1 },
            },
          ],
        },
      ];
      for (const input of waits) store.dispatch(input);
      let sent = 0;
      const operations = operationsOf(store, {
        continueOperation: async () => {
          sent += 1;
          if (sent === 1) throw lost;
        },
      });
      yield* operations.submit({ kind: "continue-operation", orgId: ORG, id: "op-1", row: true });
      expect(sent).toBe(1);
      expect(progress(store, "r1")).toMatchObject({ stage: "uncertain" });
      yield* operations.retry("r1");
      expect(progress(store, "r1")).toMatchObject({ stage: "unsent" });
      yield* operations.retry("r1");
      expect(sent).toBe(2);
      expect(progress(store, "r1").stage).not.toBe("uncertain");
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | const reason = refusal?.reasonCode ?? refusal?.reason; → const reason = refusal?.reason;
it("OP-REASON-CODE: A refusal HQ says as a sentence with its code beside it (a release 409's reasonCode) reaches the web as that code in the web's words, and one with no code beside keeps its reason; breaks: a release whose plan changed reads HQ's sentence where the web has words for its code", async () => {
  const refused = (body: object) =>
    hqDoor(async () => Response.json(body, { status: 409 }))
      .startEnvironment(shop.id, { id: "stage-1", tier: "stage" })
      .then(
        () => undefined,
        (error: unknown) => (error instanceof HqError ? [error.reason, error.message] : error),
      );
  const changed = await refused({
    code: "conflict",
    reason: "The release plan changed since it was reviewed; review the release again.",
    reasonCode: "release_plan_changed",
  });
  expect(changed).toEqual([
    "release_plan_changed",
    knownRefusalWords({ code: "conflict", reason: "release_plan_changed" }),
  ]);
  expect(await refused({ code: "conflict", reason: "recipe_tier_absent" })).toEqual([
    "recipe_tier_absent",
    "This project's recipe no longer declares that tier. Read the recipe again.",
  ]);
});

// witness: packages/client-runtime/src/zerops/hq/client.ts |       hqSentence ?? →       undefined ??
it("OP-REASON-CODE-NEW: A code beside HQ's sentence that this build has no words for (a newer HQ's) is said in HQ's sentence, never as the bare code; breaks: a Mate's web not yet updated reads HQ refused this (release_x)", async () => {
  const error = await hqDoor(async () =>
    Response.json(
      { code: "conflict", reason: "Something new stops this release.", reasonCode: "release_x" },
      { status: 409 },
    ),
  )
    .startEnvironment(shop.id, { id: "stage-1", tier: "stage" })
    .then(
      () => undefined,
      (cause: unknown) => cause,
    );
  expect(error instanceof HqError ? error.message : error).toBe(
    "Something new stops this release.",
  );
});

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | { ref: intent.ref } → {}
it.effect(
  "OP-FOLLOW-REF: Keeping a GitHub repository in Mate starts one operation at HQ, under the press's own id, that names every repository asked and the branch or tag the ask named with its address, and the address alone when the ask named none; breaks: HQ makes GitHub's default branch the repository's main instead of the branch the person was asked about",
  () =>
    Effect.gen(function* () {
      const bodies: unknown[] = [];
      const follow = {
        kind: "follow-github-repository",
        orgId: ORG,
        appId: "app-1",
        id: "f0b1f7ae-2a5e-4a0b-9d5e-6a1f3f0f7c11",
        repos: ["web", "api"],
        url: "https://github.com/o/web",
      } as const;
      for (const intent of [{ ...follow, ref: "release/2.1" }, follow]) {
        const operations = operationsOf(account(), {
          startFollows: async (appId, request) => {
            bodies.push({ appId, request });
          },
        });
        yield* operations.submit(intent);
      }
      expect(bodies).toEqual([
        {
          appId: "app-1",
          request: { id: follow.id, url: follow.url, repos: ["web", "api"], ref: "release/2.1" },
        },
        { appId: "app-1", request: { id: follow.id, url: follow.url, repos: ["web", "api"] } },
      ]);
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts |             try: () => api.checkRepoRemote(intent.appId, intent.repo), →             try: async () => {},
it.effect(
  "OP-CHECK-GITHUB: Check again asks HQ to ask GitHub again for that repository of that application, and succeeds on HQ's answer; breaks: a person who fixed GitHub's rule presses Check again and HQ is never asked, so the refused push waits for the change to move",
  () =>
    Effect.gen(function* () {
      const asked: unknown[] = [];
      const operations = operationsOf(account(), {
        checkRepoRemote: async (appId, repo) => {
          asked.push({ appId, repo });
        },
      });
      yield* operations.submit({
        kind: "check-github-repository",
        orgId: ORG,
        appId: "app-1",
        repo: "web",
      });
      expect(asked).toEqual([{ appId: "app-1", repo: "web" }]);
    }),
);

// witness: packages/client-runtime/src/data/operations/hqGithubRemote.ts | replayByRequestId: true, →
it.effect(
  "OP-FOLLOW-AGAIN: Keeping a GitHub repository in Mate whose answer was lost is sent again under the press's own id; breaks: the card waits on a start HQ never took, or a second press starts a second follow",
  () =>
    Effect.gen(function* () {
      const ids: string[] = [];
      const operations = operationsOf(account(), {
        startFollows: async (_appId, request) => {
          ids.push(request.id);
          if (ids.length === 1) throw lost;
        },
      });
      yield* afterResends(
        operations.submit({
          kind: "follow-github-repository",
          orgId: ORG,
          appId: "app-1",
          id: "f0b1f7ae-2a5e-4a0b-9d5e-6a1f3f0f7c11",
          repos: ["web"],
          url: "https://github.com/o/web",
        }),
      );
      expect(ids).toEqual([
        "f0b1f7ae-2a5e-4a0b-9d5e-6a1f3f0f7c11",
        "f0b1f7ae-2a5e-4a0b-9d5e-6a1f3f0f7c11",
      ]);
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | try: () => api.markRestartsUnwritten(intent.projectId, intent.id), → try: async () => undefined,
it.effect(
  "OP-RESTARTS-UNWRITTEN: A value Zerops refused is told to HQ as not written; breaks: HQ waits for a write that never comes, and the card shows an approval that stands",
  () =>
    Effect.gen(function* () {
      const told: unknown[] = [];
      const store = account();
      const operations = operationsOf(store, {
        markRestartsUnwritten: async (projectId, id) => {
          told.push({ projectId, id });
        },
      });
      const request = yield* operations.submit({
        kind: "mark-restarts-unwritten",
        orgId: ORG,
        projectId: "p-1",
        id: "restarts-1",
      });
      expect(told).toEqual([{ projectId: "p-1", id: "restarts-1" }]);
      expect(progress(store, request)).toMatchObject({ stage: "done", outcome: "succeeded" });
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | (operation) => answered(requestId, intent.id, { operation }), → () => answered(requestId, intent.id),
it.effect(
  "OP-RESTARTS-MARKED: The mark that a value is written answers with HQ's restarts as they stand; breaks: a value saved after HQ ended its restarts reads as on its way for good",
  () =>
    Effect.gen(function* () {
      const failure = { step: "written", code: "not_written", at: expiry, origin: "hq" };
      const marked = function* (answer: () => Response) {
        const store = account();
        const operations = operationsOf(
          store,
          hqDoor(async () => answer()),
        );
        const id = yield* operations.submit({
          kind: "mark-restarts-written",
          orgId: ORG,
          projectId: "p-1",
          id: "restarts-1",
        });
        expect(progress(store, id)).toMatchObject({ stage: "done", outcome: "succeeded" });
        return operationResult(store.state().operations.get(id), "mark-restarts-written")
          ?.operation;
      };
      const ended = {
        id: "restarts-1",
        kind: "service_restarts",
        phase: "failed",
        at: expiry,
        acceptedAt: expiry,
        failure,
      };
      expect(yield* marked(() => Response.json({ operation: ended }))).toMatchObject({ failure });
      expect(yield* marked(() => Response.json({}))).toBeUndefined();
      expect(yield* marked(() => new Response(null, { status: 204 }))).toBeUndefined();
    }),
);

// witness: packages/client-runtime/src/zerops/hq/client.ts | JSON.stringify({ answer, asks }) → JSON.stringify({ answer })
it.effect(
  "OP-SERVICES: Answering a Mate sends the reviewed ids and explains a changed list or a creation already under way",
  () =>
    Effect.gen(function* () {
      const sent: unknown[] = [];
      const asks = ["a", "b"];
      for (const [answer, reason, words] of [
        ["create", "services_changed", "What it needs has changed. Look at it again."],
        ["not_now", "services_being_created", "It is already being created."],
      ] as const) {
        const store = account();
        const operations = operationsOf(
          store,
          hqDoor(async (url, init) => {
            sent.push([init?.method, new URL(url).pathname, JSON.parse(String(init?.body))]);
            return Response.json({ code: "conflict", reason }, { status: 409 });
          }),
        );
        yield* operations.submit({
          kind: "answer-mate-services",
          orgId: ORG,
          projectId: "mate-1",
          answer,
          asks,
        });
        expect(progress(store, "r1")).toMatchObject({ stage: "refused", reason: words });
      }
      expect(sent).toEqual(
        ["create", "not_now"].map((answer) => [
          "POST",
          "/api/mates/mate-1/services",
          { answer, asks },
        ]),
      );
    }),
);

// witness: packages/client-runtime/src/data/operations/hqWrites.ts | !intent.asks.includes(id) || answer === intent.answer → !intent.asks.includes(id) || answer !== "asked"
it.effect(
  "OP-ASKLOST: A lost Create waits for every reviewed id to show Create or disappear, ignoring later asks",
  () =>
    Effect.gen(function* () {
      const projectId = "p";
      const ask = (id: string, answer: "asked" | "create" | "not_now") => ({
        id,
        hostname: id,
        type: "",
        answer,
      });
      const nav = (serviceAsks: ReturnType<typeof ask>[]) => ({
        structure: {
          apps: [],
          ungrouped: [{ projectId, name: "Wren", mate: { face: "", serviceAsks } }],
        },
      });
      const store = account(nav([ask("a", "asked"), ask("b", "asked")]));
      const operations = operationsOf(store, {
        answerMateServices: async () => {
          throw lost;
        },
      });
      yield* operations.submit({
        kind: "answer-mate-services",
        orgId: ORG,
        projectId,
        answer: "create",
        asks: ["a", "b"],
      });
      expect(progress(store, "r1").stage).toBe("uncertain");
      seedHqNavigation(store, ORG, nav([ask("a", "not_now"), ask("c", "asked")]));
      yield* operations.retry("r1");
      expect(progress(store, "r1").stage).toBe("uncertain");
      seedHqNavigation(store, ORG, nav([ask("a", "create"), ask("c", "asked")]));
      yield* operations.retry("r1");
      expect(progress(store, "r1").stage).toBe("done");
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/hq.ts | ...(intent.elsewhere === undefined ? {} : { elsewhere: intent.elsewhere }), →
it.effect(
  "OP-MOVEDDELETE: Deleting a Mate another organization has tells HQ the person was told so; breaks: HQ asks the other organization's project to be deleted, or refuses the deletion as changed",
  () =>
    Effect.gen(function* () {
      const sent: unknown[] = [];
      const operations = operationsOf(account(), {
        startMateDeletion: async (...args) => {
          sent.push(args);
        },
      });
      yield* operations.submit({
        kind: "start-mate-deletion",
        orgId: ORG,
        projectId: "p-mate",
        id: "op-1",
        elsewhere: true,
      });
      expect(sent).toEqual([["p-mate", { id: "op-1", elsewhere: true }]]);
    }),
);
