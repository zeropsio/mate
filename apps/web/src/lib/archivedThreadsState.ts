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
import { useContext, useEffect, useMemo, useRef, useState } from "react";

import { connectionAtomRuntime } from "../connection/runtime";
import { environmentPresentations } from "../state/presentation";
import { connectedEnvironmentIds } from "../state/queries";
import { appAtomRegistry } from "../rpc/atomRegistry";
import { useAccountEnvironments } from "../zerops/accountEnvironments";
import { useAccountStoreForAdapters } from "../zerops/ZeropsAccountData";
import { onAccountLifetimeClose } from "../zerops/accountLifetime";
import { makeArchiveVisit, type ArchiveVisit, type ArchiveVisitState } from "./archiveVisit";

interface ArchiveHost {
  readonly store: AccountStore;
  readonly reads: ReturnType<typeof makeArchiveReads>;
  /** The open archive's reads of Mates that are not connected; null while it is closed. */
  visit: ArchiveVisit | null;
  readonly close: () => void;
}
const hostAtom = Atom.keepAlive(Atom.make<ArchiveHost | null>(null));
const registryAtom = connectionAtomRuntime.atom(
  Effect.map(EnvironmentRegistry, (registry) => registry),
);
const UNREAD: ArchiveReading = { snapshots: [], failures: [], isLoading: false };
const unreadAtom = Atom.make(UNREAD);
const NOT_VISITED: ArchiveVisitState = { settled: new Set(), failed: new Map() };

/** A Mate's archive moved, or the person asks for it again. */
export function refreshArchivedThreadsForEnvironment(environmentId: EnvironmentId): void {
  const host = appAtomRegistry.get(hostAtom);
  host?.reads.again(environmentId);
  host?.visit?.again(environmentId);
}

/**
 * Archives are retained in account memory. A connected Mate's is read over its connection;
 * `readable` names the Mates that may be connected for theirs, first to last, which one visit reads
 * a few at a time. `pending` counts the Mates whose archive is still to come.
 */
export function useArchivedThreadSnapshots(
  requestedEnvironmentIds: ReadonlyArray<EnvironmentId>,
  readable: ReadonlyArray<EnvironmentId>,
): Omit<ArchiveReading, "isLoading"> & {
  readonly pending: number;
  readonly isLoading: boolean;
  readonly readAgain: typeof refreshArchivedThreadsForEnvironment;
} {
  const atoms = useContext(RegistryContext);
  const store = useAccountStoreForAdapters();
  const environments = useAccountEnvironments();
  const connection = Option.getOrUndefined(AsyncResult.value(useAtomValue(registryAtom)));
  const host = useAtomValue(hostAtom);
  const presentations = useAtomValue(environmentPresentations.presentationsAtom);
  const [visited, setVisited] = useState(NOT_VISITED);
  const environmentIds = useMemo(
    () => connectedEnvironmentIds(requestedEnvironmentIds, presentations),
    [presentations, requestedEnvironmentIds],
  );
  const key = useMemo(
    () => ({ environmentIds: requestedEnvironmentIds, connectedIds: environmentIds }),
    [requestedEnvironmentIds, environmentIds],
  );
  const result = useAtomValue(store === null ? unreadAtom : store.data.project(mateArchive, key));

  // This host outlives the Settings view, so archive actions can invalidate a retained read while
  // the view is closed. Its transport owns no facts and ends with the account's store/registry.
  useEffect(() => {
    if (store === null || connection === undefined) return;
    const previous = atoms.get(hostAtom);
    if (previous?.store === store) return;
    previous?.close();
    const reads = makeArchiveReads(
      store,
      makeArchiveWire(connection),
      ({ environmentId, failure }) =>
        made.visit?.answered({
          environmentId,
          failure:
            failure === null
              ? null
              : {
                  message: failure.message,
                  final:
                    failure.outcome === "definitive-refusal" ||
                    failure.outcome === "authoritative-denial",
                },
        }),
    );
    let unlisten = () => {};
    const made: ArchiveHost = {
      store,
      reads,
      visit: null,
      close: () => {
        made.visit?.close();
        reads.close();
        unlisten();
        if (atoms.get(hostAtom) === made) atoms.set(hostAtom, null);
      },
    };
    unlisten = onAccountLifetimeClose(made.close);
    atoms.set(hostAtom, made);
  }, [atoms, connection, store]);

  // One Mate connecting starts its own read and leaves the others' under way.
  const demanded = useRef(new Map<EnvironmentId, () => void>());
  useEffect(() => {
    const held = demanded.current;
    return () => {
      for (const release of held.values()) release();
      held.clear();
    };
  }, [host]);
  useEffect(() => {
    if (host === null || host.store !== store) return;
    const held = demanded.current;
    for (const [id, release] of held)
      if (!environmentIds.includes(id)) {
        held.delete(id);
        release();
      }
    for (const id of environmentIds) if (!held.has(id)) held.set(id, host.reads.demand(id));
  }, [environmentIds, host, store]);

  useEffect(() => {
    if (host === null || environments === null) return;
    const visit = makeArchiveVisit({
      due: host.reads.due,
      hold: environments.holdAhead,
      changed: setVisited,
      after: (delayMs, run) => {
        const timer = setTimeout(run, delayMs);
        return () => clearTimeout(timer);
      },
    });
    host.visit = visit;
    return () => {
      visit.close();
      if (host.visit === visit) host.visit = null;
      setVisited(NOT_VISITED);
    };
  }, [environments, host]);
  useEffect(() => {
    host?.visit?.see(readable);
  }, [environments, host, readable]);

  const pending = readable.filter((environmentId) => !visited.settled.has(environmentId));
  // While a visit reads a Mate, its passing faults are the visit's to judge.
  const failures = [
    ...result.failures.filter(
      ({ environmentId }) => !visited.failed.has(environmentId) && !pending.includes(environmentId),
    ),
    ...[...visited.failed].map(([environmentId, message]) => ({ environmentId, message })),
  ];
  return {
    snapshots: result.snapshots,
    failures,
    pending: pending.length,
    isLoading: result.isLoading || pending.length > 0,
    readAgain: refreshArchivedThreadsForEnvironment,
  };
}
