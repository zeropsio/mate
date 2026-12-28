/** The account's demanded views of a Mate's computers: the Your computers tab's, and a call's in words. */
import { useAtomValue } from "@effect/atom-react";
import { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import {
  makePersonComputersWire,
  personComputers,
  personComputersInWords,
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
/** The tab's, with the open app's window, and a call's, which asks for no picture. */
interface Holds {
  readonly pictures: Hold;
  readonly words: Hold;
}
const ComputerDemandContext = createContext<Holds | null>(null);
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
  const { holds, close } = useMemo(() => {
    const demand = (wordsOnly: boolean) =>
      makeBrowserFrameDemand((environmentId) =>
        registry === undefined
          ? { stop: () => {} }
          : startPersonComputers({
              environmentId: wordsOnly ? personComputersInWords(environmentId) : environmentId,
              store,
              wire: makePersonComputersWire({ registry, environmentId, wordsOnly }),
            }),
      );
    const [pictures, words] = [demand(false), demand(true)];
    return {
      holds: { pictures: pictures.hold, words: words.hold },
      close: () => {
        pictures.close();
        words.close();
      },
    };
  }, [registry, store]);
  useEffect(() => onAccountLifetimeClose(close), [close]);
  return <ComputerDemandContext value={holds}>{children}</ComputerDemandContext>;
}

/**
 * The Your computers tab's view of a Mate's computers: `undefined` before it answers,
 * `"unavailable"` where this Mate cannot show one, else its state and, while live, the open app's
 * window.
 */
export function usePersonComputers(
  environmentId: EnvironmentId | null,
): ComputersView | "unavailable" | undefined {
  const holds = useContext(ComputerDemandContext);
  useEffect(() => {
    if (holds !== null && environmentId !== null) return holds.pictures(environmentId);
  }, [environmentId, holds]);
  return useProjection(personComputers, environmentId, UNKNOWN_VIEW);
}

/** The same view for a call: never a window, so that no call has the person's screen sent. */
export function usePersonComputersInWords(
  environmentId: EnvironmentId | null,
): ComputersView | "unavailable" | undefined {
  const holds = useContext(ComputerDemandContext);
  useEffect(() => {
    if (holds !== null && environmentId !== null) return holds.words(environmentId);
  }, [environmentId, holds]);
  return useProjection(
    personComputers,
    environmentId === null ? null : personComputersInWords(environmentId),
    UNKNOWN_VIEW,
  );
}
