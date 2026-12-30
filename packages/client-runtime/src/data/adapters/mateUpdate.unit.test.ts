import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Clock from "effect/Clock";
import * as TestClock from "effect/testing/TestClock";
import * as Deferred from "effect/Deferred";
import { AtomRegistry } from "effect/reactivity";
import * as Option from "effect/Option";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import {
  EnvironmentId,
  WS_METHODS,
  ZeropsMateUpdateError,
  type ExecutionEnvironmentUpdate,
} from "@t3tools/contracts";
import { PrimaryConnectionTarget } from "../../connection/model.ts";
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { EnvironmentSupervisor } from "../../connection/supervisor.ts";
import type { WsRpcProtocolClient } from "../../rpc/protocol.ts";
import type * as RpcSession from "../../rpc/session.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { mateUpdate } from "../projections/mateUpdate.ts";
import { makeMateUpdates, makeMateUpdateWire } from "./mateUpdate.ts";

type Requests = NonNullable<ExecutionEnvironmentUpdate["loader"]>["requests"];
const env = EnvironmentId.make("one");
const other = EnvironmentId.make("two");
const server = { serverVersion: "1", bootId: "old" };
const updated = { action: "updated" as const, restarted: true, serverVersion: "1", to: "2" };
const available = { installed: "1", latest: "2", available: true, checkedAt: "source" };
const setup = (overrides: Partial<Parameters<typeof makeMateUpdates>[0]> = {}) => {
  const store = makeAccountStore(AtomRegistry.make());
  let ids = 0;
  const host = makeMateUpdates({
    store,
    wire: { update: () => Effect.succeed(updated), check: () => Effect.succeed(available) },
    isCurrent: () => true,
    makeId: () => `request-${++ids}`,
    ...overrides,
  });
  return { store, host, read: (id = env) => mateUpdate.derive(readsOfState(store.state()), id) };
};

// witness: packages/client-runtime/src/data/projections/mateUpdate.ts | const request = read.fact("mateUpdateRequest", environmentId); → const request = read.fact("mateUpdateRequest", "one");
it("AD29: An update belongs to the Mate it was started on, also while that Mate's socket is down", async () => {
  const { host, read } = setup();
  await host.update(env, server, "2");
  expect(read().state).toEqual({ phase: "updating", to: "2" });
  expect(read(other).state).toEqual({ phase: "idle" });
  host.observe(env, null);
  expect(read().state.phase).toBe("updating");
  host.close();
});

// witness: packages/client-runtime/src/data/adapters/mateUpdate.ts | record.receipt === null || record.receipt.outcome.kind === "pending" → record.receipt?.outcome.kind === "pending"
it("AD30: An update whose answer was lost is never sent again, and the Mate's later evidence settles it", async () => {
  const sends: EnvironmentId[] = [];
  const { host, read } = setup({
    wire: {
      update: (id) =>
        Effect.suspend(() => {
          sends.push(id);
          return Effect.fail(
            new ZeropsMateUpdateError({ reason: "timed-out", message: "Timed out" }),
          );
        }),
      check: () => Effect.succeed(available),
    },
  });
  await host.update(env, server, "2");
  expect(read().state.phase).toBe("updating");
  expect(read().notice).toContain("answer was lost");
  await host.update(env, server, "2");
  expect(sends).toEqual([env]);
  host.observe(env, { serverVersion: "2", bootId: "new" });
  expect(read().state).toEqual({ phase: "updated", to: "2" });
  host.close();
});

