/**
 * What the reader may do on an application's page, as HQ's `can` says it: the application's own
 * offers and the organization's, decided once (`applicationCan`, `organizationOffers`) and named
 * here for the page's presses. The one home of `project.offers`.
 *
 * @module data/projections/project/projectOffers
 */
import { hqOffer, type HqOffers } from "@t3tools/shared/hqOffers";
import { organizationOffers } from "@t3tools/shared/zeropsOffers";

import { environmentOffersOf } from "../../../zerops/addEnvironment.ts";
import { placementsScope, type PlacementValue } from "../../families/hqNavigation.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { applicationCan, applicationPlacements } from "../hqNavigation.ts";
import { applicationFacts, decided, livePermissionFacts } from "../permissionFacts.ts";

export interface ProjectOffersRead {
  /** HQ's offers on the application; `undefined` until the reader's Zerops read decides them. */
  readonly app: HqOffers | undefined;
  /** The organization's offers (rename, delete, structure); `undefined` while undecided. */
  readonly org: HqOffers | undefined;
  /** View: Put it live is offered (`add_production`, or a production delivered to Git). */
  readonly putLive: boolean;
  /** View: the reader decides who reaches the project (the organization's `structure`). */
  readonly editAccess: boolean | undefined;
}

const UNREAD: ProjectOffersRead = {
  app: undefined,
  org: undefined,
  putLive: false,
  editAccess: undefined,
};

/**
 * Facts `project.offers` · What may the reader do on this application's page? · Demand: the
 * project page (key: the organization and the application).
 */
export const projectOffers = {
  name: "projectOffers",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => {
    const facts = livePermissionFacts(read, orgId);
    const organization = read.fact("hqOrganization", orgId);
    const org = organization.kind === "known" ? decided(facts, [], organizationOffers) : undefined;
    const app = read.fact("hqApp", appId);
    let can: HqOffers | undefined;
    if (app.kind === "known") {
      const placements = new Map<string, PlacementValue>(
        read.members(placementsScope(orgId)).ids.flatMap((id) => {
          const placement = read.fact("placement", id);
          return placement.kind === "known" ? [[id, placement.value] as const] : [];
        }),
      );
      const projects = applicationPlacements(appId, app.value, placements);
      can = applicationCan(facts, applicationFacts(app.value, projects));
    }
    return {
      app: can,
      org,
      putLive: environmentOffersOf(can)?.production === true,
      editAccess: org === undefined ? undefined : hqOffer(org, "structure").kind === "allowed",
    };
  },
  equals: sameValue,
  /** What the page draws before an account or an organization is in view. */
  unread: UNREAD,
} satisfies Projection<{ readonly orgId: string; readonly appId: string }, ProjectOffersRead> & {
  readonly unread: ProjectOffersRead;
};
