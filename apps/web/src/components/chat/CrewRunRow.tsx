/**
 * A crew's run that reports to this conversation as a card of its own (`crewRunsIn`): the run Give
 * it a task started for a Board task, at its chapter's foot whatever else the chapter holds. While
 * its crew plans and builds it is the task's work card (`CrewWorkCard`: the lead's plan with Accept,
 * the pieces, Stop in its ···); starting, paused, at a limit or ended, the crew's run card. It is
 * what a Needs you row of the crew's lands on (`crewRunCardId`).
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { use } from "react";

import { CrewRunCardView, useCrewRunNow } from "../ask/CrewRunCard";
import { useCrewReportFaces } from "../ask/CrewReport";
import { CrewWorkCard, useCrewWork } from "../ask/CrewWorkCard";
import { SightedCard } from "../ask/SightedCard";
import { useCrewTask } from "../../zerops/crew/useCrewRunTask";
import { usePanelDraws } from "./conversationWatch";
import { crewRunCardId } from "./conversationCards.logic";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
import { TEXT_EDGE_OUT } from "./runTray";
import { TimelineRowCtx } from "./timelineContext";

export function CrewRunRow({
  row,
}: {
  readonly row: Extract<MessagesTimelineRow, { kind: "crew-run" }>;
}) {
  const { threadRef } = use(TimelineRowCtx);
  if (threadRef === null) return null;
  return <CrewRunHere row={row} threadRef={threadRef} />;
}

function CrewRunHere({
  row: { run, inChapter },
  threadRef,
}: {
  readonly row: Extract<MessagesTimelineRow, { kind: "crew-run" }>;
  readonly threadRef: ScopedThreadRef;
}) {
  const { environmentId } = threadRef;
  // Named as the pill and the Crew tab name the run: its Board task, else the crew's brief.
  const title = useCrewTask(environmentId, run.taskId)?.title ?? run.title;
  const work = useCrewWork({
    threadRef,
    ask: null,
    crewId: run.crewId,
    title,
    place: inChapter ? "chapter" : "chat",
  });
  const { card, dialog, ...actions } = useCrewRunNow({
    environmentId,
    crewId: run.crewId,
    threadRef,
    opensTab: usePanelDraws({ kind: "crew" }),
  });
  const { faces, onOpenChat } = useCrewReportFaces(environmentId, threadRef, run.crewId);
  if (work.card === null && card === null) return null;
  return (
    <div className={TEXT_EDGE_OUT}>
      <SightedCard cardId={crewRunCardId(run.runId)}>
        {work.card !== null ? (
          <CrewWorkCard card={work.card} work={work} />
        ) : card === null ? null : (
          <CrewRunCardView
            {...actions}
            card={card}
            faces={faces}
            onOpenChat={onOpenChat}
            title={title}
          />
        )}
      </SightedCard>
      {dialog}
    </div>
  );
}
