import { jobsListStands } from "../backgroundLine.logic";
import type { ChapterTask } from "../chapterTask";
import { rowChapters } from "./chapters.logic";
import { headedTask } from "./openers.logic";
import { crewCardTasks, headCrewPieces, runReports } from "./crewRows.logic";
import { isMateProse, rowGap } from "./gaps.logic";
import type { TimelineRowsInput } from "./input";
import type { MessagesTimelineRow, CardSlice } from "./row";

/** The rows as they stand by one another: the room above each, its card's slice, its task's chapter. */
export function placedRows(
  rows: MessagesTimelineRow[],
  cardRanges: ReadonlyArray<readonly [start: number, end: number]>,
  input: Pick<TimelineRowsInput, "alongside" | "crewRuns" | "crewmate"> &
    Partial<Pick<TimelineRowsInput, "timelineEntries">>,
): MessagesTimelineRow[] {
  const cards = new Map<number, CardSlice>();
  const whole = new Set<number>();
  const over = new Map<number, string>();
  const listed = new Set<number>();
  for (const [start, end] of cardRanges) {
    const head = rows[start];
    const finished =
      head?.kind === "record" && head.status !== null && !head.live ? head.turnKey : undefined;
    for (let index = start; index < end; index += 1) {
      cards.set(index, index === start ? "top" : index === end - 1 ? "bottom" : "middle");
      if (finished !== undefined) over.set(index, finished);
    }
    // Nothing under the line but what runs alongside, while nothing does.
    const body = rows.slice(start + 1, end - 1);
    const bare =
      rows[start]?.kind === "record" &&
      body.every(
        (row) => row.kind === "working" && row.incidents.length === 0 && input.alongside !== true,
      );
    if (bare) {
      for (let index = start; index < end; index += 1) whole.add(index);
    }
    const lists = rows
      .slice(start, end)
      .some(
        (row) =>
          row.kind === "background" && row.jobs !== undefined && jobsListStands(row, "folded"),
      );
    if (lists) for (let index = start; index < end; index += 1) listed.add(index);
  }
  // A finished run's answer, the row right after its card, stands in that card; of several said
  // one after another, the first.
  const worded = new Set<number>();
  for (const [start, end] of cardRanges) {
    const answer = rows[end];
    if (!over.has(start) || answer === undefined || !isMateProse(answer)) continue;
    for (let index = start; index <= end; index += 1) worded.add(index);
  }
  // A finished run with nothing under its line is that line alone: it heads its answer the same.
  rows.forEach((row, index) => {
    const answer = rows[index + 1];
    if (row.kind === "work-line" && !row.live && answer !== undefined && isMateProse(answer)) {
      worded.add(index);
      worded.add(index + 1);
    }
  });
  // The answers in a task's chapter (`rowChapters`), the Board task each stands in where HQ names
  // it, and those a newer chapter's heading follows.
  const underTask = new Set<number>();
  const chapters = new Map<number, ChapterTask>();
  const older = new Set<number>();
  const lastHeading = rows.findLastIndex((row) => headedTask(row) !== null);
  // The person's last request: every answer above it was asked past.
  const lastAsk = rows.findLastIndex(
    (row) => row.kind === "message" && row.message.role === "user",
  );
  const lastAskRow = rows[lastAsk];
  const askedSince = lastAskRow?.kind === "message" ? String(lastAskRow.message.id) : undefined;
  // Work with no Draft yet under a task's heading is that task's.
  const taskWork = new Map<number, { readonly title: string; readonly taskId: string | null }>();
  rowChapters(rows).forEach((chapter, index) => {
    if (chapter !== null && rows[index]!.kind === "draftless-work")
      taskWork.set(index, { title: chapter.task.source.title, taskId: chapter.task.taskId });
    if (chapter === null || !isMateProse(rows[index]!)) return;
    underTask.add(index);
    const { taskId, source } = chapter.task;
    if (taskId === null) return;
    chapters.set(index, { taskId, title: source.title, source });
    if (index < lastHeading) older.add(index);
  });
  const {
    tasks: crewTasks,
    cards: taskCards,
    past: takenAgain,
  } = crewCardTasks(
    rows,
    chapters,
    (input.timelineEntries ?? []).flatMap((entry) =>
      entry.kind === "message" ? [entry.message] : [],
    ),
  );
  for (const [index, chapter] of chapters)
    if (takenAgain.has(index)) chapters.set(index, { ...chapter, takenAgain: true });
  const heldByCrew = (taskId: string | null | undefined) =>
    taskId != null && crewTasks.has(taskId) ? { crewCard: true as const } : {};
  const { told: toldByRunCard, restated } = runReports(
    rows,
    new Set((input.crewRuns ?? []).map((run) => run.runId)),
  );
  for (const [index, runEnd] of restated) {
    const row = rows[index];
    if (row?.kind === "crew-card" && row.task.typed !== undefined)
      rows[index] = { ...row, task: { ...row.task, typed: { ...row.task.typed, runEnd } } };
  }
  headCrewPieces(rows, input.crewmate === true);
  return rows.map((row, index) => {
    const card = cards.get(index);
    // A card's edge is not a row of the conversation: the row after it keeps
    // the room it kept after the card's last row.
    const previous = rows[index - 1]?.kind === "card-end" ? rows[index - 2] : rows[index - 1];
    // Answers said one after another are one speaker's messages in a row, as a chat groups them:
    // under one name, a block apart, the copy line and time under the last only.
    const next = rows[index + 1];
    if (isMateProse(row) && next !== undefined && isMateProse(next) && row.kind === "message") {
      return {
        ...row,
        showAssistantMeta: false,
        gap: worded.has(index) ? "none" : rowGap(previous, row),
        ...(card === undefined ? {} : { card }),
        ...(whole.has(index) ? { cardWhole: true as const } : {}),
        ...(over.has(index) ? { cardOver: over.get(index)! } : {}),
        ...(listed.has(index) ? { cardListed: true as const } : {}),
        ...(worded.has(index) ? { cardWords: true as const } : {}),
        ...(underTask.has(index) ? { underTask: true as const } : {}),
        ...(chapters.has(index) ? { chapterTask: chapters.get(index)! } : {}),
        ...(taskCards.has(index) ? { taskCard: true as const } : {}),
        ...(older.has(index) ? { olderChapter: true as const } : {}),
        ...(index < lastAsk && askedSince !== undefined ? { askedSince } : {}),
      };
    }
    const saidBelow =
      row.kind === "message" &&
      row.message.waitsFor?.on === "agent" &&
      next?.kind === "record" &&
      next.now?.kind === "starting";
    return {
      ...row,
      ...(saidBelow ? { saidBelow: true as const } : {}),
      gap:
        row.kind === "card-end" || (worded.has(index) && isMateProse(row))
          ? "none"
          : rowGap(previous, row),
      ...(card === undefined ? {} : { card }),
      ...(whole.has(index) ? { cardWhole: true as const } : {}),
      ...(over.has(index) ? { cardOver: over.get(index)! } : {}),
      ...(listed.has(index) ? { cardListed: true as const } : {}),
      ...(worded.has(index) ? { cardWords: true as const } : {}),
      ...(underTask.has(index) && row.kind === "message" ? { underTask: true as const } : {}),
      ...(chapters.has(index) && row.kind === "message"
        ? { chapterTask: chapters.get(index)! }
        : {}),
      ...(taskCards.has(index) && row.kind === "message" ? { taskCard: true as const } : {}),
      ...(row.kind === "task-ask" ? heldByCrew(row.taskId) : {}),
      ...(row.kind === "board-request" ? heldByCrew(row.task?.taskId ?? row.putTaskId) : {}),
      ...(row.kind === "board-put" ? heldByCrew(row.taskId) : {}),
      ...(row.kind === "crew-run" && takenAgain.has(index) ? { takenAgain: true as const } : {}),
      ...(older.has(index) && row.kind === "message" ? { olderChapter: true as const } : {}),
      ...(index < lastAsk && askedSince !== undefined && isMateProse(row) && row.kind === "message"
        ? { askedSince }
        : {}),
      ...(row.kind === "crew-card" && toldByRunCard.has(index)
        ? { toldByRunCard: true as const }
        : {}),
      ...(row.kind === "draftless-work" && taskWork.has(index)
        ? { ofTask: taskWork.get(index)! }
        : {}),
    };
  });
}
