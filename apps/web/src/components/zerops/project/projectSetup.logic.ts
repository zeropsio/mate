/**
 * What the project page's side column says of what is set up once: who reaches the project and what
 * it cost. Each a line, never a section of its own.
 */
import type { AccessTableView } from "@t3tools/client-runtime/zerops/accessTable";
import { formatUsd } from "@t3tools/shared/usageFormat";

const plural = (count: number, one: string, many: string) =>
  `${String(count)} ${count === 1 ? one : many}`;

/** Who reaches the project, in a line: "16 people". `null` while it is read or where Zerops shows none. */
export function peopleSummary(view: AccessTableView): string | null {
  return view.kind === "table" ? plural(view.rows.length, "person", "people") : null;
}

/**
 * How many people work in the project: those who joined and hold more than Read access on one of
 * its places, so the ones who merge and release where nothing limits it. `null` until it is read.
 */
export function buildersCount(view: AccessTableView): number | null {
  if (view.kind !== "table") return null;
  return view.rows.filter(
    (row) =>
      !row.pending &&
      row.cells.some(
        (cell) => cell.level === "owner" || cell.level === "full" || cell.level === "basic",
      ),
  ).length;
}

/** The spend line beside the figure: "last 30 days · $1.18 a day". */
export function spendDaily(averageUsd: number, days: number): string {
  return `last ${String(days)} days · ${formatUsd(averageUsd)} a day`;
}
