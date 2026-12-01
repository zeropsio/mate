/**
 * When HQ's answers about automated Mates' tasks go stale, read from HQ's navigation: HQ streams
 * no task board and no monthly spend of its own, while its navigation says, for each automated
 * Mate, the task it is on and where that stands. An application's board is read again when one
 * of its automated Mates takes another task, waits on a person, has a stop taken, ends one, or
 * gets a pull request; when one of them opens a change; and when its queue grows or shrinks. The
 * organization's limits (with what was spent this month) are read again when any automated task
 * starts, changes state or ends. A task's cost and time alone moving reads nothing again: a row
 * at work takes them from navigation, re-sent on each report. An HQ with the Board raises the
 * application's Board revision on every write to one of its tasks (a person's put, take, release,
 * done and stop included), which reads it again too. Where its merged tasks' changes stand in
 * production (HQ's positions) is read again when another of its tasks merges, or when the newest
 * release in one of its productions moves, as navigation streams each production's rollout.
 */
import type { HqAppTask } from "@t3tools/shared/hqIntake";
import { RECIPE_REPO } from "@t3tools/shared/hqRecipe";
import { hqAppsScope, placementsScope, type PlacementValue } from "../families/hqNavigation.ts";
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

/** The automated Mates navigation places, by project id: in one application, or anywhere. */
function automatedMates(state: AccountState, orgId: string, appId: string | null) {
  const read = readsOfState(state);
  const mates: Array<[string, NavigationTask | null | undefined]> = [];
  for (const id of read.members(placementsScope(orgId)).ids) {
    const fact = read.fact("placement", id);
    if (fact.kind !== "known") continue;
    const placement = fact.value;
    if (placement.mate?.automated !== true) continue;
    if (appId !== null && placement.appId !== appId) continue;
    mates.push([id, placement.mate.task]);
  }
  return mates.sort(([a], [b]) => a.localeCompare(b));
}

/** What moves an application's task board: its Board revision, else its Mates' tasks, their open changes, its queue. */
export function appTasksSignature(state: AccountState, orgId: string, appId: string): string {
  const mates = automatedMates(state, orgId, appId);
  const read = readsOfState(state);
  const app = read.members(hqAppsScope(orgId)).ids.includes(appId)
    ? read.fact("hqApp", appId)
    : null;
  const ids = new Set(mates.map(([id]) => id));
  const changes =
    app?.kind === "known" && Array.isArray(app.value.changes)
      ? app.value.changes
          .filter((change) => change.mateProjectId !== null && ids.has(change.mateProjectId))
          .map((change) => `${change.repo}#${String(change.number)}`)
          .sort()
      : [];
  const waiting = app?.kind === "known" ? (app.value.intake?.waiting ?? null) : null;
  // HQ raises it on every write to one of the application's tasks, a person's or the pool's.
  const board = app?.kind === "known" ? (app.value.boardRevision ?? null) : null;
  return JSON.stringify([mates.map(([id, task]) => [id, stateOf(task)]), changes, waiting, board]);
}

/** What moves the organization's spend this month: any automated task's state. */
export function orgTasksSignature(state: AccountState, orgId: string): string {
  return JSON.stringify(
    automatedMates(state, orgId, null).map(([id, task]) => [id, stateOf(task)]),
  );
}

/**
 * The tasks a read of an application's named tasks asks HQ for (`hqAppNamedTasks`): of those its
 * conversations' chapters name (`wanted`), each once, the ones its tasks' read (`board`) does not
 * hold; none while that read is not known, so no task's record is held twice.
 */
export function namedTasksAsk(
  wanted: Iterable<string>,
  board: PublicRead<ReadonlyArray<HqAppTask>>,
): ReadonlyArray<string> {
  if (board.kind !== "known") return [];
  const held = new Set(board.value.map((task) => task.id));
  return [...new Set(wanted)].filter((id) => !held.has(id)).sort();
}

/** `repo:number`: how a positions read names a change. */
export const changeKey = (change: { readonly repo: string; readonly number: number }): string =>
  `${change.repo}:${String(change.number)}`;

/** An application's merged code changes and those named by its merged tasks, by key. */
export function mergedChanges(
  state: AccountState,
  orgId: string,
  appId: string,
): ReadonlyArray<{ readonly repo: string; readonly number: number }> {
  const read = readsOfState(state);
  const fact = read.fact("hqAppTasks", JSON.stringify([orgId, appId]));
  const detail = read.fact("hqAppDetail", `${appId}/changes`);
  const byKey = new Map<string, { readonly repo: string; readonly number: number }>();
  if (fact.kind === "known") {
    for (const task of fact.value) {
      if (task.state !== "merged") continue;
      for (const change of [
        ...(task.change === null ? [] : [task.change]),
        ...(task.changes ?? []),
      ])
        byKey.set(changeKey(change), change);
    }
  }
  if (detail.kind === "known" && detail.value.kind === "changes") {
    for (const { repo, number, state } of detail.value.value) {
      if (state === "merged" && repo !== RECIPE_REPO)
        byKey.set(changeKey({ repo, number }), { repo, number });
    }
  }
  return [...byKey.entries()].sort(([a], [b]) => a.localeCompare(b)).map(([, change]) => change);
}

/**
 * What moves where an application's merged changes stand: another change merged, or the
 * newest release in one of its productions moved (navigation streams each production's rollout).
 */
export function releasePositionsSignature(
  state: AccountState,
  orgId: string,
  appId: string,
): string {
  const read = readsOfState(state);
  const app = read.members(hqAppsScope(orgId)).ids.includes(appId)
    ? read.fact("hqApp", appId)
    : null;
  const productions =
    app?.kind === "known"
      ? (app.value.environments ?? []).flatMap((environment) => {
          if (environment.tier !== "production" || !("release" in environment)) return [];
          const { name, release } = environment;
          return [
            release === null
              ? [name]
              : [name, release.id, release.tag, release.ended, release.landed ?? null],
          ];
        })
      : [];
  return JSON.stringify([mergedChanges(state, orgId, appId).map(changeKey), productions]);
}
