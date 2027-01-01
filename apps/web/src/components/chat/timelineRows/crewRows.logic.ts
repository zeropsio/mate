import type { CrewSeam } from "@t3tools/contracts";
import { cardsDrawn } from "@t3tools/shared/agentCards";
import type { WorkLogEntry } from "../../../session-logic";
import { crewToldHoldsWords, crewToldOf } from "../../../zerops/crew/crewTold";
import { conversationTakes } from "../../../zerops/automatedMate.logic";
import type { ChatMessage } from "../../../types";
import type { ChapterTask } from "../chapterTask";
import type { MessagesTimelineRow } from "./row";

/** A crew seam's line, placed where the engine drew it. */
export function crewSeamRow(
  id: string,
  work: WorkLogEntry,
  seam: CrewSeam,
): Extract<MessagesTimelineRow, { kind: "crew-seam" }> {
  return { kind: "crew-seam", id, createdAt: work.createdAt, seam, words: work.label };
}

/** Words that hold a crew's card: a `crew-run` or `crew-ask` fence that drew one. */
const holdsCrewCard = (words: string): boolean =>
  cardsDrawn(words).some(({ kind, why }) => why === null && kind.startsWith("crew-"));

/** The take the Mate had the task by when it said `messageId`; a brief still queued is not it yet. */
function takeWhenSaid(
  messages: ReadonlyArray<ChatMessage>,
  messageId: string,
  taskId: string,
): number | undefined {
  const said = messages.findIndex(({ id }) => id === messageId);
  const before = messages.slice(0, said === -1 ? undefined : said);
  return conversationTakes(before.filter(({ queued }) => queued !== true))[taskId];
}

/**
 * Which taken Board tasks a crew's card stands for in the conversation, decided from its rows so
 * it holds after the run ended: a task whose chapter holds the Mate's words with a crew fence
 * (those rows: `cards`), or whose crew run stands as its own row here. That card is the task's
 * one card, titled by it; its chapter's heading and its Board card draw nothing. A card or a run of
 * a take older than the task's newest here (of its briefs, and the runs' own) stands for it no
 * more (`past`): the task was taken again since.
 */
export function crewCardTasks(
  rows: ReadonlyArray<MessagesTimelineRow>,
  chapters: ReadonlyMap<number, ChapterTask>,
  messages: ReadonlyArray<ChatMessage>,
): {
  readonly tasks: ReadonlySet<string>;
  readonly cards: ReadonlySet<number>;
  readonly past: ReadonlySet<number>;
} {
  const tasks = new Set<string>();
  const cards = new Set<number>();
  const past = new Set<number>();
  const newest = new Map(Object.entries(conversationTakes(messages)));
  for (const row of rows) {
    if (row.kind !== "crew-run" || row.run.taskId === null) continue;
    newest.set(row.run.taskId, Math.max(newest.get(row.run.taskId) ?? 0, row.run.take ?? 0));
  }
  for (const [index, { taskId }] of chapters) {
    const row = rows[index];
    if (row?.kind !== "message" || !holdsCrewCard(row.message.text)) continue;
    const own = takeWhenSaid(messages, row.message.id, taskId);
    // One whose brief names no take is of an earlier one only once a later brief or run names one.
    if ((own ?? 0) < (newest.get(taskId) ?? 0)) past.add(index);
    if (past.has(index)) continue;
    tasks.add(taskId);
    cards.add(index);
  }
  rows.forEach((row, index) => {
    if (row.kind !== "crew-run" || row.run.taskId === null) return;
    const { take, taskId } = row.run;
    if (take !== null && take < (newest.get(taskId) ?? 0)) past.add(index);
    else tasks.add(taskId);
  });
  return { tasks, cards, past };
}

/** A run's end report, as a crew card carries it. */
type RunEnd = NonNullable<
  NonNullable<Extract<MessagesTimelineRow, { kind: "crew-card" }>["task"]["typed"]>["runEnd"]
>;

