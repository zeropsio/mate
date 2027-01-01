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
  appPermission,
  attachPermission,
  changePermission,
  createAppPermission,
  deleteProjectPermission,
  deployPermission,
  detachPermission,
  madeByReader,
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
    access: structure,
    hand_over: structure,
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
  /** HQ's verdict on this reader starting Put live (navigation's `putLive`), where it sent one. */
  readonly putLive?: HqDecision | undefined;
  /** HQ lists it to this reader, by its see-an-application rule (`madeByReader`). */
  readonly listed?: boolean | undefined;
}

/**
 * Adding a Stage the person makes: an application holds any number, each its own Zerops project
 * (mate-hq `spec/structure.md` Stage), so one already there takes no place from another.
 */
function newStageOffer(facts: PermissionFacts, app: ApplicationFacts): HqDecision {
  const creator = createAppPermission(facts);
  if (!creator.allow) return creator;
  return attachPermission(facts, {
    projectId: null,
    projectIds: app.placements.map((row) => row.projectId),
    kind: "stage",
    held: "none",
    slotTaken: false,
  });
}

/** The application's verbs that HQ admits by `structure`. */
const structureOffers = (structure: HqDecision): HqOffers => ({
  structure,
  connect_remote: structure,
  replace_remote_token: structure,
  update_remote_address: structure,
  disconnect_remote: structure,
  add_git_environment: structure,
});

/** HQ's verdict on this reader's Put live, the one way a production is made; absent where HQ sends none. */
const putLiveOffer = (app: Pick<ApplicationFacts, "putLive">): HqOffers =>
  app.putLive === undefined ? {} : { add_production: app.putLive };

/**
 * An application's verbs: its Mates, structure and remotes, changes and environments. Releasing
 * is HQ's own answer, its navigation `releaseOffer.gate` (`projectRelease`).
 */
export function applicationOffers(facts: PermissionFacts, app: ApplicationFacts): HqOffers {
  const structure = structurePermission(facts);
  const creator = madeByReader(facts, app);
  return {
    add_mate: addMatePermission(facts, app.projectIds, creator),
    ...structureOffers(structure),
    // HQ still refuses a member a repository it can't tell they may read (`origin_needs_admin`).
    follow_repository: structure.allow
      ? structure
      : appPermission(facts, "push_repo", app.projectIds, creator),
    read_change: changePermission(facts, "read_change", app.projectIds, null, creator),
    comment_change: changePermission(facts, "comment_change", app.projectIds, null, creator),
    merge_change: changePermission(facts, "merge_change", app.projectIds, app.mergers, creator),
    add_stage: newStageOffer(facts, app),
    ...putLiveOffer(app),
  };
}

/**
 * The application's verbs that wait for none of its projects: those the organization role decides
 * alone, and HQ's Put live verdict. `add_mate` is absent where only a project could show that
 * the reader sees the application.
 */
export function applicationOffersBeforeProjects(
  facts: PermissionFacts,
  app: Pick<ApplicationFacts, "putLive">,
): HqOffers {
  const structure = structurePermission(facts);
  const creator = createAppPermission(facts);
  const addMate = creator.allow ? addMatePermission(facts, []) : creator;
  return {
    ...(!addMate.allow && addMate.reason === "app_not_seen" ? {} : { add_mate: addMate }),
    ...structureOffers(structure),
    ...putLiveOffer(app),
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

/** What a Mate's own project decides alone, whatever else its application holds. */
export const mateProjectOffers = (
  facts: PermissionFacts,
  projectId: string,
  kind: string,
): HqOffers => ({
  observe_mate: operateMatePermission(facts, projectId),
  edit_mate_record: mateRecordPermission(facts, projectId, { create: false, held: kind }),
  detach: detachPermission(facts, projectId, kind),
});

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
        ...mateProjectOffers(facts, projectId, kind),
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
