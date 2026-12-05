import { createAccountConversationAtoms } from "@t3tools/client-runtime/data";
import {
  AVAILABLE_CONNECTION_STATE,
  connectionProjectionPhase,
} from "@t3tools/client-runtime/connection";
import {
  createEnvironmentSnapshotAtom,
  createShellEnvironmentAtoms,
} from "@t3tools/client-runtime/state/shell";
import type { EnvironmentId } from "@t3tools/contracts";
import * as Option from "effect/Option";
import { AsyncResult, Atom } from "effect/reactivity";

import { environmentCatalog } from "../connection/catalog";
import { connectionAtomRuntime } from "../connection/runtime";

export const shellEnvironment = createShellEnvironmentAtoms(connectionAtomRuntime);
const conversation = createAccountConversationAtoms(connectionAtomRuntime);
export const environmentShell = {
  stateAtom: conversation.shellStateAtom,
  /** Whether the list naming the environment's conversations has answered whole. */
  threadsListedAtom: conversation.threadsListedAtom,
  stateValueAtom: Atom.family((environmentId: EnvironmentId) =>
    Atom.make((get) =>
      Option.getOrElse(AsyncResult.value(get(conversation.shellStateAtom(environmentId))), () => ({
        snapshot: Option.none(),
        status: "empty" as const,
        error: Option.none(),
      })),
    ),
  ),
};
export const environmentSnapshotAtom = createEnvironmentSnapshotAtom(environmentShell.stateAtom);

/**
 * The environments whose shell has arrived — the per-environment truth the
 * all-or-nothing flag below cannot give a caller that wants to wait on the
 * live ones and not on a registration whose container is gone.
 */
export const environmentsWithSnapshotAtom = Atom.make((get): ReadonlySet<EnvironmentId> => {
  const ids = new Set<EnvironmentId>();
  const catalog = AsyncResult.value(get(environmentCatalog.catalogAtom));
  if (Option.isNone(catalog)) return ids;
  for (const environmentId of catalog.value.entries.keys()) {
    if (Option.isSome(get(environmentShell.stateValueAtom(environmentId)).snapshot)) {
      ids.add(environmentId);
    }
  }
  return ids;
}).pipe(
  // Every shell event makes a new snapshot; the set changes only when one arrives or goes.
  Atom.withEquality(
    (previous: ReadonlySet<EnvironmentId>, next: ReadonlySet<EnvironmentId>) =>
      previous.size === next.size &&
      [...next].every((environmentId) => previous.has(environmentId)),
  ),
  Atom.withLabel("web-environments-with-snapshot"),
);

export const allEnvironmentShellsBootstrappedAtom = Atom.make((get) => {
  const catalog = AsyncResult.value(get(environmentCatalog.catalogAtom));
  if (Option.isNone(catalog)) {
    return false;
  }
  for (const environmentId of catalog.value.entries.keys()) {
    if (Option.isSome(get(environmentShell.stateValueAtom(environmentId)).snapshot)) {
      continue;
    }
    const connection = Option.getOrElse(
      AsyncResult.value(get(environmentCatalog.stateAtom(environmentId))),
      () => AVAILABLE_CONNECTION_STATE,
    );
    if (connectionProjectionPhase(connection) !== "disconnected") {
      return false;
    }
    // A retrying environment is only transiently disconnected; give it its
    // first retries before letting the landing settle without its snapshot.
    if (connection.phase === "backoff" && connection.desired && connection.attempt <= 2) {
      return false;
    }
  }
  return true;
}).pipe(Atom.withLabel("web-all-environment-shells-bootstrapped"));
