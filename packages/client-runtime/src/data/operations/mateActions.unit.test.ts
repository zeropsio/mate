import { expect, it } from "@effect/vitest";
import {
  CrewCommandError,
  EnvironmentAuthorizationError,
  EnvironmentId,
  WS_METHODS,
  ZeropsAgentLoginError,
  type CrewCommandInput,
  type ZeropsAgentLoginStartResult,
} from "@t3tools/contracts";
import * as Cause from "effect/Cause";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { TestClock } from "effect/testing";
import { AtomRegistry } from "effect/reactivity";
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { EnvironmentSupervisor } from "../../connection/supervisor.ts";
import { EnvironmentRpcUnavailableError } from "../../rpc/client.ts";
import { mateActions } from "../projections/mateActions.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { makeMateActions } from "./executors/mateActions.ts";
import { crewFilesChangedBy } from "./mateActions.ts";

const environmentId = EnvironmentId.make("mate");
type RigFailure =
  | { readonly _tag: "RpcClientError" }
  | CrewCommandError
  | EnvironmentAuthorizationError
  | EnvironmentRpcUnavailableError;
function rig<E>(
  answer: Effect.Effect<unknown, E>,
  run: (work: Effect.Effect<unknown, RigFailure, EnvironmentSupervisor>) => unknown = () => answer,
) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const actions = makeMateActions({
    store,
    makeId: () => "request-1",
    revalidate: () => {},
    registry: {
      run: (_: EnvironmentId, work: Effect.Effect<unknown, RigFailure, EnvironmentSupervisor>) =>
        run(work),
    } as unknown as EnvironmentRegistry["Service"],
  });
  return {
    store,
    actions,
    read: () => mateActions.derive(readsOfState(store.state()), environmentId),
    close: () => {
      actions.close();
      store.close();
      registry.dispose();
    },
  };
}

// witness: packages/client-runtime/src/data/operations/executors/mateActions.ts | "threadId", "terminalId", "id", "_tag" → "threadId", "terminalId", "id", "_tag", "code"
it.effect("OP49: A refused agent login is kept without its authorization code", () =>
  Effect.gen(function* () {
    const r = rig(
      Effect.fail(
        new ZeropsAgentLoginError({ reason: "invalid-login", detail: "Login was refused." }),
      ),
    );
    yield* Effect.exit(
      r.actions.execute("agentLoginSubmitCode", environmentId, {
        agentId: "claude-code",
        code: "private-code",
      }),
    );
    expect(r.read()).toMatchObject([{ pending: false, error: "Login was refused." }]);
    expect(r.store.state().operations.get("request-1")?.intent).toEqual({
      kind: "mate-action",
      environmentId,
      action: "agentLoginSubmitCode",
      target: { agentId: "claude-code" },
    });
    expect(r.read()[0]?.target).toEqual({ agentId: "claude-code" });
    r.close();
  }),
);

// witness: packages/client-runtime/src/data/operations/executors/mateActions.ts | close: () => { → close: () => { if (observing.size === 0) return;
it.effect("OP53: Closing the account fences an agent command answer already in flight", () =>
  Effect.gen(function* () {
    const answer = yield* Deferred.make<ZeropsAgentLoginStartResult>();
    const started = yield* Deferred.make<void>();
    const r = rig(Effect.andThen(Deferred.succeed(started, undefined), Deferred.await(answer)));
    const running = yield* Effect.forkChild(
      r.actions.execute("agentLoginStart", environmentId, {
        agentId: "codex",
      }),
    );
    yield* Deferred.await(started);
    expect(r.read()).toMatchObject([{ pending: true }]);
    r.actions.close();
    const prior = r.store.state();
    yield* Deferred.succeed(answer, {
      terminal: { threadId: "agent-login:codex", terminalId: "sign-in" },
    });
    yield* Fiber.await(running);
    expect(r.store.state()).toBe(prior);
    r.close();
  }),
);

