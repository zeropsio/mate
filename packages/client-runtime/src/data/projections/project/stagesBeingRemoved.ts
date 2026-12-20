import type { ProjectionReads } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { hqOperationOf } from "../hqOperation.ts";
import { hqNavigation } from "../hqNavigation.ts";
import type { HqOperation } from "../../../zerops/hq/client.ts";
import {
  appWideOperation,
  deployKeyOperation,
  operationOpen,
  placeCreation,
  placeCreations,
  placeTitleOf,
  unplacedCreations,
} from "../placeOperations.ts";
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

/** What HQ's whole-application changes say while they run, by kind. */
const APP_WIDE_WORDS: Readonly<Record<string, string>> = {
  app_rename: "Renaming the project",
  app_deletion: "Deleting the project",
};

/**
 * What a place's removal dialog says before anything is typed, while HQ would refuse it
 * (`operation_in_flight`): the project's rename or deletion, which holds every place, or this
 * place's own creation still running. Another place's removal or creation goes on beside it and
 * holds nothing (mate-hq b40: a removal targets its own project; Karel #1372: "mazání nech klidně
 * vedle sebe"). `undefined` where nothing holds it.
 */
export function removalHoldOf(input: {
  /** The application's rename or deletion (`appWideOperation`). */
  readonly appWide: HqOperation | undefined;
  /** This place's own creation (`placeCreation`). */
  readonly creation: HqOperation | undefined;
  /** A deploy to this place has not ended (a job of it without `endedAt`): HQ refuses a Stage's removal then. */
  readonly deploying?: boolean;
  /** The place as its page heads it: "Stage 2", "Production". */
  readonly title: string;
  readonly subject: "Stage" | "Production";
}): string | undefined {
  const which = input.subject === "Stage" ? "this Stage" : "Production";
  const app = input.appWide;
  if (app !== undefined && operationOpen(app))
    return `${APP_WIDE_WORDS[app.kind] ?? "Another change"} is under way on this project. Remove ${which} once it ends.`;
  if (operationOpen(input.creation))
    return `${input.title} is still being created. Remove ${which} once it is up.`;
  // HQ refuses it `stage_rollout_running` (mate-hq S17c), in the same words.
  if (input.subject === "Stage" && input.deploying === true)
    return "A deploy to this Stage is under way. Remove it once that ends.";
  return undefined;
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

/** `project.removalHeld` · what holds one place's removal now (`removalHoldOf`). */
export function removalHoldRead(
  read: ProjectionReads,
  key: {
    readonly orgId: string;
    readonly appId: string;
    readonly environmentId: string;
    readonly subject: "Stage" | "Production";
  },
): string | undefined {
  const app = read
    .derived(hqNavigation, key.orgId)
    .structure?.apps.find(({ id }) => id === key.appId);
  const entry = (appEnvironments.derive(read, key).environments ?? []).find(
    ({ id }) => id === key.environmentId,
  );
  return removalHoldOf({
    appWide: appWideOperation(app),
    creation: entry === undefined ? undefined : placeCreation(app, entry.name),
    deploying: entry?.jobs?.some((job) => job.endedAt === null) === true,
    title:
      entry === undefined
        ? key.subject
        : environmentTitle(
            entry.tier === "production" ? "production" : "stage",
            environmentNameOf(read, entry, app?.name),
          ),
    subject: key.subject,
  });
}
/**
 * A change open on the application or one of its places now: going, or stopped and waiting for its
 * maker. The application's rename and deletion refuse, and are refused by, every open operation on
 * its places and projects (mate-hq S13d, b40), so each of these holds them.
 * `environmentId` names the place a removal changes.
 */
export interface AppChange {
  readonly environmentId?: string;
  /** HQ's kind of the operation that runs (`stage_removal`, `environment`, `app_deletion`). */
  readonly kind: string;
  /** What runs, as its place's page names it: "Removing Stage 2", "Adding Stage 3". */
  readonly words: string;
}

/** What HQ's application operations say while they run, by kind. */
const APP_CHANGE_WORDS: Readonly<Partial<Record<string, string>>> = {
  ...APP_WIDE_WORDS,
  deploy_key: "Setting up the deploy key",
};

/**
 * Every change open on the application: its places' removals (on their environments), their
 * creations (`places`), and the rename, deletion or deploy key HQ runs on the application, each in
 * the words a held press says before anything is typed.
 */
export function appChangesOf(input: {
  readonly environments: ReadonlyArray<{
    readonly id: string;
    readonly tier: string;
    readonly name: string;
    readonly operation?: HqOperation | undefined;
  }>;
  readonly places: ReadonlyArray<{
    readonly name: string;
    readonly tier: "stage" | "production";
    readonly operation: HqOperation;
  }>;
  readonly appOperation: HqOperation | undefined;
}): ReadonlyArray<AppChange> {
  const removals = input.environments.flatMap((entry): ReadonlyArray<AppChange> => {
    if (entry.tier !== "stage" && entry.tier !== "production") return [];
    if (!operationOpen(entry.operation)) return [];
    const removal = entry.tier === "stage" ? "stage_removal" : "production_removal";
    const words =
      entry.operation?.kind === removal
        ? `Removing ${environmentTitle(entry.tier, entry.name)}`
        : `Changing ${environmentTitle(entry.tier, entry.name)}`;
    return [{ environmentId: entry.id, kind: entry.operation?.kind ?? "", words }];
  });
  const creations = input.places.flatMap((place): ReadonlyArray<AppChange> => {
    if (!operationOpen(place.operation)) return [];
    const words =
      place.operation.kind === "put_live"
        ? "Putting Production live"
        : `Adding ${placeTitleOf(place.name, place.tier)}`;
    return [{ kind: place.operation.kind, words }];
  });
  const app = input.appOperation;
  const own =
    app === undefined || !operationOpen(app)
      ? []
      : [{ kind: app.kind, words: APP_CHANGE_WORDS[app.kind] ?? "Another change" }];
  return [...removals, ...creations, ...own];
}

/** `project.changes` · which changes are open on the application now (`appChangesOf`), with its name. */
export function appChangesRead(
  read: ProjectionReads,
  key: { readonly orgId: string; readonly appId: string },
): { readonly appName: string | undefined; readonly changes: ReadonlyArray<AppChange> } {
  const environments = appEnvironments.derive(read, key).environments ?? [];
  const app = read
    .derived(hqNavigation, key.orgId)
    .structure?.apps.find(({ id }) => id === key.appId);
  return {
    appName: app?.name,
    changes: appChangesOf({
      environments: environments.map((entry) => ({
        ...entry,
        name: environmentNameOf(read, entry, app?.name),
      })),
      places: placeCreations(app),
      appOperation: appWideOperation(app) ?? deployKeyOperation(app),
    }),
  };
}

/**
 * A press HQ refuses `operation_in_flight` while another change holds it (mate-hq S13c/S13d): a
 * place's removal (held by the application's rename or deletion and by its own creation only,
 * `removalHoldOf`), the project's deletion and rename (held by every open change on its places), and
 * a rename of a Mate it places (held by the application's own rename or deletion).
 */
export type ChangeHeldPress =
  | { readonly act: "remove-stage" | "remove-production"; readonly environmentId: string }
  | { readonly act: "delete-project" | "rename-project" | "rename-mate" };

const HELD_VERB: Readonly<Record<"delete-project" | "rename-project" | "rename-mate", string>> = {
  "delete-project": "Delete the project",
  "rename-project": "Rename the project",
  "rename-mate": "Rename the Mate",
};

/** Whether a change holds the press: not its own run, which its surface already shows. */
const holds = (
  change: AppChange,
  act: "delete-project" | "rename-project" | "rename-mate",
): boolean => {
  switch (act) {
    case "delete-project":
      return change.kind !== "app_deletion";
    case "rename-project":
      return change.kind !== "app_rename";
    case "rename-mate":
      return change.kind === "app_rename" || change.kind === "app_deletion";
  }
};

/**
 * What the project's deletion or rename, or a Mate's rename, says while another change holds it,
 * before anything is typed: which change runs, on which project, and that this waits for its end
 * (Karel 12-20 17:02: "stačí to oznámit pravdivě"). `undefined` where none holds it.
 */
export function changeHeldBy(
  read: { readonly appName: string | undefined; readonly changes: ReadonlyArray<AppChange> },
  act: "delete-project" | "rename-project" | "rename-mate",
): string | undefined {
  const other = read.changes.find((change) => holds(change, act));
  if (other === undefined) return undefined;
  const where = read.appName === undefined ? "this project" : read.appName;
  return `${other.words} is under way on ${where}. ${HELD_VERB[act]} once it ends.`;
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

/** `project.changeHeld` · what holds one press now (`removalHoldRead` or `changeHeldBy`). */
export function changeHeldRead(
  read: ProjectionReads,
  key: { readonly orgId: string; readonly appId: string; readonly press: ChangeHeldPress },
): string | undefined {
  const press = key.press;
  if (press.act === "remove-stage" || press.act === "remove-production")
    return removalHoldRead(read, {
      orgId: key.orgId,
      appId: key.appId,
      environmentId: press.environmentId,
      subject: press.act === "remove-stage" ? "Stage" : "Production",
    });
  return changeHeldBy(appChangesRead(read, key), press.act);
}
