/**
 * What a project's own page says of its projects from Zerops alone, asked the moment HQ names them:
 * each one's own row, whose grants its people are drawn from, and what it spent. Asked by the parts
 * that draw them, both waited for the page's first drawing, and the people for the organization's
 * whole list besides.
 *
 * @module data/projections/project/projectPageAhead
 */
import { ROUTE_PROJECT } from "../../families/project.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import type { HqAppKey } from "../hqAppDetail.ts";
import { placedInApplication } from "../hqNavigation.ts";

const placedIds = (read: ProjectionReads, { orgId, appId }: HqAppKey) =>
  placedInApplication(read, orgId, appId).map(({ projectId }) => projectId);

/** The projects HQ places in the application, their own rows and spend held while it is read. */
export const readAheadOfProject: Projection<HqAppKey, ReadonlyArray<string>> = {
  name: "projectPageAhead",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: placedIds,
  equals: sameValue,
  demand: (read, key) =>
    placedIds(read, key).flatMap((ownerId) => [
      { family: "project" as const, listing: ROUTE_PROJECT, ownerId },
      { family: "projectSpend" as const, ownerId },
    ]),
};
