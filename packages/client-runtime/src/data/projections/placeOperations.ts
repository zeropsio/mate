/**
 * Each place's own operation as HQ's structure carries it: a Stage's or Production's creation in
 * the application's `places` (by the HQ environment name it takes), a place's removal on its own
 * environment, and on the application itself only what holds the whole application, its rename
 * and its deletion, and a deploy key's set-up. Places change side by side (mate-hq b40, Karel
 * #1372): every row, page, dialog hold and menu mark asks its own place here, never the
 * application's one operation.
 *
 * @module data/projections/placeOperations
 */
import type { HqDecision } from "@t3tools/shared/hqOffers";

import type { HqOperation, HqPlaceOperation } from "../../zerops/hq/client.ts";
import { environmentKeyed } from "../../zerops/deployToken.ts";
import { keylessNext, RELEASE_HELD, releaseAct } from "../../zerops/appOffers.ts";
import { PROJECT_BEING_DELETED } from "../../zerops/stopComing.ts";
import {
  knownAppDeploys,
  knownAppReleases,
  knownStructure,
  type HqAppReleasesValue,
} from "../families/hqNavigation.ts";
import type { ProjectionReads } from "../store.ts";
import { hqOperationOf } from "./hqOperation.ts";

/** What an application carries of its places' operations (`HqStructure["apps"][number]`). */
export interface PlaceOperationsOf {
  readonly may?: import("@t3tools/shared/hqStream").HqProjectMay | undefined;
  readonly operation?: HqOperation | undefined;
  readonly places?: ReadonlyArray<HqPlaceOperation> | undefined;
  readonly environments?:
    | ReadonlyArray<{
        readonly name: string;
        readonly operation?: HqOperation | undefined;
        readonly target?: { readonly kind: string; readonly projectId?: string } | undefined;
      }>
    | undefined;
}

/** The kinds HQ runs on the whole application: while one is open, no place changes. */
const APP_WIDE_KINDS: ReadonlySet<string> = new Set(["app_rename", "app_deletion"]);

/** Open: going, or stopped and waiting for its maker's Continue. */
export function operationOpen(operation: HqOperation | undefined): boolean {
  if (operation === undefined) return false;
  const kind = hqOperationOf(operation, operation.kind).kind;
  return kind === "going" || kind === "waiting";
}

/** The application's places' creations, oldest accepted first; with `tier`, that tier's only. */
export function placeCreations(
  app: PlaceOperationsOf | undefined,
  tier?: "stage" | "production",
): ReadonlyArray<HqPlaceOperation> {
  const places = app?.places ?? [];
  return tier === undefined ? places : places.filter((place) => place.tier === tier);
}

/** One place's own creation, by the HQ environment name it takes ("stage-2"). */
export function placeCreation(
  app: PlaceOperationsOf | undefined,
  name: string,
): HqOperation | undefined {
  return app?.places?.find((place) => place.name === name)?.operation;
}

/** One placed place's own creation, by the Zerops project its environment targets. */
export function placeCreationOfProject(
  app: PlaceOperationsOf | undefined,
  projectId: string,
): HqOperation | undefined {
  const environment = app?.environments?.find(
    ({ target }) => target?.kind === "zerops" && target.projectId === projectId,
  );
  return environment === undefined ? undefined : placeCreation(app, environment.name);
}

/**
 * The creations HQ runs for places that have no environment yet: each its own new row until HQ
 * places it, when its environment's row carries it (joined by name).
 */
export function unplacedCreations(
  app: PlaceOperationsOf | undefined,
  tier?: "stage" | "production",
): ReadonlyArray<HqPlaceOperation> {
  const placed = new Set((app?.environments ?? []).map(({ name }) => name));
  return placeCreations(app, tier).filter(({ name }) => !placed.has(name));
}

/** The application's rename or deletion, open or stopped: the one change that holds every place. */
export function appWideOperation(app: PlaceOperationsOf | undefined): HqOperation | undefined {
  const operation = app?.operation;
  return operation !== undefined && APP_WIDE_KINDS.has(operation.kind) ? operation : undefined;
}

/** HQ is deleting the application: its deletion is open. */
export function appBeingDeleted(app: PlaceOperationsOf | undefined): boolean {
  const operation = appWideOperation(app);
  return operation?.kind === "app_deletion" && operationOpen(operation);
}

const HELD: HqDecision = { allow: false, code: "app_deletion", reason: PROJECT_BEING_DELETED };

