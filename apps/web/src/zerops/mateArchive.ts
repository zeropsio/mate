import { RegistryContext, useAtomValue } from "@effect/atom-react";
import { EnvironmentRegistry } from "@t3tools/client-runtime/connection";
import {
  makeArchiveReads,
  makeArchiveWire,
  mateArchive,
  type AccountStore,
  type ArchiveReading,
} from "@t3tools/client-runtime/data";
import type { EnvironmentId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";
import { useContext, useEffect } from "react";

import { connectionAtomRuntime } from "../connection/runtime";
import { environmentPresentations } from "../state/presentation";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { useAccountStoreForAdapters } from "./accountData";
import { onAccountLifetimeClose } from "./accountLifetime";

interface ArchiveHost {
  readonly store: AccountStore;
  readonly reads: ReturnType<typeof makeArchiveReads>;
  readonly close: () => void;
}
const hostAtom = Atom.keepAlive(Atom.make<ArchiveHost | null>(null));
const registryAtom = connectionAtomRuntime.atom(
  Effect.map(EnvironmentRegistry, (registry) => registry),
);
const UNREAD: ArchiveReading = {
  snapshots: [],
  failures: [],
  coverage: [],
  error: null,
  isLoading: false,
};
const unreadAtom = Atom.make(UNREAD);

export function refreshArchivedThreadsForEnvironment(environmentId: EnvironmentId): void {
  appAtomRegistry.get(hostAtom)?.reads.again(environmentId);
}

/** Hold the open menu's archive read while its Mate is connected. */
export function useMateArchive(environmentId: EnvironmentId) {
  const atoms = useContext(RegistryContext);
  const store = useAccountStoreForAdapters();
  const connection = Option.getOrUndefined(AsyncResult.value(useAtomValue(registryAtom)));
  const host = useAtomValue(hostAtom);
  const presentation = useAtomValue(environmentPresentations.presentationAtom(environmentId));
  const connected = presentation?.connection.phase === "connected";
  const reading = useAtomValue(
    store === null
      ? unreadAtom
      : store.data.project(mateArchive, {
          environmentIds: [environmentId],
          connectedIds: connected ? [environmentId] : [],
        }),
  );

  // This host outlives the menu, so archive actions can invalidate a retained read while
  // the view is closed. Its transport owns no facts and ends with the account's store/registry.
  useEffect(() => {
    if (store === null || connection === undefined) return;
    const previous = atoms.get(hostAtom);
    if (previous?.store === store) return;
    previous?.close();
    const reads = makeArchiveReads(store, makeArchiveWire(connection));
    let unlisten = () => {};
    const made: ArchiveHost = {
      store,
      reads,
      close: () => {
        reads.close();
        unlisten();
        if (atoms.get(hostAtom) === made) atoms.set(hostAtom, null);
      },
    };
    unlisten = onAccountLifetimeClose(made.close);
    atoms.set(hostAtom, made);
  }, [atoms, connection, store]);
  useEffect(() => {
    if (!connected || host === null || host.store !== store) return;
    // Opening the menu asks for the latest list, including changes made on another device.
    host.reads.again(environmentId);
    return host.reads.demand(environmentId);
  }, [connected, environmentId, host, store]);
  const retry =
    connected && host !== null && host.store === store
      ? () => host.reads.again(environmentId)
      : undefined;
  return { reading, connected, retry };
}
