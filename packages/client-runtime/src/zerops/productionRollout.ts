/**
 * Where an application's newest release stands in its Production, by HQ's one word on it in each
 * production environment (`ReleaseRollout.state`). Every reader of whether a release is on its
 * way, went live, failed or was refused reads it here: the place door's `productionRollout`, the
 * flow's in-flight and stalled release, the store's acceptance of a release.
 *
 * @module zerops/productionRollout
 */
import type { ReleaseRollout, ReleaseRolloutState } from "@t3tools/shared/hqRelease";

/** One release's standing across the productions that name it. */
export interface ProductionRollout {
  readonly tag: string;
  /**
   * HQ's word, joined over productions: on its way (`rolling`, else `planned`) while any one is;
   * `live` where every one is; `refused` where HQ refused each that is not; else `failed` — also
   * a failed deploy followed by a refused attempt.
   */
  readonly state: ReleaseRolloutState;
  /** The Zerops user who approved it, as HQ names them. */
  readonly requestedBy: string | undefined;
  /** Its rollout in each production that names it. */
  readonly rollouts: ReadonlyArray<ReleaseRollout>;
}

/** Whether HQ still moves the release: planned or rolling (mate-hq `RolloutState.Open`). */
export const rolloutOpen = (state: ReleaseRolloutState): boolean =>
  state === "planned" || state === "rolling";

/**
 * The standing of `tag` — by default the release the first production names — over each
 * production's rollout; `undefined` where none names it, or where an HQ says nothing of its
 * state: what HQ has not said is never on its way, live nor failed.
 */
export function productionRolloutOf(
  rollouts: ReadonlyArray<ReleaseRollout | null | undefined>,
  tag?: string,
): ProductionRollout | undefined {
  const named = tag ?? rollouts.find((rollout) => rollout != null)?.tag;
  const its = rollouts.filter(
    (rollout): rollout is ReleaseRollout => rollout != null && rollout.tag === named,
  );
  if (named === undefined || its.length === 0) return undefined;
  const states: Array<ReleaseRolloutState> = [];
  for (const rollout of its) {
    if (rollout.state === undefined) return undefined;
    states.push(rollout.state);
  }
  return {
    tag: named,
    state: joined(states),
    requestedBy: its.find((rollout) => rollout.requestedBy !== undefined)?.requestedBy,
    rollouts: its,
  };
}

function joined(states: ReadonlyArray<ReleaseRolloutState>): ReleaseRolloutState {
  if (states.includes("rolling")) return "rolling";
  if (states.includes("planned")) return "planned";
  if (states.every((state) => state === "live")) return "live";
  if (states.every((state) => state === "live" || state === "refused")) return "refused";
  return "failed";
}