// witness: packages/client-runtime/src/data/adapters/mateUpdate.ts | record.submission !== "uncertain" && → record.submission !== "recorded" &&
it.effect(
  "AD31: A version read before the Mate answers cannot turn a pending Update into a success",
  () =>
    Effect.gen(function* () {
      const started = yield* Deferred.make<void>();
      const answer = yield* Deferred.make<typeof updated>();
      const { host, read } = setup({
        wire: {
          update: () =>
            Effect.gen(function* () {
              yield* Deferred.succeed(started, undefined);
              return yield* Deferred.await(answer);
            }),
          check: () => Effect.succeed(available),
        },
      });
      const update = host.update(env, server, "2");
      yield* Deferred.await(started);
      host.observe(env, { serverVersion: "2", bootId: "new" });
      const beforeAnswer = read().state.phase;
      yield* Deferred.succeed(answer, updated);
      yield* Effect.promise(() => update);
      host.observe(env, { serverVersion: "2", bootId: "new" });
      const completed = read().state;
      host.close();
      expect(beforeAnswer).toBe("updating");
      expect(completed).toEqual({ phase: "updated", to: "2" });
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateUpdate.ts | Effect.timeoutOption(options.connectWaitMs ?? MATE_UPDATE_CONNECT_WAIT_MS), → Effect.timeout(options.connectWaitMs ?? MATE_UPDATE_CONNECT_WAIT_MS),
it.effect(
  "AD32: An update its Mate never received says it was not sent, and Update sends it again",
  () =>
    Effect.gen(function* () {
      const sends: Array<string> = [];
      const client = {
        [WS_METHODS.zeropsMateUpdate]: () =>
          Effect.sync(() => {
            sends.push("update");
            return updated;
          }),
      } as unknown as WsRpcProtocolClient;
      const link = yield* SubscriptionRef.make<Option.Option<RpcSession.RpcSession>>(Option.none());
      const supervisor = EnvironmentSupervisor.of({
        target: new PrimaryConnectionTarget({
          environmentId: env,
          label: "Milo",
          httpBaseUrl: "https://milo.example.test",
          wsBaseUrl: "wss://milo.example.test",
        }),
        session: link,
      } as unknown as EnvironmentSupervisor["Service"]);
      const registry = {
        entries: yield* SubscriptionRef.make(new Map([[env, {}]])),
        run: <A, E, R>(_: EnvironmentId, effect: Effect.Effect<A, E, R>) =>
          Effect.provideService(effect, EnvironmentSupervisor, supervisor),
        followStream: <A, E, R>(_: EnvironmentId, stream: Stream.Stream<A, E, R>) =>
          Stream.provideService(stream, EnvironmentSupervisor, supervisor),
      } as unknown as EnvironmentRegistry["Service"];
      const up = Option.some({ client, closed: Effect.never } as unknown as RpcSession.RpcSession);
      const clock = yield* Clock.Clock;
      const wire = makeMateUpdateWire(registry, { connectWaitMs: 50 });
      const { host, read } = setup({
        wire: {
          ...wire,
          update: (id, requestId) =>
            wire.update(id, requestId).pipe(Effect.provideService(Clock.Clock, clock)),
        },
      });
      const update = host.update(env, server, "2");
      yield* TestClock.adjust(50);
      yield* Effect.promise(() => update);
      expect(sends).toEqual([]);
      expect(read().state).toEqual({
        phase: "failed",
        action: "update",
        message: "This Mate is not connected, so the update was not sent. Update again once it is.",
      });
      yield* SubscriptionRef.set(link, up);
      yield* Effect.promise(() => host.update(env, server, "2"));
      expect(sends).toEqual(["update"]);
      expect(read().state).toEqual({ phase: "updating", to: "2" });
      host.close();
    }),
);

// witness: packages/client-runtime/src/data/adapters/mateUpdate.ts | record.receipt?.acceptance.kind !== "refused" && → true &&
it("AD-REFUSEDCHECK: After an Update its Mate refused, the page's check reads the release source again and the next Update is sent; breaks: Try again, which checks before it asks, does nothing for the rest of the session", async () => {
  const sends: string[] = [];
  let checks = 0;
  const { host, read } = setup({
    wire: {
      update: (_, requestId) =>
        Effect.suspend(() => {
          sends.push(requestId);
          return sends.length === 1
            ? Effect.fail(
                new ZeropsMateUpdateError({ reason: "zcp-not-found", message: "No zcp here." }),
              )
            : Effect.succeed(updated);
        }),
      check: () => Effect.sync(() => (checks++, available)),
    },
  });
  await host.update(env, server, "2");
  expect(read().state).toEqual({ phase: "failed", action: "update", message: "No zcp here." });
  expect(await host.check(env)).toEqual(available);
  expect(checks).toBe(1);
  await host.update(env, server, "2");
  expect(sends).toHaveLength(2);
  expect(read().state).toEqual({ phase: "updating", to: "2" });
  // An Update still under way keeps the check back.
  expect(await host.check(env)).toBeUndefined();
  expect(checks).toBe(1);
  host.close();
});

// witness: packages/client-runtime/src/data/projections/mateUpdate.ts | const installed = result?.installed ?? record.intent.targets; → const installed = record.intent.targets;
it("AD-ENDVERSION: An Update that ended names the version the Mate's loader installed, also when a newer one came out after the question, and says when there was nothing newer; breaks: the page names a version the Mate does not run, or a press that installed nothing reads as an update", async () => {
  const before = "0.16.1240";
  const { host, read } = setup({
    wire: {
      update: (_, request) =>
        Effect.succeed({ accepted: true as const, request, serverVersion: before }),
      check: () => Effect.succeed(available),
    },
  });
  const at = (installed: string, latest: string, requests: Requests) => ({
    serverVersion: installed,
    bootId: installed === before ? "old" : "new",
    update: {
      installed,
      latest,
      available: latest !== installed,
      checkedAt: "source",
      loader: {
        phase: "idle" as const,
        policy: "auto" as const,
        enabled: true,
        waiting: {},
        requests,
      },
    },
  });
  const end = async (id: string, resolved?: string) => {
    const installed = resolved ?? before;
    await host.update(env, at(before, "0.16.1241", []), "0.16.1241", { mate: "0.16.1241" });
    if (installed !== before) {
      host.observe(env, null);
      host.observe(env, { serverVersion: installed, bootId: "new" });
      expect(read().state.phase).toBe("updating");
    }
    host.observe(
      env,
      at(installed, installed, [
        {
          id,
          kind: "update",
          targets: ["mate"],
          done: true,
          outcome: { mate: { state: "committed", version: installed } },
          resolved: resolved === undefined ? {} : { mate: resolved },
          result: "committed",
        },
      ]),
    );
    const { state, completedRequestId } = read();
    expect(completedRequestId).toBe(id);
    return state;
  };
  expect(await end("request-1")).toEqual({ phase: "nothing-newer" });
  expect(await end("request-2", before)).toEqual({ phase: "nothing-newer" });
  expect(await end("request-3", "0.16.1242")).toEqual({ phase: "updated", to: "0.16.1242" });
  host.close();
});
