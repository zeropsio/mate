/**
 * What a project's page says: its places in their order, and what its automated Mates spent. Pure: no React.
 */
import type { EnvironmentSlotRow } from "@t3tools/client-runtime/zerops";

import { costWords } from "../projectAutomation/taskBoard.logic";
import type { PlaceLine } from "../projects/projectCard.logic";

/** Production's slot, then every stage's — the order the project's card says them in. */
export function productionFirst(
  slots: ReadonlyArray<EnvironmentSlotRow>,
): ReadonlyArray<EnvironmentSlotRow> {
  const production = (slot: EnvironmentSlotRow) => "tier" in slot && slot.tier === "production";
  return [...slots.filter(production), ...slots.filter((slot) => !production(slot))];
}

/** Production's line, then every stage's. */
export function linesProductionFirst(lines: ReadonlyArray<PlaceLine>): ReadonlyArray<PlaceLine> {
  return [
    ...lines.filter((line) => line.kind === "production"),
    ...lines.filter((line) => line.kind === "stage"),
  ];
}

/** The page's line over its Mates where some take tasks by themselves: how many, never their names. */
export function automatedMatesLine(count: number): string {
  return `${String(count)} automated`;
}

/** What one automated Mate spent this month, at its card's line end: "$2.10 this month". */
function automatedMateSpent(usd: number): string {
  return `${costWords(usd)} this month`;
}

/**
 * An automated Mate's month from the report by project (`automatedSpendByMate`): one the report
 * holds nothing of spent nothing; no report, or tokens HQ cannot price (`null`), no figure.
 */
export function mateSpent(
  spent: ReadonlyMap<string, number | null> | undefined,
  projectId: string,
): string | undefined {
  const usd = spent?.get(projectId);
  return spent === undefined || usd === null ? undefined : automatedMateSpent(usd ?? 0);
}
