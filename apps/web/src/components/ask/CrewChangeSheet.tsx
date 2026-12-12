/**
 * A crew's task in its side panel: its lifecycle card in the expanded mode (`WorkCardSheet`), the
 * same answer the card draws (`crewOnCard`). Its head is the card's at the sheet's scale — its
 * dashed `#–` until a Draft, its title — with the card's path under it; then the crew as a crew is
 * drawn everywhere, its name over its line-up at 44, each face at what it is at; then what the
 * card says and offers the reader, word for word and press for press; and under a rule the folds:
 * Pieces, every piece of the plan with who builds it and where it stands, Used, what the task used
 * of what it may use, and Brief, the task as its Mate wrote it for the crew. Its ··· holds the
 * card's own quiet ways (Stop, Finish, Not now, the Mate alone). Once a Draft holds the
 * work, the change's own steps stand where the crew's words did (`change`).
 */
import type { CrewLineUpReader } from "@t3tools/client-runtime/zerops/crew/crewLineUp";
import {
  type CrewRunLimitPart,
  CREW_TASK_WORDS,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { CHANGE_CARD_WORDS } from "@t3tools/client-runtime/zerops/work/changeCard";
import type { ProcessMate, ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import type { ReactNode } from "react";

import { Chip } from "../ui/chip";
import { Progress } from "../ui/progress";
import { ChangeCardExpanded, NumberChip, WorkPath } from "../zerops/process/ChangeCard";
import { ProcessLine } from "../zerops/process/ProcessLine";
import { WorkCardSheet } from "../zerops/review/WorkSheet";
import { ReviewSection, useReviewFold } from "../zerops/review/ZeropsReviewSurface";
import { TaskBrief } from "../zerops/TaskBrief";
import type { CrewTaskChange } from "./CrewChangeCard";
import { type CrewCardActions, type CrewOnCard, crewLineUpSeats } from "./crewOnCard.logic";
import { CrewPieceList, CrewPresses, CrewProposed, CrewWords } from "./CrewWorker";

/** Time first, then what it spent, then the plan: how a person reads a task's use. */

export function CrewChangeSheet({
  title,
  crew,
  mate,
  reader,
  app,
  you,
  brief,
  usage,
  actions,
  change,
  onClose,
  nowMs,
}: {
  readonly title: string;
  readonly crew: CrewOnCard;
  readonly mate: ProcessMate;
  readonly reader: ProcessReader;
  readonly app: string;
  /** Who reviews while no crewmate does. */
  readonly you: CrewLineUpReader | null;
  /** The task as its Mate wrote it for the crew; `null` where it wrote none. */
  readonly brief: string | null;
  /** Everything the task used of what it may use, while its run tells it. */
  readonly usage: ReadonlyArray<CrewRunLimitPart>;
  readonly actions: CrewCardActions;
  /** The Draft that holds its work, once its Mate opened one. */
  readonly change?: CrewTaskChange | undefined;
  readonly onClose: () => void;
  /** The caller's clock, for a still picture of its progress. */
  readonly nowMs?: number | undefined;
}) {
  // Its pieces stand open while its crew is at them; once a Draft leads, behind their heading.
  const piecesFold = useReviewFold(crew.leads && crew.pieces.length > 0);
  const usedFold = useReviewFold(false);
  const briefFold = useReviewFold(crew.offered);
  const leads = crew.leads || change === undefined;
  const who: ReactNode = (
    <div className="pt-2">
      <CrewProposed
        crew={crew}
        {...(crew.lineUp === null ? { seats: crewLineUpSeats(crew), you } : {})}
      />
    </div>
  );
  const run = crew.progress;
  // What the card says and offers; with nothing of either, no room is held for it.
  const says =
    crew.over !== null ||
    crew.notice !== null ||
    crew.notes.length > 0 ||
    run !== null ||
    crew.reply !== null ||
    crew.presses.length > 0;
  const now =
    !leads || !says ? null : (
      <div className="grid min-w-0 gap-3 pt-3">
        <CrewWords crew={crew} />
        {run === null ? null : (
          <Progress
            at={run.at}
            estimateMs={run.usualMs ?? null}
            identity={run.label}
            label={run.label}
            meter={run.meter}
            nowMs={nowMs}
            size="inline"
            startedAtMs={run.startedAt === undefined ? null : Date.parse(run.startedAt)}
            steps={run.steps}
          />
        )}
        <CrewPresses actions={actions} crew={crew} />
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
              pulse={crew.pulse}
              reader={reader}
              waits={crew.waits}
            />
            {who}
            {now}
          </>
        ) : (
          <ChangeCardExpanded
            facts={change.facts}
            note={who}
            number={change.number}
            onPress={(press) => change.onPress(press.act)}
            process={change.process}
            reader={reader}
            steps={(checks, yours) => (
              <ProcessLine
                onPress={(press) => change.onPress(press.act)}
                process={change.process}
                reader={reader}
                run={checks}
                yours={yours}
              />
            )}
            waits={change.waits}
          />
        )
      }
      number={
        change === undefined ? (
          <Chip form="unnumbered" muted size="lg">
            {CHANGE_CARD_WORDS.unnumbered}
          </Chip>
        ) : (
          <NumberChip number={change.number} size="sheet" />
        )
      }
      // The card's ··· ways, the same in the card expanded.
      menu={crew.menu.map((item) => ({
        label: item.label,
        onPress: () => actions.onMenu(item.action),
      }))}
      onClose={onClose}
      title={title}
    >
      {crew.pieces.length === 0 ? null : (
        <ReviewSection
          count={String(crew.pieces.filter((piece) => piece.counts).length)}
          fold={piecesFold}
          title={CREW_TASK_WORDS.pieces}
        >
          <CrewPieceList all crew={crew} onPiece={actions.onPiece} />
        </ReviewSection>
      )}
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
