/**
 * The `can` records the client draws HQ's verbs from (`hqOffers.ts`), one builder per thing HQ's
 * structure streams — the organization, an application, an environment, a placed project, a
 * project held nowhere — each decided by the verb rule (`zeropsPermissions.ts`) over the person's
 * live Zerops facts. HQ decides each write again on the person's fresh read.
 *
 * Pure.
 *
 * @module zeropsOffers
 */
import type { HqDecision, HqOffers } from "./hqOffers.ts";
import {
  addMatePermission,
  attachPermission,
  changePermission,
  createAppPermission,
  deleteProjectPermission,
  deployPermission,
  detachPermission,
  mateRecordPermission,
  operateMatePermission,
  setUpMatePermission,
  structurePermission,
  type MergeLimit,
  type PermissionFacts,
  type ReleaseProduction,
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
  };
}

/** An application as the offers read it: its projects, its production and its places. */
export interface ApplicationFacts {
  readonly projectIds: ReadonlyArray<string>;
  readonly production: ReleaseProduction;
  /** Its placement rows, each by its kind there. */
  readonly placements: ReadonlyArray<{ readonly projectId: string; readonly kind: string }>;
  /** Who merges its changes, where it limits that; absent: whoever may push. */
  readonly mergers?: MergeLimit | null | undefined;
  /** HQ's verdict on this reader starting Put it live (navigation's `putLive`), where it sent one. */
  readonly putLive?: HqDecision | undefined;
}

/** Whether a tier's place is taken: by a project Zerops lists, or a production delivered to Git. */
function slotTaken(facts: PermissionFacts, tier: string, app: ApplicationFacts): boolean {
  if (tier === "production" && app.production?.kind === "git") return true;
  return app.placements.some(
    (row) =>
      (tier === "production"
        ? row.kind === "production"
        : row.kind === "stage" || row.kind === "devstage") &&
      facts.project(row.projectId) !== undefined,
  );
}

/**
 * Adding a tier environment the person makes: only an empty place is offered. A production is
 * made by Put it live, so where HQ sends its verdict on this reader's start (`putLive`) the offer
 * is that verdict, never a second one: a person HQ would refuse reads who can put it live.
 */
function newEnvironmentOffer(
  facts: PermissionFacts,
  tier: "stage" | "production",
  app: ApplicationFacts,
): HqDecision {
  const taken = slotTaken(facts, tier, app);
  if (tier === "production" && app.putLive !== undefined && !taken) return app.putLive;
  const creator = createAppPermission(facts);
  if (!creator.allow) return creator;
  const decision = attachPermission(facts, {
    projectId: null,
    projectIds: app.placements.map((row) => row.projectId),
    kind: tier,
    held: "none",
    slotTaken: taken,
  });
  return decision.allow && taken ? { allow: false, reason: "slot_taken" } : decision;
}

/**
 * An application's verbs: its Mates, structure and remotes, changes and environments. Releasing
 * is HQ's own answer, its navigation `releaseOffer.gate` (`projectRelease`).
 */
export function applicationOffers(facts: PermissionFacts, app: ApplicationFacts): HqOffers {
  const structure = structurePermission(facts);
  return {
    add_mate: addMatePermission(facts, app.projectIds),
    structure,
    connect_remote: structure,
    replace_remote_token: structure,
    update_remote_address: structure,
    disconnect_remote: structure,
    read_change: changePermission(facts, "read_change", app.projectIds),
    comment_change: changePermission(facts, "comment_change", app.projectIds),
    merge_change: changePermission(facts, "merge_change", app.projectIds, app.mergers),
    add_stage: newEnvironmentOffer(facts, "stage", app),
    add_production: newEnvironmentOffer(facts, "production", app),
    add_git_environment: structure,
  };
}

/**
 * A Zerops environment's verbs: its deploy token and deploys, its project's deletion with its
 * application (`delete_project`, an admin of that project), and — a production's — its removal,
 * which takes the role that could make its replacement. A production's deploy asked again is held
 * by its application's limit on who merges, as a release is; a stage's never.
 */
export function environmentOffers(
  facts: PermissionFacts,
  environment: { readonly projectId: string; readonly tier: "stage" | "production" },
  app: Pick<ApplicationFacts, "projectIds" | "mergers">,
): HqOffers {
  const offers = {
    keep_deploy_token: deployPermission(facts, "keep_deploy_token", environment.projectId),
    redeploy: deployPermission(
      facts,
      "redeploy",
      environment.projectId,
      environment.tier === "production" ? app.mergers : undefined,
    ),
    delete_project: deleteProjectPermission(facts, environment.projectId),
  };
  if (environment.tier !== "production") return offers;
  const creates = createAppPermission(facts);
  return {
    ...offers,
    remove_production: creates.allow
      ? attachPermission(facts, {
          projectId: null,
          projectIds: app.projectIds,
          kind: "production",
          held: "none",
          slotTaken: false,
        })
      : creates,
  };
}

/** A Git environment's verbs: the structure's; it keeps no deploy token. */
export function gitEnvironmentOffers(facts: PermissionFacts): HqOffers {
  const structure = structurePermission(facts);
  return {
    keep_deploy_token: { allow: false, reason: "unknown_kind" },
    remove_git_environment: structure,
    redeploy: structure,
  };
}

/**
 * A placed project's verbs, by its kind there: a Mate's operating, record and detaching; an
 * environment's finishing (`finish`, its attach where it is held); a plain project's deletion.
 * None for any other kind.
 */
export function placementOffers(
  facts: PermissionFacts,
  placement: { readonly projectId: string; readonly kind: string },
  app: Pick<ApplicationFacts, "projectIds">,
): HqOffers | undefined {
  const { projectId, kind } = placement;
  if (kind === "plain") return { delete_project: deleteProjectPermission(facts, projectId) };
  const mate: HqOffers = isMateKind(kind)
    ? {
        observe_mate: operateMatePermission(facts, projectId),
        edit_mate_record: mateRecordPermission(facts, projectId, { create: false, held: kind }),
        detach: detachPermission(facts, projectId, kind),
        set_up: setUpMatePermission(facts, projectId, app.projectIds, kind),
      }
    : {};
  const tier = kind === "devstage" ? "stage" : kind;
  const environment: HqOffers =
    tier === "stage" || tier === "production"
      ? {
          finish: attachPermission(facts, {
            projectId,
            projectIds: app.projectIds,
            kind: tier,
            held: kind,
            slotTaken: true,
          }),
        }
      : {};
  const offers: HqOffers = { ...mate, ...environment };
  return Object.keys(offers).length === 0 ? undefined : offers;
}

/** A placeable project, one HQ holds no row for: whether the person may make its Mate's record. */
export const placeableOffers = (facts: PermissionFacts, projectId: string): HqOffers => ({
  create_mate_record: mateRecordPermission(facts, projectId, { create: true, held: "none" }),
});
