import { crewSavedLine } from "@t3tools/client-runtime/zerops/crew/phrases";
import { foldRepeatedFailures } from "~/lib/conversationGrammar";
import { reportsUnderTheirRun } from "./crewRows.logic";
import { isCrewRule, isRestartRow } from "./gaps.logic";
import type { MessagesTimelineRow } from "./row";

/**
 * A crew's notes joined to what they belong to, so none stands adrift between turns. What became
 * of a task goes to the foot of the answer over it (`taskOutcomes`). A save's note (its job or the
 * crew's goal changed) goes onto the dated line beside it (`notes`), else onto the save's note
 * before it; alone, it stays and is drawn as a rule. The rows written anew are replaced in place;
 * the rows that go are returned.
 */
function foldCrewNotes(rows: MessagesTimelineRow[]): ReadonlyArray<number> {
  const dated = (row: MessagesTimelineRow | undefined) =>
    row?.kind === "seam" && (row.seam === "day" || row.seam === "gap") ? row : undefined;
  const drops: number[] = [];
  // The last row that stays (a card's edge is no row of the conversation), and the task whose
  // heading the rows stand under.
  let kept = -1;
  let chapter: string | null = null;
  // A piece it was handed says at its own foot that its work went in, and when.
  const saidAtFoot = new Set(
    rows.flatMap((row) =>
      row.kind === "builder-piece" && row.handed === true ? [row.taskId] : [],
    ),
  );
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    if (row.kind === "card-end") continue;
    if (row.kind === "crew-card") chapter = row.task.typed?.taskId ?? null;
    if (row.kind === "crew-seam") {
      const before = kept === -1 ? undefined : rows[kept];
      const { seam } = row;
      if (seam.seam === "landed" && saidAtFoot.has(seam.taskId)) {
        drops.push(index);
        continue;
      }
      if (
        (seam.seam === "landed" || seam.seam === "closed") &&
        before?.kind === "message" &&
        before.message.role === "assistant"
      ) {
        rows[kept] = {
          ...before,
          taskOutcomes: [
            ...(before.taskOutcomes ?? []),
            { id: row.id, seam, words: row.words, untitled: chapter === seam.taskId },
          ],
        };
        drops.push(index);
        continue;
      }
      if (seam.seam === "saved") {
        const note = crewSavedLine(row.words);
        const over = dated(before);
        if (over !== undefined) {
          rows[kept] = { ...over, notes: [...(over.notes ?? []), note] };
          drops.push(index);
          continue;
        }
        // The dated line after it, past the other notes saved with it.
        let after = index + 1;
        while (after < rows.length && isCrewRule(rows[after]!)) after += 1;
        const under = dated(rows[after]);
        if (under !== undefined) {
          rows[after] = { ...under, notes: [...(under.notes ?? []), note] };
          drops.push(index);
          continue;
        }
        if (before !== undefined && before.kind === "crew-seam" && isCrewRule(before)) {
          rows[kept] = { ...before, words: `${crewSavedLine(before.words)} · ${note}` };
          drops.push(index);
          continue;
        }
      }
    }
    kept = index;
  }
  return drops;
}

/** A line across the conversation that says when, or that it started afresh, and nothing else. */
function isBareLine(row: MessagesTimelineRow): boolean {
  return row.kind === "seam" || isRestartRow(row);
}

/**
 * The day's and the pause's lines that date nothing: one left last (or with only the end's notices
 * after it) because the entry it was drawn for drew no row, and one right before another such
 * line. A line of time stands only before a row it dates.
 */
export function idleSeamDrops(rows: ReadonlyArray<MessagesTimelineRow>): ReadonlyArray<number> {
  const idle = (row: MessagesTimelineRow | undefined) =>
    row?.kind === "seam" && (row.seam === "day" || row.seam === "gap");
  const drops: number[] = [];
  for (const [index, row] of rows.entries()) {
    if (!idle(row)) continue;
    const next = rows[index + 1];
    if (next === undefined || next.kind === "notice" || idle(next)) drops.push(index);
  }
  return drops;
}

