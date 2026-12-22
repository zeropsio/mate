/**
 * The Board showing some Mates' work alone: the Mates with work on it to pick from, and the Board
 * as it stands for the ones picked. The Backlog stays whole, as any Mate may take its tasks; every
 * other lane holds the work those Mates hold — a task one took, a change one made or was handed.
 */
import type { BoardChangesView, BoardView } from "./boardView";
import type { Lane } from "./taskBoard.logic";

/** A task's Mate, the one that took it; none before anyone did. */
const taskMate = (row: { readonly holder: { readonly projectId: string } | null }) =>
  row.holder?.projectId ?? null;

/** A change's Mate: the one that opened it, or the one it was handed to. */
const changeMate = (row: { readonly pull: { readonly mateProjectId: string } }) =>
  row.pull.mateProjectId;

/** Every Mate with work on the Board past its Backlog, the one with the most first, once each. */
export function boardMates(
  read: BoardView["read"],
  sections: NonNullable<BoardChangesView["read"]["sections"]> | undefined,
): ReadonlyArray<string> {
  const counts = new Map<string, number>();
  const add = (mate: string | null) => {
    if (mate !== null && mate !== "") counts.set(mate, (counts.get(mate) ?? 0) + 1);
  };
  if (read.state === "known")
    for (const [lane, rows] of Object.entries(read.board.lanes) as Array<
      [Lane, ReadonlyArray<{ readonly holder: { readonly projectId: string } | null }>]
    >)
      if (lane !== "queued") for (const row of rows) add(taskMate(row));
  for (const row of [
    ...(sections?.inProgress ?? []),
    ...(sections?.inReview ?? []),
    ...(sections?.merged ?? []),
    ...(sections?.dropped ?? []),
  ])
    add(changeMate(row));
  return [...counts].sort((left, right) => right[1] - left[1]).map(([mate]) => mate);
}

/** The Board as it stands for the picked Mates' work alone (none picked: everyone's, as it is). */
export function boardOfMates(
  board: BoardView,
  changes: BoardChangesView,
  picked: ReadonlyArray<string>,
): { readonly board: BoardView; readonly changes: BoardChangesView } {
  if (picked.length === 0) return { board, changes };
  const holds = (mate: string | null) => mate !== null && picked.includes(mate);
  const { read } = board;
  const lanes =
    read.state !== "known"
      ? undefined
      : (Object.fromEntries(
          Object.entries(read.board.lanes).map(([lane, rows]) => [
            lane,
            lane === "queued" ? rows : rows.filter((row) => holds(taskMate(row))),
          ]),
        ) as typeof read.board.lanes);
  const sections = changes.read.sections;
  const its = <Row extends { readonly pull: { readonly mateProjectId: string } }>(
    rows: ReadonlyArray<Row>,
  ) => rows.filter((row) => holds(changeMate(row)));
  return {
    board:
      lanes === undefined || read.state !== "known"
        ? board
        : { ...board, read: { ...read, board: { ...read.board, lanes } } },
    changes: {
      ...changes,
      read:
        sections === undefined
          ? changes.read
          : {
              ...changes.read,
              sections: {
                inProgress: its(sections.inProgress),
                inReview: its(sections.inReview),
                merged: its(sections.merged),
                dropped: its(sections.dropped),
              },
            },
    } as BoardChangesView,
  };
}
