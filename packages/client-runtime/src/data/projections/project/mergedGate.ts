/**
 * The Merged gate's state for an application (docs/architecture/project-board.md §3.9), from HQ's
 * release offer (`projectRelease`) and its Work answer (`appWork`); `mergedGateOf` decides it.
 *
 * @module data/projections/project/mergedGate
 */
import { mergedGateOf, type MergedGateState } from "../../../zerops/work/mergedGate.ts";
import type { Projection } from "../../store.ts";
import { appWork } from "../appWork.ts";
import { sameValue } from "../equal.ts";
import { zeropsPeople, zeropsViewerId } from "../zeropsPeople.ts";
import { offersOfProject } from "./projectOffers.ts";
import { releaseOfProject } from "./projectRelease.ts";

/**
 * `project.release`, `work.release`, `project.offers`, `zeropsPeople` · HQ's release offer for
 * the reader, the application's Work answer, whether the reader develops in it (its `merge_change`
 * offer, refused at most by the limit on who merges) and who people are · the Merged gate's one
 * state, drawn by `mergedGateView`. Holds the application's Work while drawn.
 */
export const gateOfMerged: Projection<
  { readonly orgId: string; readonly appId: string },
  MergedGateState
> = {
  name: "mergedGate",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, key) => {
    const merge = read.derived(offersOfProject, key).app?.["merge_change"];
    const people = zeropsPeople(read, key.orgId);
    return mergedGateOf(read.derived(releaseOfProject, key), read.derived(appWork, key).answer, {
      id: zeropsViewerId(read, key.orgId),
      nameOf: (userId) => people.get(userId)?.called,
      develops: merge !== undefined && (merge.allow || merge.reason === "not_app_merger"),
    });
  },
  equals: sameValue,
  demand: (_read, { appId }) => [{ family: "hqAppWork", ownerId: appId }],
};