/** The run a crew card's end report names; none for a report recorded before it named one. */
function reportedRun(row: MessagesTimelineRow | undefined): string | undefined {
  return row?.kind === "crew-card" ? row.task.typed?.runEnd?.run : undefined;
}

/**
 * The reports that stand right under their own run's card: that card says how the run ended, and
 * the answer under it is the turn its report woke, so the report draws no row of its own.
 */
export function reportsUnderTheirRun(
  rows: ReadonlyArray<MessagesTimelineRow>,
): ReadonlyArray<number> {
  return rows.flatMap((row, index) => {
    const run = reportedRun(row);
    const above = rows[index - 1];
    return run !== undefined && above?.kind === "crew-run" && above.run.runId === run
      ? [index]
      : [];
  });
}

/**
 * The crew's end reports a run's card already says, so the run says itself once: a report naming
 * the card whose press started the run (that card draws it), and one whose run has its card in the
 * conversation (`crewRunsIn`), loaded or not, so a report keeps one look however far back the
 * conversation is read. With no card of its run here, a report is a card of its own. A run
 * reported again (a stopped run's piece accepted afterwards lands, and its report is sent anew)
 * says itself where it first reported, with what its newest report says (`restated`); each later
 * report of it is the crew's one line.
 */
export function runReports(
  rows: ReadonlyArray<MessagesTimelineRow>,
  /** The runs that have their own card in the conversation, wherever it stands. */
  runCards: ReadonlySet<string>,
): {
  readonly told: ReadonlySet<number>;
  readonly restated: ReadonlyMap<number, RunEnd>;
} {
  const told = new Set<number>();
  const first = new Map<string, { readonly index: number; readonly receipt: RunEnd }>();
  const newest = new Map<string, RunEnd>();
  rows.forEach((row, index) => {
    const receipt = row.kind === "crew-card" ? row.task.typed?.runEnd : undefined;
    if (receipt === undefined) return;
    if (receipt.ask !== undefined || (receipt.run !== undefined && runCards.has(receipt.run)))
      told.add(index);
    if (receipt.run === undefined) return;
    newest.set(receipt.run, receipt);
    if (first.has(receipt.run)) told.add(index);
    else first.set(receipt.run, { index, receipt });
  });
  const restated = new Map<number, RunEnd>();
  for (const [run, { index, receipt }] of first) {
    const latest = newest.get(run);
    if (latest !== undefined && latest !== receipt) restated.set(index, latest);
  }
  return { told, restated };
}

/** The kinds that, naming no piece, are about the crew's run. */
const APART: ReadonlySet<string> = new Set(["message", "goal", "question"]);

/**
 * Which of the crew's messages open a piece and which are one line. A piece's title stands once over
 * all the crew says of it, until a message about another piece; in the Mate's own conversation the
 * person's words end it, since they are about something else. Written onto the rows in place.
 */
export function headCrewPieces(rows: MessagesTimelineRow[], inCrewmate: boolean): void {
  let open: string | null = null;
  for (const [index, row] of rows.entries()) {
    if (row.kind === "message" && row.message.role === "user" && !inCrewmate) open = null;
    if (row.kind !== "crew-card" || row.task.typed?.runEnd !== undefined) continue;
    const taskId = row.task.typed?.taskId ?? null;
    // A card from before cards were typed names its piece in its own first line.
    const heads = taskId === null ? row.task.typed === undefined : taskId !== open;
    // The run's own news to its lead ends the piece before it; showing a piece on dev does not.
    const apart = row.task.typed?.taskId === null && APART.has(row.task.typed.kind);
    if (taskId !== null || apart) open = taskId;
    rows[index] = {
      ...row,
      ...(heads ? { heads: true as const } : {}),
      ...(apart ? { apart: true as const } : {}),
      ...(row.task.typed?.said !== undefined || crewToldHoldsWords(crewToldOf(row.task))
        ? {}
        : { line: true as const }),
    };
  }
}
