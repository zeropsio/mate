/**
 * What the project page's side column says of what is set up once: who reaches the project and what
 * it cost. Each a line, never a section of its own.
 */
import { countWords } from "@t3tools/shared/listWords";
import { reachedPeople, type AccessTableView } from "@t3tools/client-runtime/zerops/accessTable";
import { formatUsd } from "@t3tools/shared/usageFormat";

/**
 * Who reaches the project, in a line: "15 people", and "· 1 invited" for those who have not joined
 * yet — the one count the page says of its people. "At least" leads it where who reaches one of the
 * places is not known. `null` while it is read or where Zerops shows none.
 */
export function peopleSummary(view: AccessTableView): string | null {
  if (view.kind !== "table") return null;
  const { count, invited, atLeast } = reachedPeople(view);
  const lead = atLeast ? "At least " : "";
  const joined = `${lead}${countWords(count - invited, "person", "people")}`;
  return invited === 0 ? joined : `${joined} · ${String(invited)} invited`;
}

/** A spend figure in words: "at least" leads one that holds tokens HQ has no price for. */
export function spendFigure(usd: number, atLeast: boolean): string {
  return `${atLeast ? "at least " : ""}${formatUsd(usd)}`;
}

/** The spend line beside the figure: "last 30 days · $1.18 a day". */
export function spendDaily(averageUsd: number, days: number, atLeast: boolean): string {
  return `last ${String(days)} days · ${spendFigure(averageUsd, atLeast)} a day`;
}
