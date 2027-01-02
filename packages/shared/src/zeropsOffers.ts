/**
 * What the web itself reads of a person's rights, where HQ's list (`may`) does not say it: the
 * organization's verbs before HQ's first answer, setting a Mate up, finishing an environment, and
 * making the record of a project HQ holds no row for. Each is decided by the verb rule
 * (`zeropsPermissions.ts`) over the person's live Zerops facts; HQ decides each write again.
 *
 * Pure.
 *
 * @module zeropsOffers
 */
import type { HqOffers } from "./hqOffers.ts";
import {
  attachPermission,
  createAppPermission,
  mateRecordPermission,
  setUpMatePermission,
  structurePermission,
  type PermissionFacts,
} from "./zeropsPermissions.ts";
import { isMateKind } from "./zeropsRoles.ts";

/**
 * The organization's verbs: making an application, and its structure — renaming, deleting one,
 * setting the key automated Mates run on (`add_automated_mate`), making its GitHub app for a
 * repository's origin (`origin_remote`). Stopping a task is the task's own rule
 * (`stopTaskPermission`), never the organization's.
 */
export function organizationOffers(facts: PermissionFacts): HqOffers {
  const structure = structurePermission(facts);
  return {
    create_app: createAppPermission(facts),
    structure,
    rename_app: structure,
    delete_app: structure,
    add_automated_mate: structure,
    origin_remote: structure,
    access: structure,
    hand_over: structure,
  };
}

/**
 * What HQ's list has no act for on a placed project, so the web says it: setting a Mate up, and
 * finishing an environment, its attach where it is held.
 */
export function placementOffers(
  facts: PermissionFacts,
  placement: { readonly projectId: string; readonly kind: string },
  projectIds: ReadonlyArray<string>,
): HqOffers {
  const { projectId, kind } = placement;
  const tier = kind === "devstage" ? "stage" : kind;
  return {
    ...(isMateKind(kind)
      ? { set_up: setUpMatePermission(facts, projectId, projectIds, kind) }
      : {}),
    ...(tier === "stage" || tier === "production"
      ? {
          finish: attachPermission(facts, {
            projectId,
            projectIds,
            kind: tier,
            held: kind,
            slotTaken: true,
          }),
        }
      : {}),
  };
}

/** A placeable project, one HQ holds no row for: whether the person may make its Mate's record. */
export const placeableOffers = (facts: PermissionFacts, projectId: string): HqOffers => ({
  create_mate_record: mateRecordPermission(facts, projectId, { create: true, held: "none" }),
});
