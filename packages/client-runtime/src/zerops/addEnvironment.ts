/**
 * Which of *Add stage* and *Add production* HQ offers this person on an application.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module addEnvironment
 */
import type { EnvironmentOffers } from "./groupEnvironments.ts";
import { hqOffer, type HqOffers } from "@t3tools/shared/hqOffers";

/**
 * The tiers HQ offers this person to add to an application (`add_stage` / `add_production`), from
 * its `can` record as HQ last streamed it (`hqOffer`): only an allowed decision offers. `null` while
 * HQ has not said of the application.
 */
export function environmentOffersOf(can: HqOffers | undefined): EnvironmentOffers | null {
  if (can === undefined) return null;
  const offered = (verb: string) => hqOffer(can, verb).kind === "allowed";
  // Before the projects are read (`canBeforeProjects`) `add_stage` is not decided: no refusal yet.
  const zerops = {
    ...(can.add_stage === undefined ? {} : { stage: offered("add_stage") }),
    production: offered("add_production"),
  };
  const tiers = { stage: offered("add_stage"), production: zerops.production };
  // HQ's Put it live verdict words a refusal, its code beside the sentence (`HqDecision`); where it
  // sends none, nothing is refused and no door offers production.
  const production = can.add_production;
  const refusal =
    production?.allow === false && production.code !== undefined
      ? { productionRefusal: { reason: production.reason, code: production.code } }
      : {};
  return offered("add_git_environment")
    ? { stage: true, production: true, git: true, zerops, ...refusal }
    : { ...tiers, ...refusal };
}
