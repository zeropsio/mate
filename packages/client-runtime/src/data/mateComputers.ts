/**
 * HQ's states of the Mates' computers, held for the organization shown. HQ pushes no change of
 * them, so HQ is asked again whenever Zerops reports something that may have changed one:
 *
 * - a process on a placed Mate's project or container appears or changes status
 *   (`touchesComputer`);
 * - Zerops' list changes its state of a computer and then disagrees with HQ;
 * - HQ places a Mate it has not named a computer for.
 *
 * Once an opening it also tells HQ how its states compared with Zerops' list
 * ({@link compareOpening}).
 *
 * @module data/mateComputers
 */
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";

import { platformWord, processEnded, type ProcessStatus } from "../zerops/platformStatus.ts";
import type { HqComputersCompared } from "./adapters/hq.ts";
import type { DetailDemand } from "./demand.ts";
import { mateComputersDemand } from "./families/hqMateComputers.ts";
import { placementsScope } from "./families/hqNavigation.ts";
import { hqProtocolOf } from "./families/hqProtocol.ts";
import { servicesScope } from "./families/service.ts";
import {
  computerWord,
  hqComputerOf,
  hqComputersCurrent,
  hqMayNameContainer,
} from "./projections/mate/mateComputer.ts";
import { zeropsContainerOf } from "./projections/mate/mateUp.ts";
import { organizationProjects } from "./projections/projects.ts";
import { derivedOverState, type AccountStore, type ProjectionReads } from "./store.ts";

/** How long an opening waits for a source to answer, and then for two that differ to agree. */
export const COMPARE_WITHIN_MS = 30_000;
/** HQ closes the socket on a longer time (`computers-compared`). */
const COMPARED_MS_MAX = 600_000;
/** HQ closes the socket on more Mates apart. */
const APART_MAX = 20;
/** A process that ended longer ago than this when first seen ended before HQ was first asked. */
const ENDED_BEFORE_MS = 120_000;

interface ComputerWords {
  readonly projectId: string;
  readonly hq: string;
  readonly list: string;
}

