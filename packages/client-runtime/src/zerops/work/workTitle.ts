/**
 * What a piece of work is called, wherever it is named: Needs you, the pill, the indicator above the
 * composer, its card and its sheet. HQ's Work row says it (its Board task's title where HQ links
 * one, else its Draft's own); before that row is read, its Draft as HQ titles a change
 * (`displayChangeTitle`); with neither read, its number.
 */
import { WORK_CARD_WORDS } from "../phaseWords.ts";
import { displayChangeTitle } from "../projectFlow.ts";

/** The Work row as naming reads it; one HQ has not sent yet stands `unknown` and names nothing. */
export interface WorkTitleRow {
  readonly title: string;
  readonly state?: string | undefined;
}

export function workTitleOf(
  change: Parameters<typeof displayChangeTitle>[0] | number,
  row?: WorkTitleRow | null | undefined,
): string {
  if (row != null && row.state !== "unknown") return row.title;
  return typeof change === "number" ? WORK_CARD_WORDS.change(change) : displayChangeTitle(change);
}
