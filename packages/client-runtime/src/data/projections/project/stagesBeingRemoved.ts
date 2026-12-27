import type { ProjectionReads } from "../../store.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { hqOperationOf } from "../hqOperation.ts";
import { hqNavigation } from "../hqNavigation.ts";
import type { HqOperation } from "../../../zerops/hq/client.ts";
import {
  appWideOperation,
  deployKeyOperation,
  operationOpen,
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

/**
 * A change open on the application or one of its places now: going, or stopped and waiting for its
 * maker, or a deploy not ended. Each names the place it changes (`environmentId`, and a
 * creation the HQ name of the place it makes, `placeName`), so one rule (`holdsPress`) decides from
 * it which press HQ would refuse.
 */
export interface AppChange {
  readonly environmentId?: string;
  /** HQ's name of the place a creation makes ("stage-2"). */
  readonly placeName?: string;
  /** The tier of the place a creation makes. */
  readonly tier?: "stage" | "production";
  /** HQ's kind of the operation that runs (`stage_removal`, `environment`, `app_deletion`), or `deploy`. */
  readonly kind: string;
  /** A deploy HQ has not sent yet: it drops it with the place, except where a Stage alone is removed. */
  readonly queued?: boolean;
  /** What runs, as its place's page names it: "Removing Stage 2", "Adding Stage 3". */
  readonly words: string;
}

/** What HQ's application operations say while they run, by kind. */
const APP_CHANGE_WORDS: Readonly<Partial<Record<string, string>>> = {
  app_rename: "Renaming the project",
  app_deletion: "Deleting the project",
  deploy_key: "Setting up the deploy key",
};

/**
 * Every change open on the application: its places' removals and other operations (on their
 * environments), a deploy not ended, their creations (`places`), and the rename,
 * deletion or deploy key HQ runs on the application, each in the words a held press says.
 */
export function appChangesOf(input: {
  readonly environments: ReadonlyArray<{
    readonly id: string;
    readonly tier: string;
    /** The place as its page names it ("Stage 2"). */
    readonly name: string;
    /** HQ's own name of it ("stage-2"), which its creation in `places` carries. */
    readonly hqName?: string;
    readonly operation?: HqOperation | undefined;
    readonly jobs?: ReadonlyArray<{ readonly state: string; readonly endedAt: string | null }>;
  }>;
  readonly places: ReadonlyArray<{
    readonly name: string;
    readonly tier: "stage" | "production";
    readonly operation: HqOperation;
  }>;
  readonly appOperation: HqOperation | undefined;
}): ReadonlyArray<AppChange> {
  const onPlaces = input.environments.flatMap((entry): ReadonlyArray<AppChange> => {
    if (entry.tier !== "stage" && entry.tier !== "production") return [];
    const title = environmentTitle(entry.tier, entry.name);
    const changes: Array<AppChange> = [];
    if (operationOpen(entry.operation)) {
      const removal = entry.tier === "stage" ? "stage_removal" : "production_removal";
      changes.push({
        environmentId: entry.id,
        kind: entry.operation?.kind ?? "",
        words: entry.operation?.kind === removal ? `Removing ${title}` : `Changing ${title}`,
      });
    }
    const open = (entry.jobs ?? []).filter((job) => job.endedAt === null);
    const sent = open.some((job) => job.state !== "queued");
    if (open.length > 0)
      changes.push({
        environmentId: entry.id,
        kind: "deploy",
        queued: !sent,
        words: `Deploying to ${title}`,
      });
    return changes;
  });
  const creations = input.places.flatMap((place): ReadonlyArray<AppChange> => {
    if (!operationOpen(place.operation)) return [];
    const placed = input.environments.find((entry) => (entry.hqName ?? entry.name) === place.name);
    const words =
      place.operation.kind === "put_live"
        ? "Putting Production live"
        : `Adding ${placed === undefined ? placeTitleOf(place.name, place.tier) : environmentTitle(place.tier, placed.name)}`;
    return [
      {
        ...(placed === undefined ? {} : { environmentId: placed.id }),
        placeName: place.name,
        tier: place.tier,
        kind: place.operation.kind,
        words,
      },
    ];
  });
  const app = input.appOperation;
  const own =
    app === undefined || !operationOpen(app)
      ? []
      : [{ kind: app.kind, words: APP_CHANGE_WORDS[app.kind] ?? "Another change" }];
  return [...onPlaces, ...creations, ...own];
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
        hqName: entry.name,
      })),
      places: placeCreations(app),
      appOperation: appWideOperation(app) ?? deployKeyOperation(app),
    }),
  };
}

