/**
 * Everybody's grants on each of some projects (`userRoles`), as the project's own row names them
 * (`families/project.ts`): read only while a screen draws them (`demand`), since a listing row
 * names at most the viewer's.
 * Retained grants stay visible while the row is read again; `status` says whether a read is under
 * way, answered or failed — never the absence of grants. An own row read before Zerops took up the
 * projects' changes may lack one, so none is ready until the projects' own scope is live.
 *
 * @module data/projections/projectGrants
 */
import { detailScopeOf, type DetailDemand } from "../demand.ts";
import { projectsScope, ROUTE_PROJECT, type ProjectValue } from "../families/project.ts";
import type { StreamKey } from "../model.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";

export interface ProjectGrantsRead {
  /**
   * Everybody's grants as the own row last named them, before one did as the organization's plain
   * list named them (then never `ready`); `undefined` until either did.
   */
  readonly grants: ProjectValue["userRoles"];
  /**
   * `ready` once the held own row answered while its changes are followed; `failed` while its read faults, or its owner refused
   * or withheld it.
   */
  readonly status: "loading" | "ready" | "failed";
}

/** Whether Zerops follows the projects' changes: a row read before that may lack one. */
const followed = (read: ProjectionReads, orgId: string): boolean =>
  read.stream(projectsScope(orgId)).phase === "live";

const ownRow = (ownerId: string): DetailDemand => ({
  family: "project",
  listing: "project",
  ownerId,
});

const rowAhead = (ownerId: string): DetailDemand => ({
  ...ownRow(ownerId),
  listing: ROUTE_PROJECT,
});

export interface ProjectsKey {
  readonly orgId: string;
  readonly projectIds: ReadonlyArray<string>;
}
type GrantsProjection = Projection<ProjectsKey, Readonly<Record<string, ProjectGrantsRead>>>;

/** Each project's grants, their read judged by the listing its row is held through. */
const grantsBy =
  (row: (ownerId: string) => DetailDemand): GrantsProjection["derive"] =>
  (read, { orgId, projectIds }) =>
    Object.fromEntries(
      projectIds.map((projectId): [string, ProjectGrantsRead] => {
        const fact = read.fact("project", projectId);
        const stream = read.stream(detailScopeOf(orgId, row(projectId)));
        const link = stream.parent === null ? null : read.stream(stream.parent as StreamKey);
        let grants: ProjectValue["userRoles"];
        switch (fact.kind) {
          case "known":
            grants = fact.value.userRoles ?? fact.value.plainGrants;
            break;
          case "unknown":
          case "deleted":
          case "withheld":
            break;
        }
        // A link opening again keeps the fault it lost its socket with until its receiver is open.
        const linkDown =
          link !== null &&
          link.fault !== null &&
          link.phase !== "connecting" &&
          link.phase !== "baselining";
        const failing =
          linkDown ||
          stream.fault !== null ||
          stream.phase === "refused" ||
          link?.phase === "refused" ||
          fact.kind === "withheld" ||
          fact.kind === "deleted";
        return [
          projectId,
          {
            grants,
            status: failing
              ? "failed"
              : grants !== undefined && stream.phase === "live" && followed(read, orgId)
                ? "ready"
                : "loading",
          },
        ];
      }),
    );

/** Everybody's grants for a screen that changes them: the own row, read while they are followed. */
export const projectsGrants: GrantsProjection = {
  name: "projectsGrants",
  keyOf: ({ orgId, projectIds }) => `${orgId}/${projectIds.join(",")}`,
  derive: grantsBy(ownRow),
  equals: sameValue,
  // An own row read before the projects' changes are followed is read again once they are: its first
  // read waits for that, and the row is then held through every later read of the list.
  demand: (read, { orgId, projectIds }) =>
    projectIds
      .map(ownRow)
      .filter(
        (own) => followed(read, orgId) || read.stream(detailScopeOf(orgId, own)).phase !== "idle",
      ),
};

/**
 * Everybody's grants for a line that says how many reach a project and changes nothing: the row
 * its page read ahead of the roster, and the roster's lists and pushes after it. The own row is
 * read again where they are changed (`projectsGrants`).
 */
export const projectsGrantsSeen: GrantsProjection = {
  ...projectsGrants,
  name: "projectsGrantsSeen",
  derive: grantsBy(rowAhead),
  demand: (_read, { projectIds }) => projectIds.map(rowAhead),
};
