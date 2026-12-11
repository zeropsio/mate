/**
 * What each task a crew is given holds — how much it may spend, for how long, and whether its lead
 * asks before it starts a plan — as the crew's values row picks them, and the run options the press
 * that starts a run carries from them.
 *
 * Pure: every fact arrives from the crew's last run and its logins.
 */
import type { CrewCommand, CrewRun } from "@t3tools/contracts";

import type { CrewSpend } from "./crewMeter.ts";
import { CREW_RUN_DEFAULT_LIMITS } from "./crewRunStanding.ts";

export interface CrewValues {
  readonly budgetUsd: number | "unlimited";
  readonly timeLimitHours: number | "unlimited";
  /** The lead asks the person before it starts a plan (`leadMayStart` off). */
  readonly asksFirst: boolean;
}

/** The choices each picker offers, in order. */
export const CREW_BUDGET_CHOICES: ReadonlyArray<CrewValues["budgetUsd"]> = [
  5,
  10,
  20,
  50,
  100,
  "unlimited",
];
export const CREW_HOURS_CHOICES: ReadonlyArray<CrewValues["timeLimitHours"]> = [
  1,
  2,
  4,
  8,
  "unlimited",
];

/** A crew's values before anything was picked: its last run's, else no spend limit and 8 hours. */
export function crewValuesOf(lastRun: CrewRun | null): CrewValues {
  if (lastRun === null) {
    return {
      budgetUsd: "unlimited",
      timeLimitHours: CREW_RUN_DEFAULT_LIMITS.timeLimitHours,
      asksFirst: true,
    };
  }
  const { options } = lastRun;
  return {
    budgetUsd: options.budgetUsd,
    timeLimitHours: options.timeLimitHours,
    asksFirst: !options.leadMayStart,
  };
}

/**
 * A run's options from the values: a dollar budget only where it is a pick (`crewSpendOf`), so a
 * crew on plans alone, or one that can't keep a budget, starts on No limit; a crew on a plan stops
 * at its plan's usage limit (`stopAtUsagePercent`); each finished piece waits for the person.
 */
export function crewStartOf(
  values: CrewValues,
  input: { readonly hasLead: boolean; readonly spend: CrewSpend; readonly showsPlan: boolean },
): Extract<CrewCommand, { readonly _tag: "start" }> {
  return {
    _tag: "start",
    budgetUsd: input.spend.kind === "pick" ? values.budgetUsd : "unlimited",
    timeLimitHours: values.timeLimitHours,
    stopAtUsagePercent: input.showsPlan ? CREW_RUN_DEFAULT_LIMITS.stopAtUsagePercent : null,
    landing: "person",
    devGrant: false,
    leadMayStart: input.hasLead && !values.asksFirst,
  };
}
