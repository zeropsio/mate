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
import { releaseOfProject } from "./projectRelease.ts";

/**
 * `project.release`, `work.release`, `zeropsPeople` · HQ's release offer for the reader, the
 * application's Work answer and who people are · the Merged gate's one state, drawn by
 * `mergedGateView`. Holds the application's Work, and what the offer reads, while drawn.
 */
export const gateOfMerged: Projection<
  { readonly orgId: string; readonly appId: string },
  MergedGateState
> = {
  name: "mergedGate",
  keyOf: ({ orgId, appId }) => JSON.stringify([orgId, appId]),
  derive: (read, key) => {
    const people = zeropsPeople(read, key.orgId);
    const work = read.derived(appWork, key);
    return mergedGateOf(
      read.derived(releaseOfProject, key),
      work.answer ?? (work.unavailable ? undefined : "reading"),
      {
        id: zeropsViewerId(read, key.orgId),
        nameOf: (userId) => people.get(userId)?.called,
        pictureOf: (userId) => people.get(userId)?.avatarUrl,
      },
    );
  },
  equals: sameValue,
  demand: (read, key) => [
    { family: "hqAppWork", ownerId: key.appId },
    ...releaseOfProject.demand(read, key),
  ],
};
