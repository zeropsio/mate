/**
 * HQ's states of the Mates' computers, held for the organization shown. HQ pushes no change of
 * them, so HQ is asked again whenever Zerops reports something that may have changed one:
 *
 * - a process on a placed Mate's project or container appears or changes status
 *   (`touchesComputer`);
 * - a container's own Zerops row, read where its project is, changes and then disagrees with HQ;
 * - HQ places a Mate it has not named a computer for.
 *
 * A Mate that never connected has no address HQ knows: its project's own listing is held until it
 * connects (`projections/mate/mateContainers.ts`).
 *
 * @module data/mateComputers
 */
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";

import { platformWord, processEnded, type ProcessStatus } from "../zerops/platformStatus.ts";
import type { DetailDemand } from "./demand.ts";
import { mateComputersDemand } from "./families/hqMateComputers.ts";
import { placementsScope } from "./families/hqNavigation.ts";
import { projectServicesDemand } from "./families/service.ts";
import {
  containersSaidTwice,
  hqComputerOf,
  hqComputersCurrent,
  hqMayNameContainer,
} from "./projections/mate/mateComputer.ts";
import { neverLinked } from "./projections/mate/mateContainers.ts";
import { derivedOverState, type AccountStore, type ProjectionReads } from "./store.ts";

/** A process that ended longer ago than this when first seen ended before HQ was first asked. */
const ENDED_BEFORE_MS = 120_000;

interface ComputersView {
  readonly hqStands: boolean;
  /** The placed Mates HQ told no computer of. */
  readonly untold: ReadonlyArray<string>;
  /** The placed Mates that never connected: the project's own listing says them. */
  readonly neverLinked: ReadonlyArray<string>;
  /** Each container HQ names whose own Zerops row is read, by both. */
  readonly containers: ReturnType<typeof containersSaidTwice>;
  readonly processes: ReadonlyArray<{
    readonly id: string;
    readonly status: ProcessStatus;
    readonly finished: string | undefined;
  }>;
}

/** The process may move the computer: it names the project alone, or one of its Mate containers. */
function touchesComputer(
  read: ProjectionReads,
  process: { readonly projectId: string; readonly serviceStackIds: ReadonlyArray<string> } & {
    readonly actionName: string;
  },
): boolean {
  if (process.serviceStackIds.length === 0 || process.actionName.startsWith("project."))
    return true;
  return hqMayNameContainer(read, process.projectId, process.serviceStackIds);
}

function computersView(read: ProjectionReads, orgId: string): ComputersView {
  const mates = read.members(placementsScope(orgId)).ids.filter((id) => {
    const placement = read.fact("placement", id);
    return placement.kind === "known" && placement.value.mate != null;
  });
  return {
    hqStands: read.derived(hqComputersCurrent, orgId),
    untold: mates.filter((projectId) => hqComputerOf(read, { orgId, projectId }) === undefined),
    neverLinked: mates.filter((projectId) => neverLinked(read, { orgId, projectId })),
    containers: mates.flatMap((projectId) => containersSaidTwice(read, projectId)),
    processes: mates.flatMap((projectId) =>
      [...read.index("project", projectId)].flatMap((id) => {
        const process = read.fact("process", id);
        return process.kind === "known" && touchesComputer(read, process.value)
          ? [{ id, status: process.value.status, finished: process.value.finished }]
          : [];
      }),
    ),
  };
}

/** Holds HQ's states of the organization's Mates' computers; the result lets them go. */
export function holdMateComputers(options: {
  readonly store: AccountStore;
  readonly orgId: string;
  readonly demandDetail: (demand: DetailDemand) => () => void;
  readonly askAgain: (demand: DetailDemand) => void;
  readonly wallNow?: () => number;
}): () => void {
  const { store, orgId } = options;
  const wallNow = options.wallNow ?? (() => Effect.runSync(Clock.currentTimeMillis));
  const demand = mateComputersDemand(orgId);
  const release = options.demandDetail(demand);
  const viewOf = derivedOverState((read) => computersView(read, orgId));

  const processes = new Map<string, string>();
  const rows = new Map<string, string>();
  /** The own listing of each Mate that never connected. */
  const listings = new Map<string, () => void>();
  /** The placed Mates HQ was asked about untold; null until its first answer. */
  let named: Set<string> | null = null;

  const processMoved = (view: ComputersView): boolean => {
    let moved = false;
    for (const { id, status, finished } of view.processes) {
      const word = platformWord(status);
      const before = processes.get(id);
      if (before === word) continue;
      processes.set(id, word);
      const endedBefore =
        before === undefined &&
        processEnded(status) &&
        finished !== undefined &&
        wallNow() - Date.parse(finished) > ENDED_BEFORE_MS;
      if (!endedBefore) moved = true;
    }
    return moved;
  };
  const rowMoved = (view: ComputersView): boolean => {
    let moved = false;
    for (const { id, hq, row } of view.containers) {
      const before = rows.get(id);
      rows.set(id, row);
      if (before !== undefined && before !== row && row !== hq) moved = true;
    }
    return moved;
  };
  const matePlaced = (view: ComputersView): boolean => {
    if (!view.hqStands) return false;
    const untold = view.untold.filter((projectId) => named?.has(projectId) !== true);
    const first = named === null;
    named = new Set([...(named ?? []), ...view.untold]);
    return !first && untold.length > 0;
  };
  const readNeverLinked = (view: ComputersView) => {
    for (const [projectId, stop] of listings)
      if (!view.neverLinked.includes(projectId)) {
        listings.delete(projectId);
        stop();
      }
    for (const projectId of view.neverLinked)
      if (!listings.has(projectId))
        listings.set(projectId, options.demandDetail(projectServicesDemand(projectId)));
  };

  let seen: ComputersView | null = null;
  // A listing held moves the store, which calls back here: the loop takes that view after this one.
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
  const lookAt = (view: ComputersView) => {
    // Each reads the view whatever the others found, so none reports the same change later.
    const moved = [processMoved(view), rowMoved(view), matePlaced(view)];
    if (moved.includes(true)) options.askAgain(demand);
    readNeverLinked(view);
  };
  const stopListening = store.subscribe(look);
  look();
  return () => {
    stopListening();
    for (const stop of listings.values()) stop();
    release();
  };
}
