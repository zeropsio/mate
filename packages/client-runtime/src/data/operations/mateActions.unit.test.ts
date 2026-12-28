import { expect, it } from "@effect/vitest";
import {
  EnvironmentId,
  ZeropsAgentLoginError,
  type ZeropsAgentLoginStartResult,
} from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import { TestClock } from "effect/testing";
import { AtomRegistry } from "effect/reactivity";
import type { EnvironmentRegistry } from "../../connection/registry.ts";
import { mateActions } from "../projections/mateActions.ts";
import { makeAccountStore, readsOfState } from "../store.ts";
import { makeMateActions } from "./executors/mateActions.ts";
import { crewFilesChangedBy } from "./mateActions.ts";

const environmentId = EnvironmentId.make("mate");
function rig<E>(answer: Effect.Effect<unknown, E>) {
  const registry = AtomRegistry.make();
  const store = makeAccountStore(registry);
  const actions = makeMateActions({
    store,
    makeId: () => "request-1",
    revalidate: () => {},
    registry: { run: () => answer } as unknown as EnvironmentRegistry["Service"],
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