/**
 * A press HQ refuses while another change holds it (`operation_in_flight`, mate-hq M5, and a
 * deploy: `project_write_in_flight`, a Stage's removal `stage_rollout_running`): every hold of every press is decided by `holdsPress`.
 * `name` of an added place is the HQ name it takes, where the press knows it.
 */
export type ChangeHeldPress =
  | { readonly act: "remove-stage" | "remove-production"; readonly environmentId: string }
  | { readonly act: "delete-project" | "rename-project" | "rename-mate" }
  | { readonly act: "add-stage" | "put-live"; readonly name?: string | undefined };

/** The kinds HQ runs on the whole application: while one is open, no place changes. */
const APP_WIDE: ReadonlySet<string> = new Set(["app_rename", "app_deletion"]);

/**
 * Whether `change` holds `press`, as HQ admits a start (mate-hq M5, `operation.DecideStart`): a
 * start is refused by an open operation on its own target. The project's deletion and rename act on
 * the whole application, so every open operation on it or a place of it holds them (not their
 * own run, which their page shows); a deploy HQ has sent holds the deletion alone. A place's removal targets
 * its own project: held by the project's rename or deletion and by changes of that place only (its
 * creation, another operation on it, its deploy, a queued one only on a Stage), never by another place's. A Mate's rename is
 * held by the project's rename or deletion. A place's addition targets its own new place: held by the
 * project's rename or deletion and by a creation of the same name (Karel #1372: places side by side).
 */
export function holdsPress(change: AppChange, press: ChangeHeldPress): boolean {
  if (APP_WIDE.has(change.kind) && press.act !== "delete-project" && press.act !== "rename-project")
    return true;
  switch (press.act) {
    case "delete-project":
      return change.queued !== true && change.kind !== "app_deletion";
    case "rename-project":
      return change.kind !== "deploy" && change.kind !== "app_rename";
    case "rename-mate":
      return false;
    case "add-stage":
      return press.name !== undefined && change.placeName === press.name;
    case "put-live":
      // One Production at a time (HQ: placed_or_production_taken).
      return (
        change.tier === "production" ||
        (press.name !== undefined && change.placeName === press.name)
      );
    case "remove-stage":
    case "remove-production": {
      if (change.environmentId !== press.environmentId) return false;
      const own = press.act === "remove-stage" ? "stage_removal" : "production_removal";
      return change.kind !== own && (press.act === "remove-stage" || change.queued !== true);
    }
  }
}

const HELD_VERB: Readonly<Record<ChangeHeldPress["act"], string>> = {
  "delete-project": "Delete the project",
  "rename-project": "Rename the project",
  "rename-mate": "Rename the Mate",
  "remove-stage": "Remove this Stage",
  "remove-production": "Remove Production",
  "add-stage": "Add a Stage",
  "put-live": "Put live",
};

/**
 * What a held press says before anything is typed: which change runs, on which project, and that
 * this waits for its end (Karel 12-20 17:02: "stačí to oznámit pravdivě"). `undefined` where
 * nothing holds it (`holdsPress`).
 */
export function changeHeldBy(
  read: { readonly appName: string | undefined; readonly changes: ReadonlyArray<AppChange> },
  press: ChangeHeldPress,
): string | undefined {
  const other = read.changes.find((change) => holdsPress(change, press));
  if (other === undefined) return undefined;
  const where = read.appName === undefined ? "this project" : read.appName;
  return `${other.words} is under way on ${where}. ${HELD_VERB[press.act]} once it ends.`;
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

/**
 * What holds a place's start (`add-stage`, `put-live`) where only the application's own facts are
 * at hand (HQ's `application` row: its operation and its places' creations), by the same rule.
 */
export function placeStartHeld(
  input: {
    readonly appName?: string | undefined;
    readonly places: ReadonlyArray<{
      readonly name: string;
      readonly tier: "stage" | "production";
      readonly operation: HqOperation;
    }>;
    readonly appOperation: HqOperation | undefined;
  },
  press: Extract<ChangeHeldPress, { readonly act: "add-stage" | "put-live" }>,
): string | undefined {
  const changes = appChangesOf({
    environments: [],
    places: input.places,
    appOperation: input.appOperation,
  });
  return changeHeldBy({ appName: input.appName, changes }, press);
}

/** `project.changeHeld` · what holds one press now (`changeHeldBy`). */
export function changeHeldRead(
  read: ProjectionReads,
  key: { readonly orgId: string; readonly appId: string; readonly press: ChangeHeldPress },
): string | undefined {
  return changeHeldBy(appChangesRead(read, key), key.press);
}
