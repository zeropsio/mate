/**
 * A crew's run that reports to this conversation as a card of its own (`crewRunsIn`): the run Give
 * it a task started for a Board task, at its chapter's foot whatever else the chapter holds. It is
 * the task's lifecycle card with the crew as its worker (`CrewRunChangeCard`), the lead's plan
 * with Accept and a question's answer on it, and what a Needs you row of the crew's lands on (`crewRunCardId`).
 * It is the task's one card there (`crewCardTasks`): its chapter's heading draws nothing, so the
 * card carries the task's press and ways (`TaskHeadWays`), unless the task was taken again since.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { use, useRef } from "react";

import { CrewRunChangeCard, useCrewRunNow } from "../ask/CrewRunCard";
import { useCrewReportFaces } from "../ask/CrewReport";
import { TaskHeadWays, type TaskWaysRead } from "../zerops/TaskHeadWays";
import { useCrewTaskFrame } from "../ask/useCrewTaskCard";
import { SightedCard } from "../ask/SightedCard";
import { useCrewTask } from "../../zerops/crew/useCrewRunTask";
import { crewRunCardId } from "./conversationCards.logic";
import { CrewCardRoom, useCrewCardRoomKept } from "./CrewCardRoom";
import type { MessagesTimelineRow } from "./timelineRows/row";
import { TEXT_EDGE_OUT } from "./runTray";
import { TimelineRowCtx } from "./timelineContext";

export function CrewRunRow({
  row,
}: {
  readonly row: Extract<MessagesTimelineRow, { kind: "crew-run" }>;
}) {
  const { threadRef, routeThreadKey } = use(TimelineRowCtx);
  if (threadRef === null) return null;
  if (row.run.coming === true)
    return (
      <div className={TEXT_EDGE_OUT}>
        <CrewCardRoom room={routeThreadKey} title={row.run.title} />
      </div>
    );
  return <CrewRunHere conversation={routeThreadKey} row={row} threadRef={threadRef} />;
}

function CrewRunHere({
  conversation,
  row: { id, run, takenAgain },
  threadRef,
}: {
  readonly conversation: string;
  readonly row: Extract<MessagesTimelineRow, { kind: "crew-run" }>;
  readonly threadRef: ScopedThreadRef;
}) {
  const { environmentId } = threadRef;
  // Named as the pill and the Crew tab name the run: its Board task, else the crew's brief.
  const task = useCrewTask(environmentId, run.taskId);
  const title = task?.title ?? run.title;
  const { card, dialog, endedAt, ...actions } = useCrewRunNow({
    environmentId,
    crewId: run.crewId,
    runId: run.runId,
  });
  const { faces, onOpenChat, faceOpens } = useCrewReportFaces(environmentId, threadRef, run.crewId);
  const cardRef = useRef<HTMLDivElement>(null);
  useCrewCardRoomKept(id, conversation, cardRef, card !== null);
  const frame = useCrewTaskFrame(environmentId);
  if (card === null) return null;
  const drawn = (taskWays: TaskWaysRead | undefined) => (
    <CrewRunChangeCard
      {...actions}
      taskWays={taskWays}
      card={card}
      endedAt={endedAt}
      frame={frame}
      faces={faces}
      faceOpens={faceOpens}
      onOpenChat={onOpenChat}
      title={title}
      task={{
        key: `${environmentId}:run:${run.runId}`,
        chapterTask: run.taskId,
        brief: null,
      }}
    />
  );
  return (
    <div className={TEXT_EDGE_OUT} ref={cardRef}>
      <SightedCard cardId={crewRunCardId(run.runId)}>
        {task?.source == null || takenAgain === true ? (
          drawn(undefined)
        ) : (
          <TaskHeadWays
            conversationId={threadRef.threadId}
            environmentId={environmentId}
            task={task.source}
            taskId={task.taskId}
            take={run.take}
          >
            {drawn}
          </TaskHeadWays>
        )}
      </SightedCard>
      {dialog}
    </div>
  );
}