/**
 * The rows a stack of bare lines drops: lines nothing stands between say what the last of each
 * kind says. A crewmate's earlier conversations come in as restarts with nothing drawn between
 * them, and they stood as a ladder of the same line — "Nov 6", "It started afresh" three times, a
 * time, "It started afresh" again. Of a stack its last restart stays, and of its dates the last
 * day, else the last time; where the import cut and where the person left off stay as they are.
 */
function bareLineDrops(rows: ReadonlyArray<MessagesTimelineRow>): ReadonlySet<number> {
  const drops = new Set<number>();
  let start = 0;
  while (start < rows.length) {
    if (!isBareLine(rows[start]!)) {
      start += 1;
      continue;
    }
    let end = start;
    while (end < rows.length && isBareLine(rows[end]!)) end += 1;
    const stack = Array.from({ length: end - start }, (_, offset) => start + offset);
    const restarts = stack.filter((index) => isRestartRow(rows[index]!));
    for (const index of restarts.slice(0, -1)) drops.add(index);
    const seamOf = (index: number) => {
      const row = rows[index]!;
      return row.kind === "seam" ? row.seam : null;
    };
    const dates = stack.filter((index) => seamOf(index) === "day" || seamOf(index) === "gap");
    const kept = dates.findLast((index) => seamOf(index) === "day") ?? dates.at(-1);
    for (const index of dates) if (index !== kept) drops.add(index);
    start = end;
  }
  return drops;
}

/**
 * The same failure one after another (`foldRepeatedFailures`): its first line stands, counting
 * them and when the last came; the rest go. Says which rows go.
 */
function foldFailureRows(rows: MessagesTimelineRow[]): ReadonlySet<number> {
  const drops = new Set<number>();
  const failures = rows.map((row) => {
    if (row.kind !== "event" || row.event.type !== "failed") return null;
    const { words, changeRefusal } = row.event;
    return changeRefusal === undefined ? words : `${words}: ${changeRefusal.error}`;
  });
  for (const run of foldRepeatedFailures(failures)) {
    const first = rows[run.index]!;
    const last = rows[run.last]!;
    if (first.kind !== "event" || first.event.type !== "failed") continue;
    if (last.kind !== "event" || last.event.type !== "failed") continue;
    const { next, again } = last.event;
    rows[run.index] = {
      ...first,
      event: {
        ...first.event,
        ...(next === undefined ? {} : { next }),
        ...(again === undefined ? {} : { again }),
        times: run.times,
        lastAt: last.createdAt,
      },
    };
    for (let index = run.index + 1; index <= run.last; index += 1) drops.add(index);
  }
  return drops;
}

/** The notices of a person's comment no card quotes: the comment's own line says it, so its row would be a gap. */
const commentNotices = (rows: ReadonlyArray<MessagesTimelineRow>): ReadonlySet<number> =>
  new Set(
    rows.flatMap((row, index) =>
      row.kind === "mate-message" && row.item.kind === "notice" && "commentId" in row.item.about
        ? [index]
        : [],
    ),
  );

/** Takes out the rows that go; the cards' ranges move with them. */
function dropRows(
  rows: MessagesTimelineRow[],
  cardRanges: Array<readonly [start: number, end: number]>,
  drops: ReadonlySet<number>,
): void {
  if (drops.size > 0) {
    const before = (index: number) => [...drops].filter((dropped) => dropped < index).length;
    for (const [at, [start, end]] of cardRanges.entries()) {
      cardRanges[at] = [start - before(start), end - before(end)];
    }
    for (const index of [...drops].toSorted((a, b) => b - a)) rows.splice(index, 1);
  }
}

/** Folds what the rows say twice and takes out the rows that go. */
export function dropFolded(
  rows: MessagesTimelineRow[],
  cardRanges: Array<readonly [start: number, end: number]>,
): void {
  // First, so a day or a time said over one alone goes with it.
  dropRows(rows, cardRanges, commentNotices(rows));
  dropRows(
    rows,
    cardRanges,
    new Set([
      ...bareLineDrops(rows),
      ...foldFailureRows(rows),
      ...foldCrewNotes(rows),
      ...idleSeamDrops(rows),
      ...reportsUnderTheirRun(rows),
    ]),
  );
}
