/**
 * What the project page's side column says of what is set up once: who reaches the project and what
 * it cost. Each a line, never a section of its own.
 */
import type { AccessTableView } from "@t3tools/client-runtime/zerops/accessTable";
import { formatUsd } from "@t3tools/shared/usageFormat";

const plural = (count: number, one: string, many: string) =>
  `${String(count)} ${count === 1 ? one : many}`;

/**
 * Who reaches the project, in a line: "15 people", and "· 1 invited" for those who have not joined
 * yet — the one count the page says of its people. `null` while it is read or where Zerops shows
 * none.
 */
export function peopleSummary(view: AccessTableView): string | null {
  if (view.kind !== "table") return null;
  const invited = view.rows.filter((row) => row.pending).length;
  const joined = plural(view.rows.length - invited, "person", "people");
  return invited === 0 ? joined : `${joined} · ${String(invited)} invited`;
}

/** The spend line beside the figure: "last 30 days · $1.18 a day". */
export function spendDaily(averageUsd: number, days: number): string {
  return `last ${String(days)} days · ${formatUsd(averageUsd)} a day`;
}
