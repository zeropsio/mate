/** The account's demanded views of a Mate's computers; the Your computers tab reads their projection. */
import { useAtomValue } from "@effect/atom-react";
import { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import {
  makePersonComputersWire,
  personComputers,
  startPersonComputers,
  type AccountStore,
} from "@t3tools/client-runtime/data";
import type { ComputersView } from "@t3tools/client-runtime/zerops/computers";
import type { EnvironmentId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { connectionAtomRuntime } from "../connection/runtime";
import { onAccountLifetimeClose } from "./accountLifetime";
import { useProjection } from "./accountData";
import { makeBrowserFrameDemand } from "./browserStreamLinks";

const registryAtom = connectionAtomRuntime.atom(
  Effect.map(EnvironmentRegistry, (registry) => registry),
);
type Hold = (environmentId: EnvironmentId) => () => void;
const ComputerDemandContext = createContext<Hold | null>(null);
const UNKNOWN_VIEW = Atom.make(undefined);

/** One demand per Mate however many views show it; ending the account ends them all. */
export function PersonComputers({
  store,
  children,
}: {
  readonly store: AccountStore;
  readonly children: ReactNode;
}) {
  const registry = Option.getOrUndefined(AsyncResult.value(useAtomValue(registryAtom)));
  const host = useMemo(
    () =>
      makeBrowserFrameDemand((environmentId) =>
        registry === undefined
          ? { stop: () => {} }
          : startPersonComputers({
              environmentId,
              store,
              wire: makePersonComputersWire({ registry, environmentId }),
            }),
      ),
    [registry, store],
  );
  useEffect(() => onAccountLifetimeClose(host.close), [host]);
  return <ComputerDemandContext value={host.hold}>{children}</ComputerDemandContext>;
}

/**
 * The Your computers tab's view of a Mate's computers: `undefined` before it answers,
 * `"unavailable"` where this Mate cannot show one, else its state and, while live, the open app's
 * window.
 */
export function usePersonComputers(
  environmentId: EnvironmentId | null,
): ComputersView | "unavailable" | undefined {
  const hold = useContext(ComputerDemandContext);
  useEffect(() => {
    if (hold !== null && environmentId !== null) return hold(environmentId);
  }, [environmentId, hold]);
  return useProjection(personComputers, environmentId, UNKNOWN_VIEW);
}
