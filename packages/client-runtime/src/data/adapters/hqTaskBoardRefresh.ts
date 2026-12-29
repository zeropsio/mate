/**
 * HQ's Board revision signals when an application's tasks need to be read again. The organization's
 * limits (with what was spent this month) are read again when any automated task starts, changes
 * state or ends.
 */
import {
  hqAppsScope,
  placementsScope,
  type PlacementValue,
  knownAppBoard,
} from "../families/hqNavigation.ts";
import type { HqAppTasksRead } from "../../zerops/hq/client.ts";
import type { AccountState, PublicRead } from "../model.ts";
import { readsOfState } from "../store.ts";

type NavigationTask = NonNullable<NonNullable<PlacementValue["mate"]>["task"]>;

/** A task's state as navigation says it, without what it cost or how long it worked. */
const stateOf = (task: NavigationTask | null | undefined) =>
  task == null
    ? null
    : [
        task.id,
        task.waiting === true,
        task.stopping === true,
        task.done === true,
        task.ended ?? null,
        task.pullRequest?.number ?? null,
        task.pullRequest?.state ?? null,
      ];

/** The organization's automated Mates, by project id. */
function automatedMates(state: AccountState, orgId: string) {
  const read = readsOfState(state);
  const mates: Array<[string, NavigationTask | null | undefined]> = [];
  for (const id of read.members(placementsScope(orgId)).ids) {
    const fact = read.fact("placement", id);
    if (fact.kind !== "known") continue;
    const placement = fact.value;
    if (placement.mate?.automated !== true) continue;
    mates.push([id, placement.mate.task]);
  }
  return mates.sort(([a], [b]) => a.localeCompare(b));
}

/**
 * The application's Board revision as its navigation holds it, 0 before HQ's first task move;
 * `null` while the navigation holds no such application. HQ raises it on every committed move of
 * one of its tasks: a Board read at it is current.
 */
export function boardVersion(state: AccountState, orgId: string, appId: string): number | null {
  const read = readsOfState(state);
  if (!read.members(hqAppsScope(orgId)).ids.includes(appId)) return null;
  const board = knownAppBoard(read, appId);
  if (board === undefined) return null;
  return board.boardRevision ?? 0;
}

/** What moves the organization's spend this month: any automated task's state. */
export function orgTasksSignature(state: AccountState, orgId: string): string {
  return JSON.stringify(automatedMates(state, orgId).map(([id, task]) => [id, stateOf(task)]));
}

/**
 * The tasks a read of an application's named tasks asks HQ for (`hqAppNamedTasks`): of those its
 * conversations' chapters name (`wanted`), each once, the ones its tasks' read (`board`) does not
 * hold; none while that read is not known, so no task's record is held twice.
 */
export function namedTasksAsk(
  wanted: Iterable<string>,
  board: PublicRead<HqAppTasksRead>,
): ReadonlyArray<string> {
  if (board.kind !== "known") return [];
  const held = new Set(board.value.tasks.map((task) => task.id));
  return [...new Set(wanted)].filter((id) => !held.has(id)).sort();
}
