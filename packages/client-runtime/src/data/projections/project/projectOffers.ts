/**
 * What the reader may do on an application's page, as HQ's `can` says it: the application's own
 * offers and the organization's, read once (`applicationOffersOf`, `organizationOfferStates`) and named
 * here for the page's presses. The one home of `project.offers`.
 *
 * @module data/projections/project/projectOffers
 */
import { hqOffer, type HqOffers } from "@t3tools/shared/hqOffers";

import { mayWithin, projectPress, type ProjectPress } from "../../../zerops/hq/projectPress.ts";
import { currentScope, organizationMay } from "../projectPress.ts";
import { environmentOffersOf } from "../../../zerops/addEnvironment.ts";
import { hqStructuresScope, knownStructure } from "../../families/hqNavigation.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { applicationOffersOf } from "../hqNavigation.ts";
import { organizationOfferStates } from "../permissionFacts.ts";
import { releasesNow } from "../placeOperations.ts";
import { releaseOfProject } from "./projectRelease.ts";

export interface ProjectOffersRead {
  /** HQ's offers on the application; `undefined` until HQ said them. */
  readonly app: HqOffers | undefined;
  /** The organization's offers (rename, delete, structure); `undefined` while undecided. */
  readonly org: HqOffers | undefined;
  /** View: Add a Stage (`addStagePress`). */
  readonly addStage: ProjectPress;
  /** View: the reader decides who reaches the project (the organization's `access`). */
  readonly editAccess: boolean | undefined;
  /** View: the project's rename, which General draws. */
  readonly rename: ProjectPress;
  /** View: the project's deletion, which General draws. */
  readonly remove: ProjectPress;
  /** View: the reader may change nothing on the project and may not release it. */
  readonly readOnly: boolean;
}

/**
 * Add a Stage: HQ's answer for a Stage in Zerops (`add_stage`), or offered where only a Stage
 * delivered to Git is the reader's.
 */
export function addStagePress(
  subject: Parameters<typeof projectPress>[0],
  app: HqOffers | undefined,
): ProjectPress {
  const zerops = projectPress(subject, "add_stage");
  const git = environmentOffersOf(app)?.git === true;
  return zerops.kind === "absent" && git ? { kind: "offered" } : zerops;
}

/**
 * The project's own presses and whether the reader only reads it: neither ever theirs, no
 * release HQ's gate lets them make, and every verb on the application refused.
 */
export function projectAccess(
  app: HqOffers | undefined,
  subject: Parameters<typeof projectPress>[0],
  mayRelease: boolean,
): {
  readonly rename: ProjectPress;
  readonly remove: ProjectPress;
  readonly readOnly: boolean;
} {
  const rename = projectPress(subject, "app_rename");
  const remove = projectPress(subject, "app_deletion");
  return {
    rename,
    remove,
    readOnly:
      rename.kind === "absent" &&
      remove.kind === "absent" &&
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
    const organization = read.derived(organizationOfferStates, orgId);
    const structure = knownStructure(read, appId);
    const subject =
      structure !== undefined && currentScope(read, hqStructuresScope(orgId))
        ? { may: mayWithin(structure.may, organizationMay(read, orgId)) }
        : undefined;
    const org = organization.kind === "known" ? organization.can : undefined;
    const app = read.fact("hqApp", appId);
    const can =
      app.kind === "known"
        ? applicationOffersOf(read, orgId, structure, releasesNow(read, appId)?.putLive)
        : undefined;
    const release = read.derived(releaseOfProject, { orgId, appId });
    return {
      ...projectAccess(
        can,
        subject,
        release.offered || release.putLive || release.keyless === true,
      ),
      app: can,
      org,
      addStage: addStagePress(subject, can),
      editAccess: org?.access?.allow,
    };
  },
  equals: sameValue,
  /** What the page draws before an account or an organization is in view. */
} satisfies Projection<{ readonly orgId: string; readonly appId: string }, ProjectOffersRead>;
