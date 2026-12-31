/**
 * The provider-instance capability `apps/server/src/zerops/**` needs — a
 * proper Context.Service, so a caller that `yield*`s it gets an
 * already-resolved capability (`R = never` on every method) rather than
 * leaking a `ProviderRegistry` requirement into every closure that reaches
 * for it. Owned product reaches provider internals only through `spi/**`,
 * never `provider/**` directly (methodology §3.2).
 *
 * @module spi/providerInstances
 */
import {
  defaultInstanceIdForAgent,
  type ProviderDriverKind,
  ProviderInstanceId,
  type ServerProvider,
  type ServerProviderAuthStatus,
  type ZeropsAgentId,
} from "@t3tools/contracts";
import type { ReadState } from "@t3tools/shared/readState";
import * as Context from "effect/Context";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Stream from "effect/Stream";

import { BUNDLED_MODEL_MANIFEST } from "../provider/ModelManifest.ts";
import { ProviderInstanceRegistry } from "../provider/Services/ProviderInstanceRegistry.ts";
import { ProviderInstanceRegistryMutator } from "../provider/Services/ProviderInstanceRegistryMutator.ts";
import { ProviderRegistry } from "../provider/Services/ProviderRegistry.ts";
import type { ThreadProfileSupport } from "./threadToolPolicy.ts";

/**
 * Whether the picker's snapshot of `instanceId` definitely contradicts the
 * agent's verified sign-in. Only a definite answer on both sides counts: a
 * snapshot still `unknown` is either pending its own probe (the server's
 * startup check) or one the driver could not read, and a re-probe would only
 * duplicate that work.
 */
const providerAuthDisagrees = (
  providers: ReadonlyArray<Pick<ServerProvider, "instanceId" | "auth">>,
  instanceId: ProviderInstanceId,
  verified: ServerProviderAuthStatus,
): boolean => {
  if (verified === "unknown") return false;
  const status = providers.find((provider) => provider.instanceId === instanceId)?.auth.status;
  return status !== undefined && status !== "unknown" && status !== verified;
};

/** The models a driver offers now, strongest first, as the bundled model manifest lists them. */
export const currentModelsOf = (driver: "claudeAgent" | "codex"): ReadonlyArray<string> =>
  BUNDLED_MODEL_MANIFEST.currentModels[driver] ?? [];

/** A configured instance's coding agent, as owned code needs it. */
export interface ProviderInstanceAgent {
  readonly driver: ProviderDriverKind;
  /** The name every surface shows for it: its snapshot's, else its own, else its driver's kind. */
  readonly displayName: string;
  /**
   * What its adapter declares it does with a thread's profile; `undefined`:
   * it never reads one, so a profiled thread would run on it ungated.
   */
  readonly threadProfile: ThreadProfileSupport | undefined;
}

export interface ProviderProbeSnapshot {
  readonly provider: ServerProvider;
  readonly probe: ReadState;
}

export class ProviderInstances extends Context.Service<
  ProviderInstances,
  {
    /**
     * Re-probes the agent's provider instance when its snapshot — what the
     * model picker offers — contradicts the sign-in the agent's own CLI just
     * verified. The verified status stays the truth for `zerops/**`; this
     * only stops the picker from waiting for its next background refresh,
     * which runs every few minutes and only while a client is in the
     * foreground.
     */
    readonly reconcileAgentAuth: (
      agentId: ZeropsAgentId,
      verified: ServerProviderAuthStatus,
    ) => Effect.Effect<void>;
    /** Has the registry read an agent's default instance again: its account, its usage. */
    readonly refreshAgent: (agentId: ZeropsAgentId) => Effect.Effect<void>;
    /**
     * {@link reconcileAgentAuth} for one instance by its id — a login beyond
     * the defaults, whose own CLI check is the one that changed.
     */
    readonly reconcileInstanceAuth: (
      instanceId: string,
      verified: ServerProviderAuthStatus,
    ) => Effect.Effect<void>;
    /**
     * The driver kind of a configured instance (`ServerProvider.driver`), or
     * `undefined` for an id no configured instance carries.
     */
    readonly driverKindOf: (instanceId: string) => Effect.Effect<ProviderDriverKind | undefined>;
    /**
     * The agent a live instance runs, read off its adapter; `undefined` for
     * an id no live instance carries (unknown, or its driver failed).
     */
    readonly agentOf: (instanceId: string) => Effect.Effect<ProviderInstanceAgent | undefined>;
    /** The configured instances as the registry holds them now (`ServerProvider` each). */
    readonly providers: Effect.Effect<ReadonlyArray<ServerProvider>>;
    /** The current instances at subscription, followed by their snapshot changes. */
    readonly snapshots: Stream.Stream<ReadonlyArray<ServerProvider>>;
    /** Each instance's live snapshot and probe outcome, read from that same instance. */
    readonly probes: Effect.Effect<ReadonlyArray<ProviderProbeSnapshot>>;
    /** Notices of membership and probe changes, including failures with no new snapshot. */
    readonly probeChanges: Stream.Stream<void>;
    /** The private credential fingerprint from this snapshot’s probe, when the driver identified it. */
    readonly usageCredentialOf: (snapshot: ServerProvider) => Effect.Effect<string | null>;
    readonly changes: Stream.Stream<ReadonlyArray<ServerProvider>>;
    /**
     * What a run on the live instance `instanceId` is started with, from the instance that starts it
     * (`ProviderInstance.processEnvironment`); `undefined`: none lives, or none of it signs an agent in.
     */
    readonly processEnvironmentOf: (
      instanceId: string,
    ) => Effect.Effect<Readonly<Record<string, string | undefined>> | undefined>;
    /** Builds the live instances `which` picks again, on the server's environment as it is now. */
    readonly rebuild: (which: (instanceId: string) => boolean) => Effect.Effect<void>;
    /** An instance was added, removed or built again. */
    readonly instanceChanges: Stream.Stream<void>;
  }