// witness: packages/client-runtime/src/data/operations/mateActions.ts |   if (action !== "crewFilesPut" && action !== "crewCommand") return null; →   if (action !== "crewFilesPut") return null;
it("OP-CREWFILES: A crew's files are read again, by its own crew, after a write to them and after any press at that crew, and after no other action; breaks: the editing card keeps drawing a crewmate the Mate already removed, until a reload", () => {
  expect([
    crewFilesChangedBy("crewFilesPut", { crewId: "crew2", files: [] }),
    crewFilesChangedBy("crewCommand", { _tag: "removeCrewmate", crewId: "crew2", handle: "kip" }),
    crewFilesChangedBy("crewTaskPage", { crewId: "crew2", handle: "kip", before: null }),
    crewFilesChangedBy("terminalOpen", {}),
  ]).toEqual([{ crewId: "crew2" }, { crewId: "crew2" }, null, null]);
});

// witness: packages/client-runtime/src/data/operations/executors/mateActions.ts | wait === undefined ? asked : asked.pipe(Effect.timeout(wait)), → asked,
it.effect(
  "OP-SETTINGSWAIT: A settings write the Mate never answers ends after its wait as uncertain; breaks: the settings page waits for ever and no later write is sent",
  () =>
    Effect.gen(function* () {
      const r = rig(Effect.never);
      const write = yield* Effect.forkChild(
        Effect.exit(r.actions.execute("updateSettings", environmentId, { patch: {} })),
      );
      yield* TestClock.adjust("31 seconds");
      expect(write.pollUnsafe()).toMatchObject({ _tag: "Success", value: { _tag: "Failure" } });
      r.close();
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/mateActions.ts | return yield* Cause.hasInterruptsOnly(answer.cause) → return yield* !Cause.hasInterruptsOnly(answer.cause)
it.effect(
  "OP-ANSWERLOST: A crew's files whose answer is lost with the link, or never comes, end the press as a failure the person reads; breaks: Create stops waiting without a word, or waits for ever, and a second press makes a second crew",
  () =>
    Effect.gen(function* () {
      for (const answer of [Effect.interrupt, Effect.never]) {
        const r = rig(answer);
        const put = yield* Effect.forkChild(
          Effect.exit(
            r.actions.execute("crewFilesPut", environmentId, {
              files: [],
              presses: [{ _tag: "apply" }],
            }),
          ),
        );
        yield* TestClock.adjust("61 seconds");
        const ended = put.pollUnsafe();
        const cause =
          ended?._tag === "Success" && ended.value._tag === "Failure" ? ended.value.cause : null;
        expect(cause && Cause.hasInterruptsOnly(cause)).toBe(false);
        expect(r.read()).toMatchObject([{ pending: false, error: expect.any(String) }]);
        r.close();
      }
    }),
);

const LOST = Effect.fail({ _tag: "RpcClientError" } as const);
const SAID: CrewCommandInput = {
  _tag: "message",
  crewId: "main",
  handle: "backend",
  text: "Mind the menu",
  attachments: [],
};

/** A Mate that answers each crew command it hears in turn, and what it heard. */
const mateRig = (answers: ReadonlyArray<Effect.Effect<unknown, RigFailure>>, capable = true) =>
  Effect.gen(function* () {
    const heard: Array<string | undefined> = [];
    const can = { now: capable };
    const left = [...answers];
    const r = rig(LOST, (work) =>
      Effect.gen(function* () {
        const prepared = yield* SubscriptionRef.make(
          Option.some(can.now ? { crewPressIds: true } : {}),
        );
        const session = yield* SubscriptionRef.make(
          Option.some({
            client: {
              [WS_METHODS.zeropsCrewCommand]: (input: CrewCommandInput) => {
                heard.push(input.pressId);
                return left.shift() ?? LOST;
              },
            },
          }),
        );
        return yield* Effect.provideService(work, EnvironmentSupervisor, {
          target: { environmentId, label: "Mate" },
          prepared,
          session,
        } as unknown as EnvironmentSupervisor["Service"]);
      }),
    );
    const send = (input: CrewCommandInput) =>
      Effect.forkChild(Effect.exit(r.actions.execute("crewCommand", environmentId, input)));
    return { ...r, heard, can, send };
  });

// witness: packages/client-runtime/src/data/operations/executors/mateActions.ts | for (const wait of RESEND_AFTER_MS) { → for (const wait of [] as Array<number>) {
it.effect(
  "OP-CREWREPEAT: A capable Mate receives an unanswered command again under its first ID, and its answer ends the press as taken; breaks: a message the Mate took before the link went reads as in doubt, and the person sends it twice",
  () =>
    Effect.gen(function* () {
      const r = yield* mateRig([
        LOST,
        Effect.fail(
          new EnvironmentRpcUnavailableError({ environmentId, message: "Not connected." }),
        ),
        Effect.succeed({ _tag: "done" }),
      ]);
      const press = yield* r.send(SAID);
      yield* TestClock.adjust("500 millis");
      expect([r.heard, r.read()[0]?.pending]).toEqual([["request-1"], true]);
      yield* TestClock.adjust("4 seconds");
      expect(press.pollUnsafe()).toMatchObject({ value: { _tag: "Success" } });
      expect(r.heard).toEqual(["request-1", "request-1", "request-1"]);
      expect(r.read()).toMatchObject([{ pending: false, error: null }]);
      r.close();

      const named = yield* mateRig([LOST, Effect.succeed({ _tag: "done" })]);
      yield* named.send({ ...SAID, pressId: "bubble-0000000001" });
      yield* TestClock.adjust("2 seconds");
      expect(named.heard).toEqual(["bubble-0000000001", "bubble-0000000001"]);
      named.close();
    }),
);

// witness: packages/client-runtime/src/data/operations/executors/mateActions.ts | if (again && !named) return null; →
it.effect(
  "OP-CREWREPEATENDS: A press leaves again only within its minute, to a Mate that still takes it once, and never after a refusal; one that writes the crews' home and one to an older Mate leave once; breaks: a crewmate gets a message twice, or a laptop that slept presses hours later",
  () =>
    Effect.gen(function* () {
      const alone = function* (
        answers: ReadonlyArray<Effect.Effect<unknown, RigFailure>>,
        input: CrewCommandInput = SAID,
        capable = true,
        meanwhile: (can: { now: boolean }) => void = () => {},
      ) {
        const r = yield* mateRig(answers, capable);
        const press = yield* r.send(input);
        yield* TestClock.adjust("500 millis");
        meanwhile(r.can);
        yield* TestClock.adjust("5 minutes");
        expect(press.pollUnsafe()).toMatchObject({ value: { _tag: "Failure" } });
        r.close();
        return r.heard;
      };
      expect(yield* alone([])).toEqual(Array.from({ length: 5 }, () => "request-1"));
      const refusal = Effect.fail(new CrewCommandError({ reason: "wrong-state", detail: null }));
      expect(yield* alone([LOST, refusal])).toHaveLength(2);
      // The Mate turned the press away at its door: the person hears why now, not a minute later.
      const door = Effect.fail(
        new EnvironmentAuthorizationError({
          message: "Update ready; waiting for your work to finish.",
          requiredScope: "orchestration:operate",
        }),
      );
      expect(yield* alone([door])).toHaveLength(1);
      // After a lost answer the door says nothing of the first one, so the press still asks.
      expect(yield* alone([LOST, door])).toHaveLength(5);
      expect(yield* alone([], { _tag: "removeCrew", crewId: "main" })).toEqual([undefined]);
      expect(yield* alone([], SAID, false)).toEqual([undefined]);
      expect(
        yield* alone([], SAID, true, (can) => {
          can.now = false;
        }),
      ).toEqual(["request-1"]);
    }),
);