const KEYLESS = {
  missing: {
    allow: false,
    code: "production_key",
    reason: "Mate has no deploy key for Production. Renew the key on Production's page.",
  },
  refused: {
    allow: false,
    code: "production_key",
    reason: "Zerops refused Production's deploy key. Renew the key on Production's page.",
  },
} satisfies Record<string, HqDecision>;

/** Whether an offer waits for Production's deploy key alone (`releasesNow`). */
export const waitsForKey = (gate: HqDecision): boolean =>
  !gate.allow && gate.code === "production_key";

/** Why nothing deploys to Production in Zerops: its deploy key is missing or refused. */
function productionKeyless(read: ProjectionReads, appId: string): HqDecision | undefined {
  const production = knownAppDeploys(read, appId)?.environments?.find(
    ({ tier, target }) => tier === "production" && target.kind === "zerops",
  );
  if (production === undefined || !("keyHeld" in production) || environmentKeyed(production))
    return undefined;
  return production.keyInvalid ? KEYLESS.refused : KEYLESS.missing;
}

/** Production's first release while it is made, or stopped: its key is that making's own step. */
const FIRST_UNDER_WAY: ReadonlySet<string> = new Set([
  "first_making",
  "first_stopped",
  "first_failed",
]);

/**
 * What the application offers to release now. HQ keeps the offer open while it deletes the
 * application and refuses the press (`operation_in_flight`), and while it holds no key that
 * deploys to Production, so the offer closes here for every reader. A Stage's key holds no
 * release: what stands on that Stage goes out by Production's own.
 */
export function releasesNow(read: ProjectionReads, appId: string): HqAppReleasesValue | undefined {
  const releases = knownAppReleases(read, appId);
  if (releases === undefined) return undefined;
  const { releaseOffer: offer, putLive, next } = releases;
  if (!appBeingDeleted(knownStructure(read, appId))) {
    const asked =
      offer != null &&
      !FIRST_UNDER_WAY.has(next?.word ?? "") &&
      (offer.gate.allow || releaseAct(next, "ask_release").allowed);
    const keyless = asked ? productionKeyless(read, appId) : undefined;
    return offer == null || keyless === undefined
      ? releases
      : {
          ...releases,
          ...(next == null ? {} : { next: keylessNext(next, keyless) }),
          releaseOffer: { ...offer, gate: keyless, mayRequest: false },
        };
  }
  return {
    ...releases,
    ...(next == null
      ? {}
      : {
          next: {
            ...next,
            word: "held",
            label: RELEASE_HELD,
            line: PROJECT_BEING_DELETED,
            tone: "warning" as const,
            moving: false,
            may: [],
          },
        }),
    releaseOffer: offer == null ? offer : { ...offer, gate: HELD, mayRequest: false },
    ...(putLive === undefined ? {} : { putLive: HELD }),
  };
}

/** Another organization has the application's Production now (HQ's release gate `production_elsewhere`). */
export function productionMoved(read: ProjectionReads, appId: string): boolean {
  const gate = knownAppReleases(read, appId)?.releaseOffer?.gate;
  return gate !== undefined && !gate.allow && gate.code === "production_elsewhere";
}

/** The application's deploy key set-up, open or stopped. */
export function deployKeyOperation(app: PlaceOperationsOf | undefined): HqOperation | undefined {
  const operation = app?.operation;
  return operation?.kind === "deploy_key" ? operation : undefined;
}

/**
 * An operation by its id wherever HQ carries it now: a place's creation, a place's removal, or
 * the application's own. What a press follows once HQ took it.
 */
export function operationById(
  app: PlaceOperationsOf | undefined,
  id: string,
): HqOperation | undefined {
  if (app === undefined) return undefined;
  return (
    app.places?.find(({ operation }) => operation.id === id)?.operation ??
    app.environments?.find(({ operation }) => operation?.id === id)?.operation ??
    (app.operation?.id === id ? app.operation : undefined)
  );
}

/**
 * A place as its row heads it from HQ's name for it, before its Zerops project names it:
 * "stage-2" is "Stage 2", "production" is "Production".
 */
export function placeTitleOf(name: string, tier: "stage" | "production"): string {
  if (tier === "production") return "Production";
  const words = name.trim().replaceAll("-", " ");
  return words === "" ? "Stage" : words.charAt(0).toLocaleUpperCase() + words.slice(1);
}
