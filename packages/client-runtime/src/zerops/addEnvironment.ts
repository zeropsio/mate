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
  const zerops = { stage: offered("add_stage"), production: offered("add_production") };
  return offered("add_git_environment")
    ? { stage: true, production: true, git: true, zerops }
    : zerops;
}
