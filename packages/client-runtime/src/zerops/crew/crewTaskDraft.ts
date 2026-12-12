/**
 * The Draft that holds a crew's task's work, derived from what the conversation and the crew say,
 * never recorded: the task's card at its proposal becomes that work's numbered row once the run is
 * over, and the Draft's own card draws the crew that built it.
 *
 * Pure: no I/O.
 */
import type { CrewRunEndReceipt } from "@t3tools/contracts";

export interface CrewTaskDraftInput {
  /** The open Draft the run worked in, by number; `null` for a run on main. */
  readonly worked: number | null;
  /** The run's end report in the conversation; `null` before it came. */
  readonly report: CrewRunEndReceipt | null;
  /**
   * The changes the Mate's run that the report woke left for the person (`changesLeftByTurn` of the
   * turn the report's message opened); empty for none, or where that run is not read.
   */
  readonly answered: ReadonlySet<number>;
}

/**
 * The Draft a crew's task's work is in, by number; `null` for none. Before its report, the Draft
 * its run works in. Once the report came, it decides: nothing added names none; one open Draft the
 * report says the work went into is that one, and several name none; a run that did not finish in
 * a Draft keeps its own. A run on main names no Draft of its own, so the work it landed is in the
 * one Draft the Mate opened in the run its report woke; none or several there name none. Never a
 * guess.
 */
export function crewTaskDraft(input: CrewTaskDraftInput): number | null {
  const { worked, report, answered } = input;
  if (report === null) return worked;
  const { end } = report;
  if (end.kind === "no-draft") return null;
  const onMain =
    worked === null &&
    (end.kind === "not-finished" ||
      (end.kind === "draft" && end.drafts.every((draft) => draft.number === undefined)));
  if (!onMain) {
    if (end.kind !== "draft") return worked;
    const [only, ...more] = end.drafts;
    return more.length === 0 ? (only.number ?? worked) : null;
  }
  // The Mate ships what the report names as landed from the run the report woke.
  if (report.landed.length === 0) return null;
  const [opened, ...others] = answered;
  return opened !== undefined && others.length === 0 ? opened : null;
}

/**
 * The crew whose task's work a Draft holds by the crew's end reports in a conversation
 * (`crewTaskDraft` of each, the Draft a run worked in read from where its report places its
 * landings): its id; `undefined` where no report leads there, or reports of several crews do.
 */
export function crewOfReportedDraft(
  ended: Iterable<Pick<CrewTaskDraftInput, "report" | "answered">>,
  number: number,
): string | undefined {
  const crews = new Set<string>();
  for (const { report, answered } of ended) {
    if (report?.crew === undefined) continue;
    const worked =
      report.places?.flatMap(({ place }) => (place.kind === "draft" ? [place.number] : []))[0] ??
      null;
    if (crewTaskDraft({ worked, report, answered }) === number) crews.add(report.crew);
  }
  const [only, ...more] = crews;
  return more.length === 0 ? only : undefined;
}
