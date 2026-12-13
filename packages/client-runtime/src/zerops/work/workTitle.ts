/**
 * What a piece of work is called, wherever it is named: Needs you, the pill, the indicator above the
 * composer, its card, its sheet, its tab and every row that names a change. HQ's Work title says it
 * (its Board task's title where HQ links one, `Setup files` for the recipe repository's change, else
 * the change's own): a listed piece's `app-work` row, a named change's own record (`change.work`),
 * a release's recorded changes. Before that is read, its number. The client derives no title of its
 * own.
 *
 * Before a Draft, HQ holds a Work only for a Board task: work taken from the Board is called by
 * that task's title, and work asked in the chat has no name yet, only the person's request, which
 * every surface sets apart from a title (`draftlessName`).
 */
import { WORK_CARD_WORDS } from "../phaseWords.ts";

/** The Work as naming reads it; one HQ has not sent yet stands `unknown` and names nothing. */
export interface WorkTitleRow {
  readonly title: string;
  readonly state?: string | undefined;
}

export function workTitleOf(
  change: number | { readonly number: number },
  row?: WorkTitleRow | null | undefined,
): string {
  if (row != null && row.state !== "unknown") return row.title;
  return WORK_CARD_WORDS.change(typeof change === "number" ? change : change.number);
}

/** A change's name, by the Work verdict on its own record (`workTitleOf`). */
export function changeWorkTitle(change: {
  readonly number: number;
  readonly work?: WorkTitleRow | undefined;
}): string {
  return workTitleOf(change, change.work);
}

/**
 * What work with no Draft yet is known by: the Board task it was taken from, a name; else only the
 * person's own request, which is no title. `more` is the request whole, where it says more than
 * `words` do: what its sheet shows under them.
 */
export type DraftlessName = {
  readonly kind: "task" | "request";
  readonly words: string;
  readonly more?: string | undefined;
};

/**
 * What work with no Draft yet is known by (`DraftlessName`): its Board task's title where it
 * stands in a taken task's chapter, else the first line of the request that began it.
 */
export function draftlessName(request: string, taskTitle: string | undefined): DraftlessName {
  const whole = request.trim();
  const words = taskTitle ?? whole.split("\n")[0] ?? "";
  return {
    kind: taskTitle === undefined ? "request" : "task",
    words,
    ...(whole === "" || whole === words ? {} : { more: whole }),
  };
}
