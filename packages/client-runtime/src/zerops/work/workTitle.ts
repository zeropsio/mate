/**
 * What a piece of work is called, wherever it is named: Needs you, the pill, the indicator above the
 * composer, its card, its sheet, its tab and every row that names a change. HQ's Work row says it
 * (`work:<key>.title`: its Board task's title where HQ links one, `Setup files` for the recipe
 * repository's change, else the change's own); before that row is read, its number. The client
 * derives no title of its own.
 */
import { changeWorkKey } from "@t3tools/shared/hqWork";

import { WORK_CARD_WORDS } from "../phaseWords.ts";

/** The Work row as naming reads it; one HQ has not sent yet stands `unknown` and names nothing. */
export interface WorkTitleRow {
  readonly title: string;
  readonly state?: string | undefined;
}

/** An application's Work rows by key, as the appWork projection reads them. */
export type WorkTitleRows = ReadonlyMap<string, WorkTitleRow>;

export function workTitleOf(
  change: number | { readonly number: number },
  row?: WorkTitleRow | null | undefined,
): string {
  if (row != null && row.state !== "unknown") return row.title;
  return WORK_CARD_WORDS.change(typeof change === "number" ? change : change.number);
}

/** A change's name, by its Work row among its application's rows (`workTitleOf`). */
export function changeWorkTitle(
  change: ({ readonly repo: string } | { readonly repository: string }) & {
    readonly number: number;
  },
  rows: WorkTitleRows | undefined,
): string {
  const repo = "repo" in change ? change.repo : change.repository;
  return workTitleOf(change, rows?.get(changeWorkKey(repo, change.number)));
}
