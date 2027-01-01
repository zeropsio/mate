import { cardsDrawn } from "@t3tools/shared/agentCards";
import { rowGap } from "./gaps.logic";
import { opens } from "./openers.logic";
import type { MessagesTimelineRow, RunStatus } from "./row";

type CrewCardRow = Extract<MessagesTimelineRow, { kind: "crew-card" }>;

/** What only happened beside the run: it stands under the errand's line as it stood under the run. */
const BESIDE: ReadonlySet<MessagesTimelineRow["kind"]> = new Set([
  "seam",
  "crew-seam",
  "crew-run",
  "board-put",
  "notice",
  "up-next",
  "after-work",
  "mate-wait",
]);

/** A run that broke off, or that somebody stopped: what it leaves is the person's to see. */
const brokeOff = (status: RunStatus | null): boolean =>
  status !== null &&
  (status.stoppedBy !== undefined ||
    (status.brokeOff !== undefined &&
      status.brokeOff.quiet !== true &&
      status.brokeOff.settled !== true));

/** How a row of an errand's run stands: the run's own work, beside it, or for the person. */
function standing(row: MessagesTimelineRow): "work" | "beside" | "person" {
  switch (row.kind) {
    case "record":
      return row.now?.kind === "waiting" ||
        row.items.some((item) => item.kind === "question" || item.kind === "person") ||
        brokeOff(row.status)
        ? "person"
        : "work";
    case "work-line":
      return brokeOff(row) ? "person" : "work";
    case "message":
      return row.change !== undefined ||
        (row.report?.cards?.length ?? 0) > 0 ||
        cardsDrawn(row.message.text).length > 0
        ? "person"
        : "work";
    case "outcome":
      return (row.outcome.cards?.length ?? 0) > 0 ? "person" : "work";
    case "event":
      return row.event.type === "change-notice" || row.event.type === "release"
        ? "beside"
        : row.event.type === "compaction"
          ? "work"
          : "person";
    case "working":
    case "card-end":
    case "background":
    case "work":
    case "operation":
      return "work";
    default:
      return BESIDE.has(row.kind) ? "beside" : "person";
  }
}

/** The turn a run's line is of; `null` for any other row. */
const turnOf = (row: MessagesTimelineRow): string | null =>
  row.kind === "record" ? row.turnKey : row.kind === "work-line" ? row.stretchKey : null;

/**
 * Where the run the errand at `ask` opened ends: at what opens next, or at the line of another run,
 * which nothing here opened (one a background job woke).
 */
function runEnd(rows: ReadonlyArray<MessagesTimelineRow>, ask: number): number {
  let turn: string | null = null;
  for (let index = ask + 1; index < rows.length; index += 1) {
    const row = rows[index]!;
    const of = turnOf(row);
    if (opens(row) || (of !== null && turn !== null && of !== turn)) return index;
    turn ??= of;
  }
  return rows.length;
}

/** The line of the run `parts` are: who worked, and for how long. */
const statusOf = (parts: ReadonlyArray<MessagesTimelineRow>): RunStatus | null =>
  parts.reduce<RunStatus | null>(
    (found, row) =>
      row.kind === "work-line" ? row : row.kind === "record" ? (row.status ?? found) : found,
    null,
  );

/** The errand `ask` opens, with the rows of its run up to what opens next; `null`: it stands open. */
function errandOf(
  ask: CrewCardRow,
  run: ReadonlyArray<MessagesTimelineRow>,
  next: MessagesTimelineRow | undefined,
): { readonly errand: MessagesTimelineRow; readonly beside: MessagesTimelineRow[] } | null {
  // What the person said into the run, its answer is theirs too.
  if (next?.kind === "message" && next.aside) return null;
  const parts: MessagesTimelineRow[] = [];
  const beside: MessagesTimelineRow[] = [];
  for (const row of run) {
    const stands = standing(row);
    if (stands === "person") return null;
    (stands === "work" ? parts : beside).push(row);
  }
  const { id, createdAt, task } = ask;
  return {
    errand: { kind: "crew-errand", id, createdAt, ask: task, status: statusOf(parts), parts },
    beside,
  };
}

/**
 * The Mate's conversation with each errand of its crew's as one line: what a crewmate asked for and
 * the Mate's run and answer, which are written to that crewmate, fold into it. An errand that holds
 * something for the person (a question, an approval, a card, a change, a run that broke off) stands
 * open as any turn does. The rows come placed (`placedRows`); a line's room is read anew.
 */
export function crewErrands(rows: MessagesTimelineRow[]): MessagesTimelineRow[] {
  const out: MessagesTimelineRow[] = [];
  let moved = false;
  const put = (row: MessagesTimelineRow) => {
    const above = out.at(-1);
    const previous = above?.kind === "card-end" ? out.at(-2) : above;
    out.push(moved ? { ...row, gap: rowGap(previous, row) } : row);
    moved = false;
  };
  for (let index = 0; index < rows.length; index += 1) {
    const row = rows[index]!;
    // What it asks: a Draft it has the Mate open is the person's, and so is why none could be.
    if (row.kind !== "crew-card" || row.task.typed?.kind !== "question") {
      put(row);
      continue;
    }
    const end = runEnd(rows, index);
    const found = errandOf(row, rows.slice(index + 1, end), rows[end]);
    if (found === null) {
      put(row);
      continue;
    }
    for (const line of [found.errand, ...found.beside]) {
      moved = true;
      put(line);
    }
    moved = true;
    index = end - 1;
  }
  return out;
}
