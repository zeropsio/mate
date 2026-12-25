/**
 * What a project's own page says of its projects from Zerops alone, asked the moment HQ names them:
 * each one's own row, whose grants its people are drawn from, and what it spent; and, for the same
 * cost, HQ's report of its tokens, with the spend of the projects deleted there, which only that
 * report names. Asked by the parts that draw them, all waited for the page's first drawing, and the
 * people for the organization's whole list besides.
 *
 * @module data/projections/project/projectPageAhead
 */
import { agentUsageId, agentUsageOwner } from "../../families/agentUsage.ts";
import { ROUTE_PROJECT } from "../../families/project.ts";
import { dayIn } from "../../families/projectSpend.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import type { HqAppKey } from "../hqAppDetail.ts";
import { placedInApplication } from "../hqNavigation.ts";
import { tokenSpendQuery } from "../projectSpend.ts";

/** The application, and when and where its page was opened: the days its cost says end there. */
export interface ProjectPageKey extends HqAppKey {
  readonly openedAt: number;
  readonly timeZone: string;
}

/** The owner the page's cost asks HQ's token report by. */
const tokensOf = ({ appId, openedAt, timeZone }: ProjectPageKey): string =>
  agentUsageOwner(tokenSpendQuery(appId, dayIn(openedAt, timeZone), timeZone));

const placedIds = (read: ProjectionReads, { orgId, appId }: HqAppKey) =>
  placedInApplication(read, orgId, appId).map(({ projectId }) => projectId);

/** The projects HQ places in the application, their own rows and its cost held while it is read. */
export const readAheadOfProject: Projection<ProjectPageKey, ReadonlyArray<string>> = {
  name: "projectPageAhead",
  keyOf: (key) => `${key.orgId}/${tokensOf(key)}`,
  derive: placedIds,
  equals: sameValue,
  demand: (read, key) => {
    const placed = placedIds(read, key);
    if (placed.length === 0) return [];
    const tokens = tokensOf(key);
    const report = read.fact("agentUsage", agentUsageId(key.orgId, tokens));
    // Only the report names the projects deleted since: their spend is asked as it comes.
    const ended = report.kind === "known" ? report.value.ended : undefined;
    return [
      { family: "agentUsage" as const, ownerId: tokens },
      ...placed.map((ownerId) => ({
        family: "project" as const,
        listing: ROUTE_PROJECT,
        ownerId,
      })),
      ...[...new Set([...placed, ...(ended ?? []).map(({ projectId }) => projectId)])].map(
        (ownerId) => ({
          family: "projectSpend" as const,
          ownerId,
        }),
      ),
    ];
  },
};
