/**
 * The placed Mates' computers, read by the person's own right from Zerops where HQ's word does not
 * say that one runs (`ownReadNeeded`): one read of each such container, none of a Mate whose link
 * stands. A project's process that touches its computer is followed too: the computer is read as it
 * starts and again as it ends, and while HQ is silent it stays read. Where HQ still names a computer
 * that Zerops no longer has, HQ is asked to look itself: only it can let go what waits on that Mate.
 *
 * @module data/mateComputers
 */
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import { platformWord, processEnded, type ProcessStatus } from "../zerops/platformStatus.ts";
import type { DetailDemand } from "./demand.ts";
import { mateComputersDemand } from "./families/hqMateComputers.ts";
import { placementsScope } from "./families/hqNavigation.ts";
import { PROJECT_SERVICES, projectsServicesDemand } from "./families/service.ts";
import { navigationLive } from "./projections/mateAttention.ts";
import {
  computerGone,
  computerRead,
  neverLinked,
  ownReadNeeded,
  placedMate,
} from "./projections/mate/mateContainers.ts";
import { derivedOverState, type AccountStore, type ProjectionReads } from "./store.ts";

/** A process that ended longer ago than this when first seen ended before anything was read. */
const ENDED_BEFORE_MS = 120_000;

interface ComputersView {
  readonly hqSpeaks: boolean;
  /** One listing of every Mate that never connected: beside it none of their own asks anything. */
  readonly together: DetailDemand | null;
  readonly mates: ReadonlyArray<{
    readonly projectId: string;
    /** HQ names a computer Zerops no longer has. */
    readonly gone: boolean;
    readonly needed: DetailDemand | null;
    /** The read a process on its computer asks for, whatever HQ says. */
    readonly read: DetailDemand | null;
    readonly processes: ReadonlyArray<{
      readonly id: string;
      readonly status: ProcessStatus;
      readonly finished: string | undefined;
    }>;
  }>;
}

/** The process may move the computer: it names the project alone, or the Mate's container. */
const touchesComputer = (
  serviceId: string | undefined,
  process: { readonly serviceStackIds: ReadonlyArray<string>; readonly actionName: string },
): boolean =>
  process.serviceStackIds.length === 0 ||
  process.actionName.startsWith("project.") ||
  serviceId === undefined ||
  process.serviceStackIds.includes(serviceId);

function computersView(read: ProjectionReads, orgId: string): ComputersView {
  const placed = read.members(placementsScope(orgId)).ids;
  // A container found gone joins no set: each such answer comes alone and would ask the whole set again.
  const unconnected = placed.filter((projectId) => {
    const key = { orgId, projectId };
    return (
      ownReadNeeded(read, key)?.listing === PROJECT_SERVICES &&
      (placedMate(read, key)?.serviceId === undefined || neverLinked(read, key))
    );
  });
  return {
    hqSpeaks: read.derived(navigationLive, orgId),
    together: unconnected.length > 1 ? projectsServicesDemand(unconnected) : null,
    mates: placed.flatMap((projectId) => {
      const key = { orgId, projectId };
      const mate = placedMate(read, key);
      if (mate === undefined) return [];
      return [
        {
          projectId,
          gone: computerGone(read, key),
          needed: ownReadNeeded(read, key),
          read: computerRead(read, key),
          processes: [...read.index("project", projectId)].flatMap((id) => {
            const process = read.fact("process", id);
            return process.kind === "known" && touchesComputer(mate.serviceId, process.value)
              ? [{ id, status: process.value.status, finished: process.value.finished }]
              : [];
          }),
        },
      ];
    }),
  };
}

/** Holds the reads of the organization's Mates' computers; the result lets them go. */
export function holdMateComputers(options: {
  readonly store: AccountStore;
  readonly orgId: string;
  readonly demandDetail: (demand: DetailDemand) => () => void;
  /** Reads a held detail again (`ZeropsLink.revalidate`). */
  readonly revalidate: (demand: DetailDemand) => void;
  readonly wallNow?: () => number;
}): () => void {
  const { store, orgId } = options;
  const wallNow = options.wallNow ?? (() => Effect.runSync(Clock.currentTimeMillis));
  const viewOf = derivedOverState((read) => computersView(read, orgId));

  const processes = new Map<string, string>();
  const held = new Map<string, { readonly demand: DetailDemand; readonly stop: () => void }>();
  /** The Mates whose computer a process moved since HQ was last heard. */
  const moved = new Set<string>();

  const processMoved = (mate: ComputersView["mates"][number]): boolean => {
    let changed = false;
    for (const { id, status, finished } of mate.processes) {
      const word = platformWord(status);
      const before = processes.get(id);
      if (before === word) continue;
      processes.set(id, word);
      const endedBefore =
        before === undefined &&
        processEnded(status) &&
        finished !== undefined &&
        wallNow() - Date.parse(finished) > ENDED_BEFORE_MS;
      if (!endedBefore) changed = true;
    }
    return changed;
  };

  let together: { readonly ownerId: string | undefined; readonly stop: () => void } | null = null;
  const readTogether = (demand: DetailDemand | null) => {
    if (together?.ownerId === demand?.ownerId) return;
    const before = together;
    together =
      demand === null ? null : { ownerId: demand.ownerId, stop: options.demandDetail(demand) };
    before?.stop();
  };

  let hqLooks: (() => void) | null = null;
  const lookAtGone = (gone: boolean) => {
    if (gone && hqLooks === null) hqLooks = options.demandDetail(mateComputersDemand(orgId));
    else if (!gone && hqLooks !== null) {
      const stop = hqLooks;
      hqLooks = null;
      stop();
    }
  };

  const lookAt = (view: ComputersView) => {
    if (view.hqSpeaks) moved.clear();
    lookAtGone(view.mates.some(({ gone }) => gone));
    readTogether(view.together);
    for (const mate of view.mates) {
      const changed = processMoved(mate);
      if (changed && !view.hqSpeaks) moved.add(mate.projectId);
      const runs = mate.processes.some(({ status }) => !processEnded(status));
      const demand = mate.needed ?? (runs || moved.has(mate.projectId) ? mate.read : null);
      const before = held.get(mate.projectId);
      if (
        before !== undefined &&
        before.demand.listing === demand?.listing &&
        before.demand.ownerId === demand?.ownerId
      ) {
        if (changed) options.revalidate(before.demand);
        continue;
      }
      if (demand === null) held.delete(mate.projectId);
      // The next read is held before the last is let go, so what both list is never let go between.
      else held.set(mate.projectId, { demand, stop: options.demandDetail(demand) });
      before?.stop();
    }
    const placed = new Set(view.mates.map(({ projectId }) => projectId));
    for (const [projectId, { stop }] of held)
      if (!placed.has(projectId)) {
        held.delete(projectId);
        moved.delete(projectId);
        stop();
      }
  };

  let seen: ComputersView | null = null;
  // A read held moves the store, which calls back here: the loop takes that view after this one.
  let looking = false;
  const look = () => {
    if (looking) return;
    looking = true;
    try {
      for (let view = viewOf(store.state()); view !== seen; view = viewOf(store.state()))
        lookAt((seen = view));
    } finally {
      looking = false;
    }
  };
  const stopListening = store.subscribe(look);
  look();
  return () => {
    stopListening();
    for (const { stop } of held.values()) stop();
    held.clear();
    readTogether(null);
    hqLooks?.();
  };
}
