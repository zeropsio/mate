/** The registry's empty applications, empty groups and the Overview Delete offer. */
import type { CanonicalGroup } from "@t3tools/client-runtime/zerops";
import type { HqStructure } from "@t3tools/client-runtime/zerops/hq";
import type { ProjectPress } from "@t3tools/client-runtime/data";

import type { HqNavigationView } from "~/state/zerops";

import { projectDeleteOffered } from "@t3tools/client-runtime/zerops";

/** HQ's applications needing a row without a listed project, including unfinished deletion. */
export function emptyApplications(
  view: Pick<HqNavigationView, "orgId"> & {
    readonly structure: {
      readonly apps: ReadonlyArray<
        Pick<HqStructure["apps"][number], "id" | "name" | "projects" | "contents">
      >;
    } | null;
  },
  organizationId: string | undefined,
): ReadonlyArray<{ readonly id: string; readonly name: string }> {
  if (view.structure === null || view.orgId !== organizationId) return [];
  return view.structure.apps
    .filter(
      (app) => app.projects.length === 0 || (app.contents?.deletingProjectIds.length ?? 0) > 0,
    )
    .map((app) => ({ id: app.id, name: app.name }));
}

/** Whether a group holds nothing, listed or coming: offered *Add a Mate* for its first, and no more. */
export function groupIsEmpty(
  group: Pick<CanonicalGroup, "pending"> & { readonly environments: ReadonlyArray<unknown> },
): boolean {
  return group.environments.length === 0 && group.pending.length === 0;
}

/**
 * Overview draws the menu's Delete on a project without a Mate, listed or coming, by the Mate
 * door's `project.mates` (`withoutMate`, undefined while unread), unless its deletion is never the
 * reader's.
 */
export function projectDeleteOnOverview(
  withoutMate: boolean | undefined,
  press: ProjectPress,
): boolean {
  return (
    withoutMate !== undefined &&
    projectDeleteOffered({ withoutMate, mayDelete: press.kind !== "absent" })
  );
}
