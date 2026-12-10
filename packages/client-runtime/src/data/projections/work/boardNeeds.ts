/**
 * The Board's Needs you (docs/architecture/project-board.md §2, §4): what HQ asks the reader in one
 * application, each pointing to its card with the words of its row's state.
 */
import { changeWorkKey, workReference } from "@t3tools/shared/hqWork";

import {
  madeWorkState,
  rowStateView,
  type RowState,
  type RowStateView,
} from "../../../zerops/work/rowState.ts";
import type { BoardChangeRow, NeedAct, NeedOnBoard, BoardRow } from "./index.ts";

/** What of a task row Needs you reads. */
export type NeedTaskRow = Pick<BoardRow, "id" | "title" | "view" | "state"> & {
  readonly change: Pick<NonNullable<BoardRow["change"]>, "said" | "work"> | null;
};

/** What of a change row Needs you reads. */
export type NeedChangeRow = Pick<BoardChangeRow, "title" | "numberLabel" | "view" | "rowState"> & {
  readonly pull: Pick<BoardChangeRow["pull"], "repository" | "number">;
};

/** What HQ asks the reader of one work: its Work key and, where its Work row holds it, its title. */
export interface NeedAsk {
  readonly sourceKey: string;
  readonly card?: { readonly title: string } | undefined;
}

/**
 * What a Needs you item's press does in the card it opens, by its row's state: a question is
 * answered, a Draft to accept or a change to merge is reviewed, anything else is opened.
 */
export function needAct(state: RowState | null | undefined): NeedAct {
  switch (state?.s) {
    case "asks":
      return "answer";
    case "accept":
    case "merge":
      return "review";
    default:
      return "open";
  }
}

/**
 * Each ask of the reader as Needs you lists it: the card it opens (a task's own until it made a
 * change in Mate, that change's from then on), its title and number as its row says them, and its
 * row's state as the reader reads it. An ask whose work no row holds waits on the reader by HQ's
 * word alone.
 */
export function boardNeedsOf(
  asks: ReadonlyArray<NeedAsk>,
  tasks: ReadonlyArray<NeedTaskRow>,
  changes: ReadonlyArray<NeedChangeRow>,
  readerId: string | undefined,
): ReadonlyArray<NeedOnBoard> {
  const byTask = new Map(tasks.map((row) => [row.id, row]));
  const byChange = new Map(
    changes.map((row) => [changeWorkKey(row.pull.repository, row.pull.number), row]),
  );
  const madeBy = new Map(
    tasks.flatMap((row) => {
      const made = row.change?.work;
      return made == null ? [] : [[changeWorkKey(made.repo, made.number), row] as const];
    }),
  );
  const waitsOnReader = (): RowStateView =>
    rowStateView(
      { s: "waits", of: { kind: "person", person: { id: readerId ?? "", name: "you" } } },
      readerId,
    );
  return asks.map((ask): NeedOnBoard => {
    const reference = workReference(ask.sourceKey);
    const change = byChange.get(ask.sourceKey);
    if (change !== undefined) {
      // The row the Board draws for it: the task's that made it, where its run failed.
      const maker = madeBy.get(ask.sourceKey);
      const made = madeWorkState(
        { named: change.rowState, view: change.view },
        maker === undefined ? undefined : { named: maker.state, view: maker.view },
      );
      return {
        key: ask.sourceKey,
        title: change.title,
        number: change.numberLabel,
        view: made.view ?? waitsOnReader(),
        act: needAct(made.named),
      };
    }
    const task = reference.task === null ? madeBy.get(ask.sourceKey) : byTask.get(reference.task);
    if (task !== undefined) {
      const made = task.change?.work;
      return {
        key: made == null ? ask.sourceKey : changeWorkKey(made.repo, made.number),
        title: task.title,
        number: task.change?.said ?? null,
        view: task.view ?? waitsOnReader(),
        act: needAct(task.state),
      };
    }
    return {
      key: ask.sourceKey,
      title: ask.card?.title ?? "A task",
      number: reference.change === null ? null : `#${String(reference.change.number)}`,
      view: waitsOnReader(),
      act: "open",
    };
  });
}
