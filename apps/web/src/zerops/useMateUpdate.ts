/** Surfaces read update receipts and availability from their account's store. */
import { useAtomValue } from "@effect/atom-react";
import { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import {
  mateEngineHostAtom,
  makeMateUpdates,
  makeMateUpdateWire,
  mateUpdate,
  type AccountStore,
  type MateUpdateHost,
  type MateUpdateTargets,
  type MateUpdateState,
} from "@t3tools/client-runtime/data";
import type {
  EnvironmentId,
  ExecutionEnvironmentDescriptor,
  ExecutionEnvironmentUpdate,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { useContext, useEffect, useMemo } from "react";
import { connectionAtomRuntime } from "../connection/runtime";
import { randomUUID } from "../lib/utils";
import { captureAccountLifetime, onAccountLifetimeClose } from "./accountLifetime";
import { AccountStoreContext } from "./ZeropsAccountData";
import { currentAccountEnvironments } from "./accountEnvironments";

export type MateServer = Pick<
  ExecutionEnvironmentDescriptor,
  "serverVersion" | "bootId" | "update"
>;
export interface MateUpdate {
  readonly state: MateUpdateState;
  readonly completedRequestId?: string;
  readonly checked: ExecutionEnvironmentUpdate | null | undefined;
  readonly notice?: string | undefined;
  /** `targets`: under the release loader, the components the person confirmed. */
  readonly update: (to: string, targets?: MateUpdateTargets) => void;
  readonly check: () => Promise<ExecutionEnvironmentUpdate | null | undefined>;
  /** Stops the run of the conversation the Mate's update waits on (`updateHeld`). */
  readonly stop: (conversationId: string) => void;
}
const registryAtom = connectionAtomRuntime.atom(
  Effect.map(EnvironmentRegistry, (registry) => registry),
);
const hosts = new WeakMap<AccountStore, MateUpdateHost>();
const UNKNOWN = Atom.make({
  state: { phase: "idle" as const },
  checked: undefined,
  notice: undefined,
});
export function useMateUpdate(
  environmentId: EnvironmentId | null,
  server: MateServer | null,
): MateUpdate {
  const store = useContext(AccountStoreContext);
  const registry = Option.getOrUndefined(AsyncResult.value(useAtomValue(registryAtom)));
  const engine = useAtomValue(mateEngineHostAtom);
  const host = useMemo(() => {
    if (store === null || registry === undefined) return null;
    let held = hosts.get(store);
    if (held === undefined) {
      held = makeMateUpdates({
        store,
        wire: makeMateUpdateWire(registry),
        isCurrent: captureAccountLifetime(),
        makeId: randomUUID,
        demand: (id) => currentAccountEnvironments()?.hold(id) ?? (() => {}),
      });
      hosts.set(store, held);
      const close = held.close;
      onAccountLifetimeClose(() => {
        close();
        hosts.delete(store);
      });
    }
    return held;
  }, [store, registry]);
  const read = useAtomValue(
    store === null || environmentId === null
      ? UNKNOWN
      : store.data.project(mateUpdate, environmentId),
  );
  const version = server?.serverVersion;
  const boot = server?.bootId;
  // The live line too: a loader press settles on its own request's receipt.
  const line = server?.update;
  useEffect(() => {
    if (environmentId === null) return;
    host?.observe(
      environmentId,
      version === undefined ? null : { serverVersion: version, bootId: boot, update: line },
    );
  }, [host, environmentId, version, boot, line]);
  return {
    ...read,
    update: (to, targets) => {
      if (host !== null && server !== null && environmentId !== null)
        void host.update(environmentId, server, to, targets);
    },
    check: () =>
      (environmentId === null ? undefined : host?.check(environmentId)) ??
      Promise.resolve(undefined),
    stop: (conversationId) => {
      if (engine !== null && environmentId !== null)
        // The operation is an Effect: run it, or the press sends nothing.
        void Effect.runPromise(engine.operations.stop({ environmentId, conversationId })).catch(
          () => undefined,
        );
    },
  };
}
