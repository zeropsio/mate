/**
 * What a place's Zerops project cost over the last 30 days, service by service: billing's read of
 * the place joined with the service owner's names. Unknown, never zero, where billing refused,
 * failed or answered in part.
 *
 * @module data/projections/place/placeSpend
 */
import { placeSpendScope } from "../../families/placeSpend.ts";
import type { Projection } from "../../store.ts";
import { sameValue } from "../equal.ts";
import type { ProjectKey } from "../processes.ts";
import { projectServices } from "../services.ts";

/** One service of a place and what it cost over the last 30 days, in dollars. */
export interface ServiceSpend {
  readonly serviceId: string;
  /** The service owner's name for it; `null` for a service billed in the window but gone since. */
  readonly name: string | null;
  /** Whether it is the project's core, the system service the place's topology leaves out. */
  readonly core: boolean;
  readonly usd: number;
}

export type PlaceSpendRead =
  | { readonly kind: "reading" }
  | { readonly kind: "unknown" }
  | {
      readonly kind: "read";
      /** The place's services in the owner's order, then those billed but gone since. */
      readonly services: ReadonlyArray<ServiceSpend>;
      /** What the place cost outside any service, in dollars. */
      readonly outsideServicesUsd: number;
    };

/**
 * What each service of one place (a Zerops project) cost over the last 30 days: billing's read of
 * the place, grouped by service, joined with the service owner's names on the service id (billing
 * may leave a service's name empty). A service the owner lists with no billed row cost nothing.
 * Unknown where billing refused or failed with nothing held, answered only part of its rows, or the
 * owner withholds the place's services.
 */
export const spendOfPlace: Projection<ProjectKey, PlaceSpendRead> = {
  name: "placeSpend",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  equals: sameValue,
  demand: (_read, { projectId }) => [{ family: "placeSpend", ownerId: projectId }],
  derive: (read, key) => {
    const fact = read.fact("placeSpend", key.projectId);
    if (fact.kind !== "known") {
      return fact.kind === "withheld" ||
        read.stream(placeSpendScope(key.orgId, key.projectId)).fault !== null
        ? { kind: "unknown" }
        : { kind: "reading" };
    }
    const spend = fact.value;
    if (!spend.complete) return { kind: "unknown" };
    const { services, unavailableReason } = projectServices.derive(read, key);
    if (services === undefined)
      return unavailableReason === undefined ? { kind: "reading" } : { kind: "unknown" };
    const listed = new Set(services.map((service) => service.id));
    return {
      kind: "read",
      services: [
        ...services.map((service) => ({
          serviceId: service.id,
          name: service.name,
          core: service.isSystem === true,
          usd: spend.byService[service.id] ?? 0,
        })),
        ...Object.entries(spend.byService)
          .filter(([serviceId]) => !listed.has(serviceId))
          .map(([serviceId, usd]) => ({ serviceId, name: null, core: false, usd })),
      ],
      outsideServicesUsd: spend.outsideServices,
    };
  },
};
