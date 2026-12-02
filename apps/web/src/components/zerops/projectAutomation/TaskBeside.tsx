/**
 * One Board task beside the conversation that names it (the side panel's `task` tab): the Board's
 * own task panel (`TaskPanel`) over the Board's own read (`useAppBoard`), its head ending in the
 * way to the task on the Board's page. A task the Board no longer holds says so; the tab closes it.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { Link } from "@tanstack/react-router";
import { ArrowRightIcon, SquareKanbanIcon } from "lucide-react";

import { useRightPanelStore } from "~/rightPanelStore";

import { Button } from "../../ui/button";
import { EmptyState } from "../../ui/empty";
import { Failure } from "../../ui/failure";
import { Loading } from "../../ui/loading";
import type { BoardView } from "./boardView";
import { useAppBoard } from "./ProjectAutomation";
import { boardRows, TaskPanel } from "./TaskPanel";

export function TaskBeside({
  groupId,
  taskId,
  threadRef,
}: {
  readonly groupId: string;
  readonly taskId: string;
  /** The conversation it stands beside: a task it names opens beside it too. */
  readonly threadRef: ScopedThreadRef;
}) {
  const { board } = useAppBoard(groupId);
  const view: BoardView = {
    ...board,
    selected: taskId,
    onPick: (id) => {
      useRightPanelStore.getState().openTask(threadRef, { groupId, taskId: id });
    },
  };
  return <TaskBesideView board={view} groupId={groupId} taskId={taskId} />;
}

/** The tab drawn from the Board's read: the task's panel, or why it is not there. */
export function TaskBesideView({
  board,
  groupId,
  taskId,
}: {
  readonly board: BoardView;
  readonly groupId: string;
  readonly taskId: string;
}) {
  const rows = boardRows(board);
  const row = rows.get(taskId);
  const toBoard = (
    <Button
      render={<Link params={{ groupId }} search={{ task: taskId }} to="/group/$groupId/board" />}
      size="sm"
      variant="ghost"
    >
      Open on the Board
      <ArrowRightIcon aria-hidden="true" />
    </Button>
  );
  if (row !== undefined)
    return <TaskPanel board={board} headEnd={toBoard} key={row.id} row={row} rows={rows} />;
  const { read } = board;
  return (
    <div className="flex h-full min-h-0 min-w-0 flex-col" data-zerops-surface="task-beside">
      <div className="flex min-h-13 shrink-0 items-center justify-end ps-5 pe-3">{toBoard}</div>
      {read.state === "reading" ? (
        <Loading label="The task" shape="room" />
      ) : read.state === "failed" ? (
        <div className="px-5">
          <Failure
            action={
              <Button onClick={board.onReadAgain} size="sm" variant="ghost">
                Try again
              </Button>
            }
            cause={read.words}
            role="alert"
            size="line"
          />
        </div>
      ) : (
        <EmptyState mark={<SquareKanbanIcon aria-hidden="true" />}>
          {read.state === "none"
            ? "You can’t read this Board."
            : "This task is no longer on the Board."}
        </EmptyState>
      )}
    </div>
  );
}
