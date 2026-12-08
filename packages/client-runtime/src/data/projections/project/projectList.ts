/**
 * The applications the reader reaches and each one's name, as HQ's navigation holds them: the one
 * home of `project.list` and `project.name`.
 *
 * @module data/projections/project/projectList
 */
import { hqAppsScope } from "../../families/hqNavigation.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";

export interface ProjectListRead {
  /** HQ has listed the organization's applications: an absent one is not reached. */
  readonly known: boolean;
  /** The applications in HQ's order. */
  readonly projects: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  /** View: each application's name by its id. */
  readonly names: Readonly<Record<string, string>>;
}

const UNREAD: ProjectListRead = { known: false, projects: [], names: {} };

/**
 * Facts `project.list`, `project.name` · Which applications does the reader reach, and what is
 * each called? · Demand: navigation (key: the organization).
 */
export const projectList = {
  name: "projectList",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const scope = hqAppsScope(orgId);
    const { ids } = read.members(scope);
    const projects = ids.flatMap((id) => {
      const app = read.fact("hqApp", id);
      const name = app.kind === "known" ? app.value.name : undefined;
      return name === undefined ? [] : [{ id, name }];
    });
    return {
      known: read.coverage(scope) === "complete" || ids.length > 0,
      projects,
      names: Object.fromEntries(projects.map(({ id, name }) => [id, name])),
    };
  },
  equals: sameValue,
  /** What a surface draws before an account or an organization is in view. */
  unread: UNREAD,
} satisfies Projection<string, ProjectListRead> & { readonly unread: ProjectListRead };
