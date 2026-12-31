import type { AppProduction } from "../../../zerops/phaseWords.ts";
import type { Projection } from "../../store.ts";
import { appEnvironments, type AppEnvironmentsRead } from "../appEnvironments.ts";
import { sameValue } from "../equal.ts";
import type { HqAppKey } from "../hqAppDetail.ts";
import { productionMoved } from "../placeOperations.ts";

/**
 * The application's Production as its environments say it: one stands in whatever state HQ records
 * it, a legible unread one included; somebody said it is deployed outside Mate; another organization has it
 * now (`moved`, `productionMoved`); or none. Unknown until HQ told them.
 */
export function appProductionOf(
  read: AppEnvironmentsRead,
  moved: boolean,
): AppProduction | undefined {
  if (read.environments === undefined) return undefined;
  if (moved) return "moved";
  if (read.outside !== undefined) return "outside";
  const tiers = [...read.environments, ...read.unread].map(({ tier }) => tier);
  return tiers.includes("production") ? "stands" : "none";
}

export const productionOfProject: Projection<HqAppKey, AppProduction | undefined> = {
  name: "projectProduction",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, key) =>
    appProductionOf(appEnvironments.derive(read, key), productionMoved(read, key.appId)),
  equals: sameValue,
};
