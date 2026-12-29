/**
 * A crew's task in its side panel: its lifecycle card in the expanded mode (`WorkCardSheet`), the
 * same answer the card draws (`crewOnCard`). Its head is the card's at the sheet's scale — its
 * seat's mark until a Draft numbers it, its title — with the card's path under it; then the crew's
 * one line, the reader's part and every piece under it, the very block the card holds
 * (`CrewLineBlock`); then what else the card says and offers, word for word and press for press; and
 * under a rule the folds: Used, what the task used of what it may use, and Brief, the task as its
 * Mate wrote it for the crew. Its ··· holds the
 * card's own quiet ways (Stop, Finish, Not now, the Mate alone). Once a Draft holds the
 * work, the change's own steps stand where the crew's words did (`change`).
 */
import {
  type CrewRunLimitPart,
  CREW_TASK_WORDS,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { ProcessMate, ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import { type ReactNode, useState } from "react";

import { Progress } from "../ui/progress";
import { Text } from "../ui/text";
import {
  ChangeCardExpanded,
  CrewLineBlock,
  HeadSeat,
  WorkPath,
  pressRefused,
} from "../zerops/process/ChangeCard";
import { ProcessLine } from "../zerops/process/ProcessLine";
import { WorkCardSheet } from "../zerops/review/WorkSheet";
import { WorkSheetAsk, WorkSheetNow } from "../zerops/review/workSheetDock";
import { ReviewSection, useReviewFold } from "../zerops/review/ZeropsReviewSurface";
import { TaskBrief } from "../zerops/TaskBrief";
import type { CrewTaskChange } from "./CrewChangeCard";
import { type CrewCardActions, type CrewOnCard, crewHoldsPieces } from "./crewOnCard.logic";
import {
  crewHasWords,
  CrewPresses,
  CrewProposed,
  CrewSays,
  crewSaysFirst,
  CrewTurn,
  useReplyDraft,
  CrewWords,
} from "./CrewWorker";

/** Time first, then what it spent, then the plan: how a person reads a task's use. */

export function CrewChangeSheet({
  title,
  crew,
  mate,
  app,
  reader,
  brief,
  usage,
  refused,
  actions,
  change,
  onClose,
  nowMs,
}: {
  readonly title: string;
  readonly crew: CrewOnCard;
  /** The Mate whose task it is, as its path's tips name it. */
  readonly mate: ProcessMate;
  /** The application's name, for the path's tips. */
  readonly app: string;
  readonly reader: ProcessReader;
  /** The task as its Mate wrote it for the crew; `null` where it wrote none. */
  readonly brief: string | null;
  /** Everything the task used of what it may use, while its run tells it. */
  readonly usage: ReadonlyArray<CrewRunLimitPart>;
  /** Why the last press did not take, until the next one. */
  readonly refused: string | null;
  readonly actions: CrewCardActions;
  /** The Draft that holds its work, once its Mate opened one. */
  readonly change?: CrewTaskChange | undefined;
  readonly onClose: () => void;
  /** The caller's clock, for a still picture of its progress. */
  readonly nowMs?: number | undefined;
}) {
  // Its pieces stand open while its crew is at them; once a Draft leads, behind its line.
  const [piecesOpen, setPiecesOpen] = useState(crew.leads && crewHoldsPieces(crew));
  const draftState = useReplyDraft();
  const usedFold = useReviewFold(false);
  const briefFold = useReviewFold(crew.offered);
  const leads = crew.leads || change === undefined;
  const run = crew.progress;
  const saysFirst = change === undefined && crew.lineUp === null && crewSaysFirst(crew);
  // Who does it, as the card draws it: the crew's one line and its pieces.
  const who: ReactNode =
    crew.lineUp === null ? (
      <div className="grid min-w-0 gap-2">
        {/* Over its line: beside seven faces a longer name has no room here. */}
        <Text render={<h4 />} truncate variant="heading">
          {crew.name}
        </Text>
        <CrewLineBlock
          actions={actions}
          crew={crew}
          named={false}
          whole
          onFold={() => setPiecesOpen(!piecesOpen)}
          open={piecesOpen}
          says={saysFirst ? <CrewSays actions={actions} crew={crew} listed={piecesOpen} /> : null}
          yours={null}
        />
      </div>
    ) : (
      <CrewProposed crew={crew} />
    );
  // What it asks the reader stands over all of that.
  const asks =
    leads && crew.waits ? (
      <WorkSheetAsk>
        <CrewTurn
          actions={actions}
          crew={crew}
          draftState={draftState}
          listed={crew.lineUp === null && piecesOpen}
        >
          {pressRefused(refused)}
        </CrewTurn>
      </WorkSheetAsk>
    ) : null;
  // Where it asks nothing, why their last press did not take stands under the crew.
  const said = asks === null ? pressRefused(refused) : null;
  // What the card says and offers beside that; with nothing of either, no room is held for it.
  const says =
    run !== null ||
    said !== null ||
    (!saysFirst &&
      (crewHasWords(crew) || (!crew.waits && (crew.reply !== null || crew.presses.length > 0))));
  const now =
    !leads || !says ? null : (
      <div className="grid min-w-0 gap-3">
        {saysFirst ? null : <CrewWords crew={crew} />}
        {run === null ? null : (
          <Progress
            at={run.at}
            estimateMs={run.usualMs ?? null}
            // Its stop turns above.
            glyph={false}
            identity={run.label}
            label={run.label}
            meter={run.meter}
            nowMs={nowMs}
            size="inline"
            startedAtMs={run.startedAt === undefined ? null : Date.parse(run.startedAt)}
            steps={run.steps}
          />
        )}
        {crew.waits || saysFirst ? null : <CrewPresses actions={actions} crew={crew} />}
        {said}
      </div>
    );
  return (
    <WorkCardSheet
      card={
        change === undefined ? (
          <>
            <WorkPath
              app={app}
              at={crew.offered || crew.over !== null ? null : 0}
              failed={crew.failed}
              mate={mate}
              worker={crew.pulse || crew.progress !== null ? "faceless" : undefined}
              waits={crew.waits}
            />
            {asks}
            <WorkSheetNow>
              {who}
              {now}
            </WorkSheetNow>
          </>
        ) : (
          <ChangeCardExpanded
            facts={change.facts}
            note={
              <>
                {asks}
                <WorkSheetNow>
                  {who}
                  {said}
                </WorkSheetNow>
              </>
            }
            leads={crew.leads}
            number={change.number}
            onPress={change.onPress}
            process={change.process}
            reader={reader}
            steps={(checks, yours) => (
              <ProcessLine
                onPress={change.onPress}
                process={change.process}
                reader={reader}
                run={checks}
                yours={yours}
              />
            )}
          />
        )
      }
      number={<HeadSeat number={change?.number} size="sheet" />}
      // The card's ··· ways, the same in the card expanded.
      menu={crew.menu.map((item) => ({
        label: item.label,
        onPress: () => actions.onMenu(item.action),
      }))}
      onClose={onClose}
      title={title}
    >
      {usage.length === 0 ? null : (
        <ReviewSection fold={usedFold} title={CREW_TASK_WORDS.used}>
          <dl className="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-6 gap-y-1.5 text-line">
            {usage.map((part) => (
              <div className="contents" key={part.kind}>
                <dt className="text-muted-foreground">{part.label}</dt>
                <dd
                  className={
                    part.reached
                      ? "m-0 font-medium text-status-attention-text tabular-nums"
                      : "m-0 text-foreground tabular-nums"
                  }
                >
                  {part.figure}
                  {part.stops === null ? null : (
                    <span className="font-normal text-muted-foreground">{`, ${part.stops}`}</span>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        </ReviewSection>
      )}
      {brief === null ? null : (
        <ReviewSection fold={briefFold} title="Brief">
          <TaskBrief surface={false} text={brief} />
        </ReviewSection>
      )}
    </WorkCardSheet>
  );
}
