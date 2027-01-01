import type { ProjectionReads } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { hqOperationOf } from "../hqOperation.ts";
import { hqNavigation } from "../hqNavigation.ts";
import type { HqOperation } from "../../../zerops/hq/client.ts";
import { unplacedCreations } from "../placeOperations.ts";
import { nameUnderApp } from "../../../zerops/groups.ts";
import { PROJECT_GOING_STATUSES } from "../../../zerops/mateEnvironments.ts";

/**
 * The application's Stages HQ removes now, by HQ environment id, each with when HQ accepted its
 * removal (ms since the epoch; `null` where HQ's time does not read): navigation carries a
 * Stage's `stage_removal` on its own environment (mate-hq b66), so its row says *Being removed*
 * on every device. Production's `production_removal` is read alike: its page and its row say the
 * same line while HQ removes it.
 */
export function stagesBeingRemovedOf(
  read: ProjectionReads,
  key: { readonly orgId: string; readonly appId: string },
): Readonly<Record<string, number | null>> {
  const environments = appEnvironments.derive(read, key).environments ?? [];
  return Object.fromEntries(
    environments.flatMap((entry) => {
      if (!placeBeingRemoved(read, entry)) return [];
      const at =
        entry.operation === undefined ? Number.NaN : Date.parse(entry.operation.acceptedAt);
      return [[entry.id, Number.isNaN(at) ? null : at]];
    }),
  );
}

/**
 * Zerops deletes the project now: the person's own Zerops list says it `DELETING`. HQ's removal
 * ends at `project_gone` (its own key reads the project NOT_FOUND) while that list still shows it
 * deleting for a while, and a delete HQ did not start says only this.
 */
export function projectBeingDeleted(read: ProjectionReads, projectId: string): boolean {
  const project = read.fact("project", projectId);
  return project.kind === "known" && PROJECT_GOING_STATUSES.has(project.value.status);
}

/**
 * A Stage or Production being removed, from HQ's removal on its environment until Zerops' project is
 * gone: one answer for its row, its page, its menu mark and Places, so none of them says "Unknown ·
 * project Deleting" or "No access" in between (walk of 12-20 on web 1591).
 */
export function placeBeingRemoved(
  read: ProjectionReads,
  entry: {
    readonly tier: string;
    readonly operation?: HqOperation | undefined;
    readonly target?: { readonly kind: string; readonly projectId?: string } | undefined;
  },
): boolean {
  if (entry.tier !== "stage" && entry.tier !== "production") return false;
  if (hqOperationOf(entry.operation, `${entry.tier}_removal`).kind === "going") return true;
  const projectId = entry.target?.kind === "zerops" ? entry.target.projectId : undefined;
  return projectId !== undefined && projectBeingDeleted(read, projectId);
}

/**
 * An environment's name as its page heads it: its Zerops project's name under the application
 * ("Stage 2"), as the places list says it, else HQ's own name for it ("stage-2").
 */
export function environmentNameOf(
  read: ProjectionReads,
  entry: {
    readonly name: string;
    readonly target?: { readonly kind: string; readonly projectId?: string };
  },
  appName: string | undefined,
): string {
  const projectId = entry.target?.kind === "zerops" ? entry.target.projectId : undefined;
  const project = projectId === undefined ? undefined : read.fact("project", projectId);
  return project?.kind === "known" ? nameUnderApp(project.value.name, appName) : entry.name;
}

/** One Stage being created that no Stage row carries yet: its own new line on its project. */
export interface StageBeingCreated {
  /** HQ's operation id. */
  readonly key: string;
  /** HQ's phase of it (`environmentSetupStep` words it). */
  readonly phase: string;
  /** When HQ accepted it (ms since the epoch); `null` where HQ's time does not read. */
  readonly startedAtMs: number | null;
}

/**
 * `project.stagesBeingCreated` · by application id, each Stage HQ creates now that no environment
 * carries yet (`unplacedCreations`, `application.places`): Stages created side by side, each its
 * own line until HQ places it and its row carries it.
 */
export function stagesBeingCreatedOf(
  read: ProjectionReads,
  orgId: string,
): Readonly<Record<string, ReadonlyArray<StageBeingCreated>>> {
  const apps = read.derived(hqNavigation, orgId).structure?.apps ?? [];
  return Object.fromEntries(
    apps.flatMap((app) => {
      const going = unplacedCreations(app, "stage").flatMap(({ operation }) => {
        if (hqOperationOf(operation, "environment").kind !== "going") return [];
        const at = Date.parse(operation.acceptedAt);
        return [
          { key: operation.id, phase: operation.phase, startedAtMs: Number.isNaN(at) ? null : at },
        ];
      });
      return going.length === 0 ? [] : [[app.id, going]];
    }),
  );
}
