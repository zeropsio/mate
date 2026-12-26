import { mateFeedAsyncAtom } from "@t3tools/client-runtime/data";
import { useAtomValue } from "@effect/atom-react";
import { createPreparedConnectionAtoms } from "@t3tools/client-runtime/state/session";
import type { EnvironmentId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";

import { connectionAtomRuntime } from "../connection/runtime";
import { appAtomRegistry } from "../rpc/atomRegistry";

const prepared = createPreparedConnectionAtoms(connectionAtomRuntime);
const sessionAtoms = Atom.family((environmentId: EnvironmentId) =>
  mateFeedAsyncAtom({ family: "mateClientSession", environmentId, input: {} }),
);
const environmentSession = { ...prepared, sessionStateAtom: sessionAtoms };

const EMPTY_PREPARED_CONNECTION_ATOM = Atom.make(Option.none()).pipe(
  Atom.withLabel("web-prepared-connection:empty"),
);
const mateEntryValueAtom = Atom.family((environmentId: EnvironmentId) =>
  Atom.make((get) => {
    const connected = Option.getOrUndefined(
      AsyncResult.value(get(environmentSession.mateEntryAtom(environmentId))),
    );
    const prepared = Option.getOrUndefined(
      get(environmentSession.preparedConnectionValueAtom(environmentId)),
    );
    return connected ?? prepared?.grant?.entry;
  }),
);
const EMPTY_MATE_ENTRY_ATOM = Atom.make(undefined);

export function useEnvironmentMateEntry(environmentId: EnvironmentId | null) {
  return useAtomValue(
    environmentId === null ? EMPTY_MATE_ENTRY_ATOM : mateEntryValueAtom(environmentId),
  );
}

export function usePreparedConnection(environmentId: EnvironmentId | null) {
  return useAtomValue(
    environmentId === null
      ? EMPTY_PREPARED_CONNECTION_ATOM
      : environmentSession.preparedConnectionValueAtom(environmentId),
  );
}

/** Keeps a Mate's address read for a reader outside React, until the returned release. */
export function holdPreparedConnection(environmentId: EnvironmentId): () => void {
  return appAtomRegistry.mount(environmentSession.preparedConnectionValueAtom(environmentId));
}

export function readPreparedConnection(environmentId: EnvironmentId) {
  return Option.getOrNull(
    appAtomRegistry.get(environmentSession.preparedConnectionValueAtom(environmentId)),
  );
}

/**
 * This client's authenticated session on one environment, as reported by that
 * environment's `/api/auth/session` endpoint. `data` stays populated across
 * SWR revalidations; `isPending` is only meaningful before the first resolve.
 */
export function useEnvironmentSessionState(environmentId: EnvironmentId) {
  const result = useAtomValue(environmentSession.sessionStateAtom(environmentId));
  return {
    data: Option.getOrNull(AsyncResult.value(result)),
    hasError: result._tag === "Failure",
    isPending: result.waiting,
  };
}
