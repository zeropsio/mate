/**
 * A crew's run that reports to this conversation as a card of its own (`crewRunsIn`): the run Give
 * it a task started for a Board task, at its chapter's foot whatever else the chapter holds. It is
 * the crew's run card from its start to its end, the lead's plan with Accept and a question's
 * answer on it, and what a Needs you row of the crew's lands on (`crewRunCardId`).
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { use } from "react";

import { CrewRunCardView, useCrewRunNow } from "../ask/CrewRunCard";
import { useCrewReportFaces } from "../ask/CrewReport";
import { SightedCard } from "../ask/SightedCard";
import { useCrewTask } from "../../zerops/crew/useCrewRunTask";
import { usePanelDraws } from "./conversationWatch";
import { crewRunCardId } from "./conversationCards.logic";
import type { MessagesTimelineRow } from "./MessagesTimeline.logic";
import { TEXT_EDGE_OUT } from "./runTray";
import { TimelineCrewEndsCtx, TimelineRowCtx } from "./timelineContext";
import { crewRunEndKey } from "./useCrewRunEnds";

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
  row: { run },
  threadRef,
}: {
  readonly row: Extract<MessagesTimelineRow, { kind: "crew-run" }>;
  readonly threadRef: ScopedThreadRef;
}) {
  const { environmentId } = threadRef;
  // Named as the pill and the Crew tab name the run: its Board task, else the crew's brief.
  const title = useCrewTask(environmentId, run.taskId)?.title ?? run.title;
  const { card, dialog, ...actions } = useCrewRunNow({
    environmentId,
    crewId: run.crewId,
    threadRef,
    opensTab: usePanelDraws({ kind: "crew" }),
  });
  const { faces, onOpenChat } = useCrewReportFaces(environmentId, threadRef, run.crewId);
  const ended = use(TimelineCrewEndsCtx).get(crewRunEndKey(run.runId)) ?? null;
  if (card === null) return null;
  return (
    <div className={TEXT_EDGE_OUT}>
      <SightedCard cardId={crewRunCardId(run.runId)}>
        <CrewRunCardView
          {...actions}
          card={card}
          endedAt={ended?.at ?? null}
          faces={faces}
          onOpenChat={onOpenChat}
          title={title}
        />
      </SightedCard>
      {dialog}
    </div>
  );
}
