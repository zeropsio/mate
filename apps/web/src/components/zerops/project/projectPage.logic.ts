/**
 * What a project's places say: their order, and what an automated Mate spent. Pure: no React.
 */
import type { EnvironmentSlotRow } from "@t3tools/client-runtime/zerops";

import { costWords } from "../projectAutomation/taskBoard.logic";
import type { PlaceLine } from "../projects/projectCard.logic";

/**
 * Production's slot, then every stage's — the order the project's card says them in. A place
 * Zerops hides from the reader stands where a missing one of its tier would.
 */
export function productionFirst<Hidden extends { readonly kind: "hidden"; readonly tier: string }>(
  slots: ReadonlyArray<EnvironmentSlotRow>,
  hidden: ReadonlyArray<Hidden>,
): ReadonlyArray<EnvironmentSlotRow | Hidden> {
  const of = (tier: string) => hidden.filter((place) => place.tier === tier);
  const shown = slots.filter((slot) => slot.kind !== "slot" || of(slot.tier).length === 0);
  const production = (slot: EnvironmentSlotRow) => "tier" in slot && slot.tier === "production";
  return [
    ...of("production"),
    ...shown.filter(production),
    ...shown.filter((slot) => !production(slot)),
    ...of("stage"),
  ];
}

/** Production's line, then every stage's. */
export function linesProductionFirst(lines: ReadonlyArray<PlaceLine>): ReadonlyArray<PlaceLine> {
  return [
    ...lines.filter((line) => line.kind === "production"),
    ...lines.filter((line) => line.kind === "stage"),
  ];
}

/** A priced report that holds nothing of a Mate says it spent nothing; no report or no price, no figure. */
export function mateSpent(
  spent: ReadonlyMap<string, number | null> | undefined,
  projectId: string,
): string | undefined {
  const usd = spent?.get(projectId);
  return spent === undefined || usd === null ? undefined : `${costWords(usd ?? 0)} this month`;
}