>()("t3/spi/providerInstances") {}

export const layer = Layer.effect(
  ProviderInstances,
  Effect.gen(function* () {
    const registry = yield* ProviderRegistry;
    const instanceRegistry = yield* ProviderInstanceRegistry;
    const instanceMutator = yield* ProviderInstanceRegistryMutator;
    const probes = Effect.gen(function* () {
      const instances = yield* instanceRegistry.listInstances;
      const unavailable = yield* instanceRegistry.listUnavailable;
      const live = yield* Effect.forEach(instances, ({ snapshot }) =>
        Effect.gen(function* () {
          // Read the probe first. An answered probe has already written its live snapshot.
          const probe = yield* snapshot.probe;
          return { probe, provider: yield* snapshot.getSnapshot };
        }),
      );
      return [
        ...live,
        ...unavailable.map((provider) => ({ provider, probe: "answered" as const })),
      ];
    });
    const probeChanges = Stream.unwrap(
      instanceRegistry.subscribeChanges.pipe(
        Effect.map((changes) =>
          Stream.concat(Stream.succeed(undefined), Stream.fromSubscription(changes)).pipe(
            Stream.switchMap(() =>
              Stream.unwrap(
                instanceRegistry.listInstances.pipe(
                  Effect.map((instances) =>
                    Stream.mergeAll(
                      [
                        Stream.succeed(undefined),
                        ...instances.map(({ snapshot }) =>
                          snapshot.probeChanges.pipe(Stream.map(() => undefined)),
                        ),
                      ],
                      { concurrency: "unbounded" },
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
    const reconcileInstanceAuth = (
      instanceId: ProviderInstanceId,
      verified: ServerProviderAuthStatus,
    ) =>
      Effect.gen(function* () {
        if (!providerAuthDisagrees(yield* registry.getProviders, instanceId, verified)) {
          return;
        }
        yield* registry.refreshInstance(instanceId);
      });
    return {
      reconcileAgentAuth: (agentId, verified) =>
        reconcileInstanceAuth(defaultInstanceIdForAgent(agentId), verified),
      refreshAgent: (agentId) =>
        Effect.asVoid(registry.refreshInstance(defaultInstanceIdForAgent(agentId))),
      reconcileInstanceAuth: (instanceId, verified) =>
        reconcileInstanceAuth(ProviderInstanceId.make(instanceId), verified),
      driverKindOf: (instanceId) =>
        registry.getProviders.pipe(
          Effect.map(
            (providers) => providers.find((provider) => provider.instanceId === instanceId)?.driver,
          ),
        ),
      agentOf: (instanceId) =>
        Effect.gen(function* () {
          const instance = yield* instanceRegistry.getInstance(ProviderInstanceId.make(instanceId));
          if (instance === undefined) return undefined;
          const snapshot = (yield* registry.getProviders).find(
            (provider) => provider.instanceId === instanceId,
          );
          return {
            driver: instance.driverKind,
            displayName: snapshot?.displayName ?? instance.displayName ?? instance.driverKind,
            threadProfile: instance.adapter.capabilities.threadProfile,
          };
        }),
      usageCredentialOf: (snapshot) =>
        instanceRegistry
          .getInstance(snapshot.instanceId)
          .pipe(Effect.map((instance) => instance?.usageCredentialOf?.(snapshot) ?? null)),
      snapshots: registry.snapshots,
      providers: registry.getProviders,
      probes,
      probeChanges,
      changes: registry.streamChanges,
      processEnvironmentOf: (instanceId) =>
        instanceRegistry
          .getInstance(ProviderInstanceId.make(instanceId))
          .pipe(Effect.map((instance) => instance?.processEnvironment)),
      rebuild: instanceMutator.rebuild,
      instanceChanges: Stream.unwrap(
        Effect.map(instanceRegistry.subscribeChanges, (changes) =>
          Stream.fromSubscription(changes),
        ),
      ),
    } satisfies ProviderInstances["Service"];
  }),
);
