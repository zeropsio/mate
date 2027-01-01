/**
 * What the project page says of who reaches the project and what it cost, in words.
 */
import { reachedPeople, type AccessTableView } from "@t3tools/client-runtime/zerops/accessTable";

/**
 * Who reaches the project, as its Who has access heading counts them, and how many of them have
 * not joined yet. "At least" leads the count where who reaches one of the places is not known.
 * `null` while it is read or where Zerops shows none.
 */
export function peopleCount(
  view: AccessTableView,
): { readonly count: string; readonly invited: number } | null {
  if (view.kind !== "table") return null;
  const { count, invited, atLeast } = reachedPeople(view);
  const lead = atLeast ? "At least " : "";
  return { count: `${lead}${String(count)}`, invited };
}
