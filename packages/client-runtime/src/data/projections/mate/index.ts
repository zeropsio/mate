/**
 * A Mate's door: the one module a surface imports for an answer about one Mate or an
 * application's Mates. Each export answers one question by its key and reads its own inputs; what
 * it is made of stays in this directory.
 *
 * @module data/projections/mate
 */
import { placementsScope, type PlacementValue } from "../../families/hqNavigation.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { hqMateOverview, hqMatePresence } from "../hqMates.ts";
import type { MateProjectKey } from "../mateAttention.ts";
import { mateSignersOf } from "../mateSignIn.ts";
import { menuTree, type MenuMate } from "../menuTree.ts";
import { mateAwake, zeropsContainerOf } from "./mateUp.ts";
import { projectMatesOf } from "./projectMates.ts";

/** What a Mates row says of one placed Mate besides its line. */
export interface MateRowFacts {
  /**
   * `mate.connection`: it is up — its container runs as Zerops lists it, or HQ holds one of its
   * links open — so a reload or an HQ outage never draws a running Mate asleep on one screen and
   * awake on another.
   */
  readonly up: boolean;
  /** `mate.serverVersion` on a row: the server version HQ last heard from it. */
  readonly version: string | undefined;
  /** `mate.state` is `update_failed`: the last automatic update named a version it failed to start. */
  readonly updateFailed: boolean;
}

/** A Mate HQ places nowhere for the reader, or not yet read: up only by Zerops' word. */
const unplaced = (up: boolean): MateRowFacts => ({ up, version: undefined, updateFailed: false });

/**
 * Facts: `mate.connection`, `mate.serverVersion`, `mate.state`'s failed update. Question: is this
 * Mate up, which version did HQ last hear, did its automatic update fail? Demand: navigation and
 * the organization's Zerops listing.
 */
export const mateRow: Projection<MateProjectKey, MateRowFacts> = {
  name: "mateRow",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  derive: (read, key) => {
    const container = zeropsContainerOf(read, key.projectId);
    if (!read.members(placementsScope(key.orgId)).ids.includes(key.projectId))
      return unplaced(mateAwake(container, false));
    const placement = read.fact("placement", key.projectId);
    if (placement.kind !== "known") return unplaced(mateAwake(container, false));
    return {
      up: mateAwake(container, hqMatePresence.derive(read, key)?.online === true),
      version: hqMateOverview.derive(read, key)?.identity?.serverVersion,
      updateFailed: placement.value.mate?.state === "update_failed",
    };
  },
  equals: sameValue,
};

/** One of a project's Mates as HQ lists it, a Mate still being made included. */
export interface ProjectMate extends MenuMate {
  /** `mate.automated`: HQ's mark on a placed Mate, its birth's plan while it is being made. */
  readonly automated: boolean;
}

export interface ProjectMatesKey {
  readonly orgId: string;
  /** HQ's application id. */
  readonly groupId: string;
}

/**
 * Facts: `project.mates`, `mate.automated`. Question: which Mates does this application have, in
 * HQ's order, and which are automated? None while HQ's list is unread, and an empty list for an
 * application HQ lists but draws no group for. Demand: navigation.
 */
export const projectMates: Projection<ProjectMatesKey, ReadonlyArray<ProjectMate> | undefined> = {
  name: "projectMates",
  keyOf: ({ orgId, groupId }) => `${orgId}/${groupId}`,
  derive: (read, { orgId, groupId }) => projectMatesOf(menuTree.derive(read, orgId), groupId),
  equals: sameValue,
};

/**
 * Facts: `mate.signIn`'s signers. Question: who signs each of this Mate's logins in now, as HQ
 * says it (`signedInNow`)? None while unread. Demand: navigation.
 */
export const mateSigners: Projection<MateProjectKey, PlacementValue["signedInNow"] | undefined> = {
  name: "mateSigners",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  equals: sameValue,
  derive: mateSignersOf,
};
