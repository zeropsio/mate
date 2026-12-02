/**
 * The left menu's view model: whatever the client already holds per project —
 * a picker candidate, a connection state, a health probe — re-hung on the
 * group tree.
 *
 * `deriveCanonicalGroups` answers "what groups exist"; this answers "and what do I
 * already know about each member". It is generic over the carrier so web's
 * candidate presentation, mobile's row and a bare project all work without
 * this module knowing any of them — and so the tree is built once, not once
 * per client.
 *
 * Ordering and naming are entirely `deriveCanonicalGroups`; nothing is decided
 * twice here.
 *
 * @module groupTree
 */

import type { ZeropsProject } from "./api/project.ts";
import {
  deriveCanonicalGroups,
  type CanonicalGroupsOptions,
  type CanonicalGroup,
  type CanonicalGroupEnvironment,
  type ZeropsGroupPendingMember,
} from "./groups.ts";

/** Anything the client holds that knows which project it is about. */
export interface ZeropsProjectCarrier {
  readonly project: ZeropsProject;
}

export type CanonicalGroupTreeEnvironment<T> = CanonicalGroupEnvironment & {
  readonly item: T | undefined;
};

export interface CanonicalGroupTreeView<T> {
  readonly groups: ReadonlyArray<{
    /** Its members still being created are `group.pending`: the client holds no carrier for them. */
    readonly group: CanonicalGroup;
    readonly environments: ReadonlyArray<CanonicalGroupTreeEnvironment<T>>;
  }>;
  /** Projects with no group tag — every project that predates this feature. */
  readonly ungrouped: ReadonlyArray<T>;
  /** Mates still being created in no group, as `group.pending` is a group's: none until a surface draws them. */
  readonly ungroupedPending: ReadonlyArray<ZeropsGroupPendingMember>;
  /** True when there is nothing but ungrouped projects — the "make your first group" state. */
  readonly empty: boolean;
}

export interface BuildCanonicalGroupTreeOptions<T> extends CanonicalGroupsOptions {
  /**
   * A primary sort key applied to the ungrouped list ahead of the name —
   * lower ranks first. Groups are untouched: a group's own membership
   * already orders by role, and reshuffling groups by an item's rank would
   * fight that. See `listingOrder.ts`'s `rankZeropsCandidateForListing` for
   * the project picker's tiers and why they only move on the user's own
   * action.
   */
  readonly rank?: ((item: T) => number) | undefined;
}

export function buildCanonicalGroupTree<T extends ZeropsProjectCarrier>(
  items: ReadonlyArray<T>,
  options: BuildCanonicalGroupTreeOptions<T>,
): CanonicalGroupTreeView<T> {
  // Last carrier wins for a duplicated project id: two candidates for one
  // project means the newer read, not two rows for the same environment.
  const byProjectId = new Map<string, T>();
  for (const item of items) byProjectId.set(item.project.id, item);

  // Derive from the deduplicated set, not from `items`: two carriers for one
  // project would otherwise become two environments in the same group.
  const tree = deriveCanonicalGroups(
    [...byProjectId.values()].map((item) => item.project),
    options,
  );

  const groups = tree.groups.map((group) => ({
    group,
    environments: group.environments.map((environment) => ({
      ...environment,
      item:
        environment.kind === "managed"
          ? environment.target.kind === "zerops"
            ? byProjectId.get(environment.target.projectId)
            : undefined
          : byProjectId.get(environment.project.id),
    })),
  }));

  const ungroupedItems = tree.ungrouped.flatMap((project) => {
    const item = byProjectId.get(project.id);
    return item === undefined ? [] : [item];
  });
  // `tree.ungrouped` already arrives name-sorted; a `rank` only inserts a
  // primary key ahead of that name order, via a stable sort so ties keep it.
  const ungrouped =
    options.rank === undefined
      ? ungroupedItems
      : [...ungroupedItems].sort((left, right) => options.rank!(left) - options.rank!(right));

  return { groups, ungrouped, ungroupedPending: [], empty: groups.length === 0 };
}

/**
 * The groups and ungrouped projects whose members ever did something, latest first, by group id
 * and by project id: what `inActivityOrder` puts the tree in. A group stands at the latest of its
 * members. `activeAt` answers in wall ms, `undefined` for a member that never did anything. A Mate
 * still being made (`group.pending`, `ungroupedPending`) did something when its making started,
 * until that making failed: a project, or a Mate in none, rises the moment it starts coming up, not
 * once it is up.
 */
export function activityRanking<T extends ZeropsProjectCarrier>(
  view: CanonicalGroupTreeView<T>,
  activeAt: (item: T) => number | undefined,
): ReadonlyArray<string> {
  const moments = new Map<string, number>();
  const note = (id: string, at: number | undefined) => {
    if (at === undefined || Number.isNaN(at)) return;
    const known = moments.get(id);
    if (known === undefined || at > known) moments.set(id, at);
  };
  for (const { group, environments } of view.groups) {
    for (const { item } of environments)
      if (item !== undefined) note(group.groupId, activeAt(item));
    for (const member of group.pending)
      if (member.failed !== true) note(group.groupId, member.startedAt);
  }
  for (const item of view.ungrouped) note(item.project.id, activeAt(item));
  for (const member of view.ungroupedPending)
    if (member.failed !== true) note(member.projectId, member.startedAt);
  return [...moments].sort(([, left], [, right]) => right - left).map(([id]) => id);
}

/**
 * Where `ranking` stands a group or ungrouped project by its id, to sort by: the ones it leaves
 * out all after it, so a stable sort keeps their own order.
 */
export function activityPlaces(ranking: ReadonlyArray<string>): (id: string) => number {
  const places = new Map(ranking.map((id, at) => [id, at]));
  return (id) => places.get(id) ?? ranking.length;
}

/**
 * The tree in *Last activity* order (`ZeropsProjectOrder`'s `activity`): as `ranking` stands them.
 * The ones it leaves out keep the tree's own order, newest first, after them.
 */
export function inActivityOrder<
  T extends ZeropsProjectCarrier,
  V extends CanonicalGroupTreeView<T>,
>(view: V, ranking: ReadonlyArray<string>): V {
  const placeOf = activityPlaces(ranking);
  return {
    ...view,
    groups: [...view.groups].sort(
      (left, right) => placeOf(left.group.groupId) - placeOf(right.group.groupId),
    ),
    ungrouped: [...view.ungrouped].sort(
      (left, right) => placeOf(left.project.id) - placeOf(right.project.id),
    ),
  };
}
