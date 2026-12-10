/**
 * What a place's Zerops project cost over the last 30 days, service by service: billing's read of
 * the place joined with the service owner's names, in whole cents whose parts add up to the total.
 * Unknown, never zero, where billing refused, failed or answered in part.
 *
 * @module data/projections/place/placeSpend
 */
import { projectSpendScope } from "../../families/projectSpend.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import type { ProjectKey } from "../processes.ts";
import { projectServices } from "../services.ts";
import type { PlaceSpendRead } from "./index.ts";

/** Several places of one organization, each by its Zerops project. */
export interface PlacesKey {
  readonly orgId: string;
  readonly projectIds: ReadonlyArray<string>;
}

/**
 * Dollars as whole cents that add up to their sum's cents: the sum is rounded once, each part
 * takes its whole cents and the cents left go one each to the parts with the largest remainders,
 * the earlier part first on a tie. Rounding each part on its own would show $0.19 + $0.19 under a
 * total of $0.39.
 */
function shareCents(usd: ReadonlyArray<number>): { total: number; parts: Array<number> } {
  const exact = usd.map((value) => value * 100);
  const total = Math.round(exact.reduce((sum, value) => sum + value, 0));
  const parts = exact.map(Math.floor);
  let left = total - parts.reduce((sum, value) => sum + value, 0);
  const byRemainder = exact
    .map((value, at) => ({ at, remainder: value - Math.floor(value) }))
    .sort((a, b) => b.remainder - a.remainder || a.at - b.at);
  for (const { at } of byRemainder) {
    if (left <= 0) break;
    parts[at] = (parts[at] ?? 0) + 1;
    left -= 1;
  }
  return { total, parts };
}

function spendOf(read: ProjectionReads, key: ProjectKey): PlaceSpendRead {
  const fact = read.fact("projectSpend", key.projectId);
  if (fact.kind !== "known") {
    return fact.kind === "withheld" ||
      read.stream(projectSpendScope(key.orgId, key.projectId)).fault !== null
      ? { kind: "unknown" }
      : { kind: "reading" };
  }
  const spend = fact.value;
  if (!spend.complete) return { kind: "unknown" };
  const { services } = projectServices.derive(read, key);
  const listed = new Set(services?.map((service) => service.id));
  // What the owner does not list (a service gone since, a row with no service) is one part.
  const otherUsd = Object.entries(spend.byService).reduce(
    (sum, [serviceId, usd]) => (listed.has(serviceId) ? sum : sum + usd),
    spend.outsideServices,
  );
  const { total, parts } = shareCents([
    ...(services ?? []).map((service) => spend.byService[service.id] ?? 0),
    otherUsd,
  ]);
  return {
    kind: "read",
    totalCents: total,
    services: services?.map((service, at) => ({
      serviceId: service.id,
      name: service.name,
      core: service.isSystem === true,
      cents: parts[at] ?? 0,
    })),
    otherCents: parts.at(-1) ?? 0,
  };
}

/**
 * What each service of one place (a Zerops project) cost over the last 30 days: billing's read of
 * the place, grouped by service, joined with the service owner's names on the service id (billing
 * may leave a service's name empty). A service the owner lists with no billed row cost nothing.
 * While the owner has not listed the services, or withholds them, the total stands alone. Unknown
 * where billing refused or failed with nothing held, or answered only part of its rows.
 */
export const spendOfPlace: Projection<ProjectKey, PlaceSpendRead> = {
  name: "placeSpend",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  equals: sameValue,
  demand: (_read, { projectId }) => [{ family: "projectSpend", ownerId: projectId }],
  derive: spendOf,
};

/** Each place's total, the figure its services add up to, by its Zerops project. */
export const spendTotalsOfPlaces: Projection<PlacesKey, Readonly<Record<string, number>>> = {
  name: "placeSpendTotals",
  keyOf: ({ orgId, projectIds }) => `${orgId}/${projectIds.join(",")}`,
  equals: sameValue,
  demand: (_read, { projectIds }) =>
    projectIds.map((projectId) => ({ family: "projectSpend", ownerId: projectId })),
  derive: (read, { orgId, projectIds }) =>
    Object.fromEntries(
      projectIds.flatMap((projectId) => {
        const spend = spendOf(read, { orgId, projectId });
        return spend.kind === "read" ? [[projectId, spend.totalCents]] : [];
      }),
    ),
};
