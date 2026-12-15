/** Reuses ordered snapshot/replay and paging; only the account reducer retains source values. */
import type { EnvironmentId, ThreadId } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Option from "effect/Option";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import { AsyncResult, Atom } from "effect/reactivity";
import { EnvironmentRegistry } from "../../connection/registry.ts";
import { EnvironmentSupervisor } from "../../connection/supervisor.ts";
import { EMPTY_ENVIRONMENT_THREAD_STATE } from "../../state/threadState.ts";
import { engineRouteOf, mateEngineHostAtom, type EngineRoute } from "../engineHost.ts";
import {
  ENGINE_UPDATE_WORDS,
  engineRows,
  engineHeldTurns,
  engineThread,
  overlayEngineShell,
} from "../projections/mateEngine.ts";
import type { EnvironmentCacheStore } from "../../platform/persistence.ts";
import { followStreamInEnvironment } from "../../state/runtime.ts";
import type { ShellSnapshotLoader } from "../../state/shellSnapshotHttp.ts";
import { openShellReplay, type EnvironmentShellState } from "./mateShellReplay.ts";
import { registerOlderThreadTurns } from "../olderTurns.ts";
import { engineRowsScope } from "../families/mateEngine.ts";
import type { AccountStore } from "../store.ts";
import type { MateShellValue } from "../families/mateConversation.ts";
import {
  conversationId,
  conversationScope,
  mateShell,
  type ConversationKey,
} from "../projections/mateConversation.ts";
import { streamOf, type Row } from "../reducer.ts";
import type { StreamState } from "../streamMachine.ts";
/**
 * Whether the list naming a Mate's conversations has answered whole, by where its door says they
 * are read: before it says, no list has; a Mate this build cannot talk to lists them in its shell,
 * once the shell is live; an engine Mate in its conversation rows, once their first baseline
 * answered (and through a later outage of them, holding what they said) and its shell, which they
 * are laid over, has arrived — whether that shell is live is no part of it, as a shell met again
 * stays cached while the rows answer.
 */
export function conversationsListed(
  route: EngineRoute,
  rows: Pick<StreamState, "phase" | "lostAt"> | null,
  shell: Pick<EnvironmentShellState, "status" | "snapshot"> | null,
): boolean {
  if (route.kind === "unknown" || shell === null) return false;
  if (route.kind !== "engine") return shell.status === "live";
  return (
    Option.isSome(shell.snapshot) &&
    rows !== null &&
    (rows.phase === "live" || rows.lostAt !== undefined)
  );
}

export const mateConversationStoreAtom = Atom.make<AccountStore | null>(null).pipe(Atom.keepAlive);
export const publishConversation = (
  store: AccountStore,
  key: ConversationKey,
  value: MateShellValue,
) => {
  const family = "mateShell";
  const scope = conversationScope(key);
  const id = conversationId(key);
  const status = value.state.status;
  const ready = status === "live";
  if (
    (ready || status === "synchronizing") &&
    streamOf(store.state(), scope).phase !== "live" &&
    streamOf(store.state(), scope).phase !== "baselining"
  ) {
    for (const event of [{ kind: "attempt" }, { kind: "handshake" }] as const)
      store.dispatch({
        kind: "stream",
        key: scope,
        now: Effect.runSync(Clock.currentTimeMillis),
        event,
      });
  }
  const generation = streamOf(store.state(), scope).generation;
  const prior = store.state().facts.get(`${family}:${id}`)?.revision;
  const sequence = prior?.kind === "mate-link" ? prior.sequence + 1 : 1;
  const hasValue = Option.isSome(value.state.snapshot);
  if (hasValue) {
    const row = { family, id, value, revision: { kind: "mate-link", sequence } } as Row;
    if (ready) {
      store.dispatch({ kind: "access", family, id, access: "allowed" });
      store.dispatch({ kind: "baseline-begin", scope, generation });
      store.dispatch({
        kind: "baseline-commit",
        scope,
        generation,
        via: "mate-direct",
        members: [id],
        rows: [row],
      });
    } else {
      store.dispatch({
        kind: "rows",
        scope,
        generation,
        via: "mate-direct",
        method: "read",
        rows: [row],
      });
    }
  }
  store.dispatch({
    kind: "stream",
    key: scope,
    now: Effect.runSync(Clock.currentTimeMillis),
    event:
      status === "live"
        ? { kind: "baseline-committed" }
        : status === "synchronizing"
          ? { kind: "handshake" }
          : {
              kind: "fault",
              jitter: 0,
              fault: { outcome: "transient", message: "Conversation replay is unavailable." },
            },
  });
};

