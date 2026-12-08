/**
 * A place's door: the one module a surface imports for an answer about one place (Dev, a Stage or
 * Production) of an application. Each export answers one question by the place's key and reads its
 * own inputs; what it is made of stays in this directory.
 *
 * @module data/projections/place
 */
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { inventoryTopology } from "../inventoryTopology.ts";
import type { PlatformAccessKey } from "../platformAccess.ts";
import type { ZeropsServiceUsage } from "../../../zerops/topology.ts";
import { usageOwnerOf } from "../../families/usage.ts";
import type { DetailDemand } from "../../demand.ts";
import type { ProjectKey } from "../processes.ts";
import { mateServicesOf, placeResourcesOf } from "./placeServices.ts";
import { spendOfPlace, type PlaceSpendRead, type ServiceSpend } from "./placeSpend.ts";

export type { PlaceSpendRead, ServiceSpend };

/**
 * What a service row's mark draws, in Dev and in every band: a Mate's own parts (its computer, its
 * Draft pools) by what they are, every other service by its kind, the project's core by its own.
 */
export type ServiceMark = "computer" | "pool" | "runtime" | "static" | "data" | "storage" | "core";

/** A service as a place's band names it: its hostname, the mark of its kind and its type's words. */
export interface PlaceService {
  readonly serviceId: string;
  readonly hostname: string;
  readonly mark: ServiceMark;
  readonly type: string;
}

/** A place's resources: `waiting` while its use is read, else each metered service and the total. */
export type PlaceResources =
  | { readonly kind: "waiting"; readonly services: ReadonlyArray<PlaceService> }
  | {
      readonly kind: "known";
      readonly services: ReadonlyArray<
        PlaceService & {
          readonly usage: ZeropsServiceUsage;
          /** How many containers it runs, of its range or as HA. */
          readonly scaling: string | undefined;
        }
      >;
      readonly total: ZeropsServiceUsage;
    };

/**
 * One service of a Mate's own project as its block in Dev lists it. Its name reads a Mate's parts
 * by what they are ("Mate computer", "Draft pool", "Preview", with their part's name where it has
 * several), every other service by its hostname; its kind says "zcp · Zerops Control Plane".
 */
export interface MateService {
  readonly serviceId: string;
  readonly hostname: string;
  readonly name: string;
  readonly mark: ServiceMark;
  /** Its hostname and type. */
  readonly kind: string;
  /** How many containers it runs of what it may. */
  readonly scaling: string | undefined;
  /** Its CPU, RAM and Disk, `waiting` while they are read; none where nobody read them. */
  readonly usage: ZeropsServiceUsage | "waiting" | undefined;
}

/** A place's current use, read while a surface draws its services. */
const usageDemand = ({ orgId, projectId }: PlatformAccessKey): ReadonlyArray<DetailDemand> => [
  { family: "usage", ownerId: usageOwnerOf(orgId, projectId) },
];

/**
 * `place.services`, `place.resources` · the place's Zerops project (its services, and their use
 * held while drawn) · what runs in a Stage's or Production's project and what each metered service
 * uses, with the place's total; `waiting` while the use is read, none where the project or its use
 * could not be read. A service with no usage read has no meter.
 */
export const placeServices: Projection<PlatformAccessKey, PlaceResources | undefined> = {
  name: "placeServices",
  keyOf: (key) => JSON.stringify(key),
  derive: (read, key) => placeResourcesOf(inventoryTopology.derive(read, key)),
  equals: sameValue,
  demand: usageDemand,
};

/**
 * `place.services` for Dev · a Mate's own Zerops project, its use held while drawn · the services
 * of one Mate's block in Dev, in the application's order (its computer, its Draft pools, its
 * Previews, the rest), each named by what it is, with its scaling and its use; none while the
 * project is unread or refused.
 */
export const mateServices: Projection<PlatformAccessKey, ReadonlyArray<MateService> | undefined> = {
  name: "mateServices",
  keyOf: (key) => JSON.stringify(key),
  derive: (read, key) => mateServicesOf(inventoryTopology.derive(read, key)),
  equals: sameValue,
  demand: usageDemand,
};

/**
 * `place.spend` · billing's read of the place's Zerops project, held while it is drawn · what each
 * service of the place cost over the last 30 days, in the service owner's order and names, and
 * what the place cost outside any service; unknown, never zero, where billing refused, failed or
 * answered in part.
 */
export const placeSpend: Projection<ProjectKey, PlaceSpendRead> = spendOfPlace;
