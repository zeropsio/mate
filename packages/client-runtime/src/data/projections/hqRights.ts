/**
 * The `can` records drawn from what HQ says the reader may do (`may`, `projectPress`): one builder
 * per thing HQ's navigation carries a list on. The reader's right alone; what holds a press now is
 * `projectPress`'s own answer. An act HQ did not say, or Zerops has not told it, is left out: unknown,
 * never a local yes.
 *
 * @module data/projections/hqRights
 */
import type { HqDecision, HqOffers } from "@t3tools/shared/hqOffers";
import type { HqProjectMay } from "@t3tools/shared/hqStream";
import { isMateKind } from "@t3tools/shared/zeropsRoles";

import { mayWithin, rightDecision } from "../../zerops/hq/projectPress.ts";
import type { ProjectionReads } from "../store.ts";

/**
 * What HQ last said the reader may do with the organization, kept while HQ is away;
 * `undefined` before its first answer, and from an HQ that sends no list: then, and only then, the
 * web decides from Zerops itself.
 */
export function lastOrganizationMay(
  read: ProjectionReads,
  orgId: string,
): HqProjectMay | undefined {
  const org = read.fact("hqOrganization", orgId);
  // Not known: no list to read, never an empty one.
  if (org.kind !== "known") return undefined;
  return org.value.may;
}

/**
 * A subject's whole list (`mayWithin`). HQ leaves a list out where all of it stands on the
 * organization; `undefined` where it sends none at all.
 */
export const mayOf = (
  org: HqProjectMay | undefined,
  subject: HqProjectMay | undefined,
): HqProjectMay | undefined => mayWithin(subject ?? (org === undefined ? undefined : []), org);

type Said = HqDecision | undefined;

const record = (verbs: Readonly<Record<string, Said>>): HqOffers =>
  Object.fromEntries(
    Object.entries(verbs).flatMap(([verb, said]) => (said === undefined ? [] : [[verb, said]])),
  );

export function organizationRights(org: HqProjectMay): HqOffers {
  const structure = rightDecision(org, "structure");
  return record({
    create_app: rightDecision(org, "create_app"),
    structure,
    rename_app: structure,
    delete_app: structure,
    add_automated_mate: structure,
    origin_remote: structure,
    access: rightDecision(org, "access"),
    hand_over: rightDecision(org, "hand_over"),
  });
}

/** An application's verbs its organization decides alone. */
function structureRights(org: HqProjectMay): Readonly<Record<string, Said>> {
  const structure = rightDecision(org, "structure");
  return {
    structure,
    connect_remote: structure,
    replace_remote_token: structure,
    update_remote_address: structure,
    disconnect_remote: structure,
    add_git_environment: structure,
  };
}

/** `may` is the application's whole list; `putLive`, HQ's own verdict on a first production. */
export function applicationRights(
  org: HqProjectMay,
  may: HqProjectMay,
  putLive: HqDecision | undefined,
): HqOffers {
  const structure = rightDecision(org, "structure");
  const push = rightDecision(may, "push_repo");
  return record({
    add_mate: rightDecision(may, "add_mate"),
    ...structureRights(org),
    // Either right follows a repository: refused only where both are.
    follow_repository:
      structure?.allow === true || push?.allow === true
        ? { allow: true }
        : structure === undefined
          ? undefined
          : push,
    // HQ lists an application only to whoever may read it.
    read_change: { allow: true },
    comment_change: push,
    merge_change: rightDecision(may, "merge_change"),
    add_stage: rightDecision(may, "add_stage"),
    add_production: putLive,
  });
}

/** The verbs of an application whose own list is not read yet: its organization's alone. */
export const applicationRightsBeforeStructure = (
  org: HqProjectMay,
  putLive: HqDecision | undefined,
): HqOffers =>
  record({
    add_mate: rightDecision(mayOf(org, undefined), "add_mate"),
    ...structureRights(org),
    add_production: putLive,
  });

/** A Zerops environment's, from its own project's list. */
export const environmentRights = (may: HqProjectMay | undefined): HqOffers =>
  record({
    keep_deploy_token: rightDecision(may, "keep_deploy_token"),
    redeploy: rightDecision(may, "redeploy"),
    delete_project: rightDecision(may, "delete_project"),
    remove_production: rightDecision(may, "remove_production"),
  });

export const gitEnvironmentRights = (org: HqProjectMay): HqOffers => {
  const structure = rightDecision(org, "structure");
  return record({
    keep_deploy_token: { allow: false, reason: "unknown_kind" },
    remove_git_environment: structure,
    redeploy: structure,
  });
};

/**
 * A placed project's, by its kind there. Finishing an environment and setting a Mate up have no act
 * of HQ's list: `web`, the web's own record, says those two.
 */
export function placementRights(
  may: HqProjectMay | undefined,
  kind: string,
  web: HqOffers | undefined,
): HqOffers {
  return record({
    ...(isMateKind(kind)
      ? {
          observe_mate: rightDecision(may, "observe_mate"),
          edit_mate_record: rightDecision(may, "edit_mate_record"),
          detach: rightDecision(may, "detach"),
        }
      : {}),
    ...(kind === "plain" ? { delete_project: rightDecision(may, "delete_project") } : {}),
    set_up: web?.set_up,
    finish: web?.finish,
  });
}