export function createAccountConversationAtoms<R, E>(
  runtime: Atom.AtomRuntime<
    EnvironmentRegistry | EnvironmentCacheStore | ShellSnapshotLoader | R,
    E
  >,
) {
  const holders = Atom.family((encoded: string) =>
    Atom.make((get) => {
      const store = get(mateConversationStoreAtom);
      if (store === null) return null;
      const key = JSON.parse(encoded) as ConversationKey;
      const scope = conversationScope(key);
      let active = true;

      for (const event of [
        { kind: "demand", demanded: true },
        { kind: "attempt" },
        { kind: "handshake" },
      ] as const)
        store.dispatch({
          kind: "stream",
          key: scope,
          now: Effect.runSync(Clock.currentTimeMillis),
          event,
        });
      const effect = Effect.gen(function* () {
        const connection = yield* EnvironmentRegistry;
        let protectedRead = true;
        yield* connection.stateChanges(key.environmentId as EnvironmentId).pipe(
          Stream.runForEach((state) =>
            Effect.sync(() => {
              if (!active) return;
              if (state.phase === "connected") {
                protectedRead = true;
                if (
                  ["refused", "paused", "recovering"].includes(streamOf(store.state(), scope).phase)
                )
                  store.dispatch({
                    kind: "stream",
                    key: scope,
                    now: Effect.runSync(Clock.currentTimeMillis),
                    event: { kind: "input-changed" },
                  });
                return;
              }
              if (
                state.phase === "blocked" &&
                state.lastFailure?._tag === "ConnectionBlockedError" &&
                ["authentication", "permission", "read-only", "not-found"].includes(
                  state.lastFailure.reason,
                )
              ) {
                protectedRead = false;
                const access =
                  state.lastFailure.reason === "authentication"
                    ? ("unverified" as const)
                    : ("denied" as const);
                store.dispatch({
                  kind: "access",
                  family: "mateShell",
                  id: conversationId(key),
                  access,
                });
                store.dispatch({
                  kind: "stream",
                  key: scope,
                  now: Effect.runSync(Clock.currentTimeMillis),
                  event: {
                    kind: "fault",
                    jitter: 0,
                    fault: {
                      outcome:
                        access === "unverified" ? "access-unverified" : "authoritative-denial",
                      message: state.lastFailure.message,
                    },
                  },
                });
              }
            }),
          ),
          Effect.forkScoped,
        );
        yield* followStreamInEnvironment(
          key.environmentId as EnvironmentId,
          Stream.unwrap(openShellReplay(store).pipe(Effect.map(SubscriptionRef.changes))),
        ).pipe(
          Stream.runForEach((state) =>
            Effect.sync(() => {
              if (active && protectedRead) publishConversation(store, key, { state });
            }),
          ),
        );
      });
      get.mount(runtime.atom(effect));
      get.addFinalizer(() => {
        active = false;
        store.dispatch({
          kind: "release",
          scopes: [scope],
          now: Effect.runSync(Clock.currentTimeMillis),
        });
      });
      return store;
    }),
  );
  /**
   * Where each Mate's conversation is read, from the engine protocol its ticket or its door names: kept
   * across reconnects, so a socket that drops never unmounts the conversation; a Mate that comes
   * back on the other path moves it there.
   */
  const routes = Atom.family((environmentId: string) =>
    runtime
      .atom(
        Stream.unwrap(
          Effect.map(EnvironmentRegistry, (registry) =>
            registry.followStream(
              environmentId as EnvironmentId,
              Stream.unwrap(
                Effect.map(EnvironmentSupervisor, (supervisor) =>
                  SubscriptionRef.changes(supervisor.engine),
                ),
              ),
            ),
          ),
        ).pipe(
          Stream.filter(Option.isSome),
          Stream.map((prepared) => engineRouteOf(prepared.value)),
          Stream.changesWith(
            (left, right) =>
              left.kind === right.kind &&
              (left.kind !== "engine" ||
                right.kind !== "engine" ||
                left.protocol === right.protocol),
          ),
        ),
      )
      .pipe(Atom.keepAlive, Atom.withLabel(`mate-conversation-route:${environmentId}`)),
  );
  const routeOf = (get: Atom.AtomContext, environmentId: string): EngineRoute =>
    Option.getOrElse(AsyncResult.value(get(routes(environmentId))), () => ({
      kind: "unknown" as const,
    }));
  /** An engine conversation held while its thread is read; stable across its changes. */
  const engineHolds = Atom.family((encoded: string) =>
    Atom.make((get) => {
      const host = get(mateEngineHostAtom);
      const key = JSON.parse(encoded) as Required<ConversationKey>;
      if (host !== null) {
        const conversation = {
          environmentId: key.environmentId as string,
          conversationId: key.threadId as string,
        };
        get.onObserved(() => host.conversations.hold(conversation));
        // "Load earlier" asks the same registry a V1 thread's machine answers.
        get.addFinalizer(
          registerOlderThreadTurns(
            key.environmentId as EnvironmentId,
            key.threadId as ThreadId,
            () => {
              host.conversations.readEarlier(conversation);
            },
          ),
        );
      }
      return host;
    }),
  );
  const engineRowHolds = Atom.family((environmentId: string) =>
    Atom.make((get) => {
      const host = get(mateEngineHostAtom);
      if (host !== null) get.onObserved(() => host.conversations.holdRows(environmentId));
      return host;
    }),
  );
  const shell = Atom.family((environmentId: EnvironmentId) =>
    Atom.make((get) => {
      const store = get(holders(JSON.stringify({ environmentId })));
      if (store === null)
        return AsyncResult.initial<import("./mateShellReplay.ts").EnvironmentShellState, E>(true);
      const v1 = get(store.data.project(mateShell, { environmentId }));
      if (routeOf(get, environmentId).kind !== "engine") return AsyncResult.success(v1);
      const host = get(engineRowHolds(environmentId));
      return AsyncResult.success(
        host === null
          ? v1
          : overlayEngineShell(
              v1,
              get(host.store.data.project(engineRows, environmentId)),
              get(host.store.data.project(engineHeldTurns, environmentId)),
            ),
      );
    }),
  );
  const thread = Atom.family((encoded: string) =>
    Atom.make((get) => {
      const key = JSON.parse(encoded) as ConversationKey;
      const route = routeOf(get, key.environmentId);
      type State = import("../../state/threadState.ts").EnvironmentThreadState;
      switch (route.kind) {
        case "update":
          return AsyncResult.success<State>({
            ...EMPTY_ENVIRONMENT_THREAD_STATE,
            error: Option.some(ENGINE_UPDATE_WORDS),
          });
        // Before its ticket or its door names the protocol, nothing is asked.
        case "unknown":
          return AsyncResult.initial<State, E>(true);
        case "engine": {
          const host = get(engineHolds(encoded));
          return host === null || key.threadId === undefined
            ? AsyncResult.initial<State, E>(true)
            : AsyncResult.success<State>(
                get(
                  host.store.data.project(engineThread, {
                    environmentId: key.environmentId,
                    conversationId: key.threadId,
                  }),
                ),
              );
        }
      }
    }),
  );
  /**
   * Whether this tab holds a conversation's words now — the one drawn, or one left within its
   * grace (`ENGINE_FORGET_AFTER_MS`) — read without holding it: what a door may open at once,
   * never a read it starts. What its thread reads at once, so the two never disagree.
   */
  const threadHeld = Atom.family((encoded: string) =>
    Atom.make((get): boolean => {
      const key = JSON.parse(encoded) as Required<ConversationKey>;
      if (routeOf(get, key.environmentId).kind === "update") return false;
      const host = get(mateEngineHostAtom);
      if (host === null) return false;
      const state = get(
        host.store.data.project(engineThread, {
          environmentId: key.environmentId,
          conversationId: key.threadId,
        }),
      );
      return Option.match(state.data, {
        onNone: () => false,
        onSome: (held) => held.messages.length > 0,
      });
    }).pipe(Atom.withLabel(`mate-conversation-held:${encoded}`)),
  );
  /**
   * Whether the list naming an environment's conversations has answered whole
   * (`conversationsListed`): what lets a reader take a conversation's absence off it.
   */
  const threadsListed = Atom.family((environmentId: EnvironmentId) =>
    Atom.make((get): boolean => {
      const route = routeOf(get, environmentId);
      const listedShell = Option.getOrNull(AsyncResult.value(get(shell(environmentId))));
      if (route.kind !== "engine") return conversationsListed(route, null, listedShell);
      const host = get(engineRowHolds(environmentId));
      return conversationsListed(
        route,
        host === null ? null : get(host.store.data.stream(engineRowsScope(environmentId))),
        listedShell,
      );
    }).pipe(Atom.withLabel(`mate-conversation-listed:${environmentId}`)),
  );
  return {
    threadsListedAtom: threadsListed,
    shellStateAtom: shell,
    threadStateAtom: (environmentId: EnvironmentId, threadId: ThreadId) =>
      thread(JSON.stringify({ environmentId, threadId })),
    threadHeldAtom: (environmentId: EnvironmentId, threadId: ThreadId) =>
      threadHeld(JSON.stringify({ environmentId, threadId })),
  };
}
