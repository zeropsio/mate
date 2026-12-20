import type { ProjectionReads } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { hqOperationOf } from "../hqOperation.ts";
import { hqNavigation } from "../hqNavigation.ts";
import type { HqOperation } from "../../../zerops/hq/client.ts";
import { environmentTitle } from "../../../zerops/work/placeLine.ts";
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
 * A change HQ holds the application for, open now: going, or stopped and waiting for its maker.
 * HQ takes every Stage and Production change on the whole application (mate-hq S13d, "Every kind
 * targets app:<appId>"), so while one is open another start is refused (`operation_in_flight`).
 * `environmentId` names the place it changes, where it is one place's removal.
 */
export interface AppChange {
  readonly environmentId?: string;
  /** What runs, as its place's page names it: "Removing Stage 2", "Putting Production live". */
  readonly words: string;
}

/** What HQ's application operations say while they run, by kind. */
const APP_CHANGE_WORDS: Readonly<Partial<Record<string, string>>> = {
  put_live: "Putting Production live",
  deploy_key: "Setting up the deploy key",
  app_rename: "Renaming the project",
  app_deletion: "Deleting the project",
};

const open = (operation: HqOperation | undefined) => {
  if (operation === undefined) return false;
  const kind = hqOperationOf(operation, operation.kind).kind;
  return kind === "going" || kind === "waiting";
};

/**
 * Every change open on the application, from its places' removals and the operation HQ runs on the
 * application itself, each in the words a removal's dialog says before anything is typed.
 */
export function appChangesOf(input: {
  readonly environments: ReadonlyArray<{
    readonly id: string;
    readonly tier: string;
    readonly name: string;
    readonly operation?: HqOperation | undefined;
  }>;
  readonly appOperation: HqOperation | undefined;
}): ReadonlyArray<AppChange> {
  const removals = input.environments.flatMap((entry): ReadonlyArray<AppChange> => {
    if (entry.tier !== "stage" && entry.tier !== "production") return [];
    if (!open(entry.operation)) return [];
    const removal = entry.tier === "stage" ? "stage_removal" : "production_removal";
    const words =
      entry.operation?.kind === removal
        ? `Removing ${environmentTitle(entry.tier, entry.name)}`
        : `Changing ${environmentTitle(entry.tier, entry.name)}`;
    return [{ environmentId: entry.id, words }];
  });
  const app = input.appOperation;
  if (!open(app) || app === undefined) return removals;
  const words =
    app.kind === "environment"
      ? app.tier === "production"
        ? "Adding Production"
        : "Adding a Stage"
      : (APP_CHANGE_WORDS[app.kind] ?? "Another change");
  return [...removals, { words }];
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

/** `project.changes` · which changes HQ holds the application for now (`appChangesOf`). */
export function appChangesRead(
  read: ProjectionReads,
  key: { readonly orgId: string; readonly appId: string },
): ReadonlyArray<AppChange> {
  const environments = appEnvironments.derive(read, key).environments ?? [];
  const app = read
    .derived(hqNavigation, key.orgId)
    .structure?.apps.find(({ id }) => id === key.appId);
  return appChangesOf({
    environments: environments.map((entry) => ({
      ...entry,
      name: environmentNameOf(read, entry, app?.name),
    })),
    appOperation: app?.operation,
  });
}

/**
 * What a place's removal dialog says while another change holds the application: which one runs,
 * and that this removal waits for its end. `undefined` where none other is open.
 */
export function removalHeldBy(
  changes: ReadonlyArray<AppChange>,
  own: { readonly environmentId: string; readonly subject: "Stage" | "Production" },
): string | undefined {
  const other = changes.find(({ environmentId }) => environmentId !== own.environmentId);
  if (other === undefined) return undefined;
  const which = own.subject === "Stage" ? "this Stage" : "Production";
  return `${other.words} is under way on this project. Remove ${which} once it ends.`;
}
