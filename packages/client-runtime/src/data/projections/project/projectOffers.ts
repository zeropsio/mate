/**
 * What the reader may do on an application's page, as HQ's `can` says it: the application's own
 * offers and the organization's, decided once (`applicationCan`, `organizationOffers`) and named
 * here for the page's presses. The one home of `project.offers`.
 *
 * @module data/projections/project/projectOffers
 */
import { hqOffer, type HqOffers } from "@t3tools/shared/hqOffers";

import { environmentOffersOf } from "../../../zerops/addEnvironment.ts";
import {
  knownStructure,
  placementsScope,
  type PlacementValue,
  knownAppDeploys,
} from "../../families/hqNavigation.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { applicationCan, applicationPlacements } from "../hqNavigation.ts";
import {
  applicationFacts,
  livePermissionFacts,
  organizationOfferStates,
} from "../permissionFacts.ts";
import { releasesNow } from "../placeOperations.ts";
import { releaseOfProject } from "./projectRelease.ts";

export interface ProjectOffersRead {
  /** HQ's offers on the application; `undefined` until the reader's Zerops read decides them. */
  readonly app: HqOffers | undefined;
  /** The organization's offers (rename, delete, structure); `undefined` while undecided. */
  readonly org: HqOffers | undefined;
  /** View: Add a Stage is offered (`add_stage`, or a Stage delivered to Git). */
  readonly addStage: boolean;
  /** View: the reader decides who reaches the project (the organization's `structure`). */
  readonly editAccess: boolean | undefined;
  /** View: the project's own actions the organization offers the reader, which General draws. */
  readonly actions: ReadonlyArray<ProjectAction>;
  /** View: the reader may change nothing on the project and may not release it. */
  readonly readOnly: boolean;
}

/** The project's own actions, which its General tab offers. */
export type ProjectAction = "rename" | "delete";

const PROJECT_ACTIONS = [
  { id: "rename", verb: "rename_app" },
  { id: "delete", verb: "delete_app" },
] as const;

/**
 * The project's own actions and whether the reader only reads it: no action of its own, no
 * release HQ's gate lets them make, and every verb on the application refused.
 */
export function projectAccess(
  app: HqOffers | undefined,
  org: HqOffers | undefined,
  mayRelease: boolean,
): { readonly actions: ReadonlyArray<ProjectAction>; readonly readOnly: boolean } {
  const actions = PROJECT_ACTIONS.filter(({ verb }) => hqOffer(org, verb).kind === "allowed").map(
    ({ id }) => id,
  );
  return {
    actions,
    readOnly:
      actions.length === 0 &&
      !mayRelease &&
      (["structure", "comment_change", "add_mate"] as const).every(
        (verb) => hqOffer(app, verb).kind === "refused",
      ),
  };
}

/**
 * Facts `project.offers` · What may the reader do on this application's page? · Demand: the
 * project page (key: the organization and the application).
 */
export const offersOfProject = {
  name: "projectOffers",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => {
    const facts = livePermissionFacts(read, orgId);
    const organization = read.derived(organizationOfferStates, orgId);
    const org = organization.kind === "known" ? organization.can : undefined;
    const app = read.fact("hqApp", appId);
    let can: HqOffers | undefined;
    if (app.kind === "known") {
      const placements = new Map<string, PlacementValue>(
        read.members(placementsScope(orgId)).ids.flatMap((id) => {
          const placement = read.fact("placement", id);
          return placement.kind === "known" ? [[id, placement.value] as const] : [];
        }),
      );
      const structure = knownStructure(read, appId);
      const projects = applicationPlacements(appId, structure, placements);
      can = applicationCan(
        facts,
        structure,
        applicationFacts(
          knownAppDeploys(read, appId),
          structure,
          projects,
          releasesNow(read, appId),
        ),
      );
    }
    const release = read.derived(releaseOfProject, { orgId, appId });
    return {
      ...projectAccess(can, org, release.known && !release.refused),
      app: can,
      org,
      addStage: environmentOffersOf(can)?.stage === true,
      editAccess: org === undefined ? undefined : hqOffer(org, "structure").kind === "allowed",
    };
  },
  equals: sameValue,
  /** What the page draws before an account or an organization is in view. */
} satisfies Projection<{ readonly orgId: string; readonly appId: string }, ProjectOffersRead>;