interface ComputersView {
  /** HQ serves the scope, so it takes the comparison. */
  readonly served: boolean;
  readonly hqStands: boolean;
  readonly listStands: boolean;
  readonly words: ReadonlyArray<ComputerWords>;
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
    served: hqProtocolOf(read, orgId)?.mateComputers !== undefined,
    hqStands: read.derived(hqComputersCurrent, orgId),
    listStands:
      read.derived(organizationProjects, orgId).read === "read" &&
      read.coverage(servicesScope(orgId)) === "complete",
    words: mates.map((projectId) => ({
      projectId,
      hq: computerWord(hqComputerOf(read, { orgId, projectId })),
      list: computerWord(zeropsContainerOf(read, projectId)),
    })),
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

type Apart = HqComputersCompared["apart"][number];

/** What the two sources did since they differed; null while they still differ. */
function agreedBy(was: ComputerWords, now: ComputerWords | undefined): Apart["then"] | null {
  if (now === undefined) return "both-moved";
  if (now.hq !== now.list) return null;
  if (now.hq === was.hq) return "list-followed";
  return now.list === was.list ? "hq-followed" : "both-moved";
}

/**
 * Compares the two sources once in an opening: when both answered, or {@link COMPARE_WITHIN_MS}
 * after the first step. States that differ are followed as long again, to tell which source moved
 * to the other's. Each step takes the view and the time and returns the finished comparison, or
 * when it must run again without a change.
 */
export function compareOpening(openedAt: number) {
  const since = (at: number) => Math.min(COMPARED_MS_MAX, Math.max(0, Math.round(at - openedAt)));
  let until: number | null = null;
  let hqAt: number | undefined;
  let listAt: number | undefined;
  let differing: {
    readonly base: Omit<HqComputersCompared, "apart">;
    readonly was: ReadonlyArray<ComputerWords>;
  } | null = null;
  const settled = new Map<string, Apart["then"]>();
  return (
    view: Pick<ComputersView, "hqStands" | "listStands" | "words">,
    now: number,
  ): { readonly done: HqComputersCompared } | { readonly wakeAt: number } => {
    until ??= now + COMPARE_WITHIN_MS;
    if (differing === null) {
      if (view.hqStands) hqAt ??= now;
      if (view.listStands) listAt ??= now;
      if ((hqAt === undefined || listAt === undefined) && now < until) return { wakeAt: until };
      const base = {
        ms: since(hqAt ?? now),
        ...(listAt === undefined ? {} : { listMs: since(listAt) }),
        mates: view.words.length,
        ...(hqAt === undefined ? { unread: true as const } : {}),
      };
      const both = hqAt !== undefined && listAt !== undefined;
      const was = both ? view.words.filter(({ hq, list }) => hq !== list).slice(0, APART_MAX) : [];
      if (was.length === 0) return { done: { ...base, apart: [] } };
      differing = { base, was };
      until = now + COMPARE_WITHIN_MS;
      return { wakeAt: until };
    }
    const words = new Map(view.words.map((each) => [each.projectId, each]));
    for (const was of differing.was) {
      if (settled.has(was.projectId)) continue;
      const then = agreedBy(was, words.get(was.projectId));
      if (then !== null) settled.set(was.projectId, then);
    }
    if (settled.size < differing.was.length && now < until) return { wakeAt: until };
    return {
      done: {
        ...differing.base,
        apart: differing.was.map((was) => ({
          ...was,
          then: settled.get(was.projectId) ?? "stayed",
        })),
      },
    };
  };
}

/** Runs after `ms` unless the returned call cancels it. */
type Later = (ms: number, run: () => void) => () => void;
const later: Later = (ms, run) => {
  const fiber = Effect.runFork(Effect.delay(Effect.sync(run), ms));
  return () => void Effect.runFork(Fiber.interrupt(fiber));
};

/** Holds HQ's states of the organization's Mates' computers; the result lets them go. */
export function holdMateComputers(options: {
  readonly store: AccountStore;
  readonly orgId: string;
  /** When the opening began, on `now`'s clock. */
  readonly openedAt: number;
  readonly demandDetail: (demand: DetailDemand) => () => void;
  readonly askAgain: (demand: DetailDemand) => void;
  readonly compared: (comparison: HqComputersCompared) => void;
  readonly now?: () => number;
  readonly wallNow?: () => number;
  readonly later?: Later;
}): () => void {
  const { store, orgId } = options;
  const now = options.now ?? (() => performance.now());
  const wallNow = options.wallNow ?? (() => Effect.runSync(Clock.currentTimeMillis));
  const demand = mateComputersDemand(orgId);
  const release = options.demandDetail(demand);
  const viewOf = derivedOverState((read) => computersView(read, orgId));

  const processes = new Map<string, string>();
  const listed = new Map<string, string>();
  /** The placed Mates HQ was asked about; null until its first answer. */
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
  const listMoved = (view: ComputersView): boolean => {
    // A list still being read holds projects before their services, which is no change of a computer.
    if (!view.listStands) return false;
    let moved = false;
    for (const { projectId, hq, list } of view.words) {
      const before = listed.get(projectId);
      listed.set(projectId, list);
      if (before === undefined || before === list || list === hq) continue;
      // HQ names no address, and a project out of the reader's list says nothing of its computer.
      if (list !== "no-address" && list !== "unlisted") moved = true;
    }
    return moved;
  };
  const matePlaced = (view: ComputersView): boolean => {
    if (!view.hqStands) return false;
    const first = named === null;
    const asked = (named ??= new Set());
    let placed = false;
    for (const { projectId, hq } of view.words) {
      if (asked.has(projectId)) continue;
      asked.add(projectId);
      if (!first && hq === "unlisted") placed = true;
    }
    return placed;
  };

  let compare: ReturnType<typeof compareOpening> | null = compareOpening(options.openedAt);
  let wake: { readonly at: number; readonly cancel: () => void } | null = null;
  const comparing = (view: ComputersView) => {
    if (compare === null || !view.served) return;
    const step = compare(view, now());
    if ("done" in step) {
      wake?.cancel();
      wake = null;
      compare = null;
      options.compared(step.done);
    } else if (wake?.at !== step.wakeAt) {
      wake?.cancel();
      wake = {
        at: step.wakeAt,
        cancel: (options.later ?? later)(step.wakeAt - now(), () =>
          comparing(viewOf(store.state())),
        ),
      };
    }
  };

  let seen: ComputersView | null = null;
  const look = () => {
    const view = viewOf(store.state());
    if (view === seen) return;
    seen = view;
    // Each reads the view whatever the others found, so none reports the same change later.
    const moved = [processMoved(view), listMoved(view), matePlaced(view)];
    if (moved.includes(true)) options.askAgain(demand);
    comparing(view);
  };
  const stopListening = store.subscribe(look);
  look();
  return () => {
    stopListening();
    wake?.cancel();
    release();
  };
}
