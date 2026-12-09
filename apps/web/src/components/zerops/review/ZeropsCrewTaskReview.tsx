/**
 * A crew piece's sheet: the one sheet of its work (`WorkSheet`) with no five-stop line of its own —
 * its holders row names it (its builder's face, "Piece 2/4", the lead who handed it out) — then
 * Now: the piece's steps (Built with how long it took, then the reader's Review with Accept), and
 * its folds: Checks, Brief, History (P41); ··· holds Drop it. Accept adds it to the Mate's code as
 * one commit, nothing shipped until the Mate ships it. A verdict the block draws no step for (a clash, a failing check, work on its way
 * in) says itself under Now, its own press with it: a clash or a failing check is the crewmate's
 * to fix, and the press hands it over with the crew's own ask.
 *
 * `CrewTaskReviewView` takes every read handed in, so the harness shows each state. A viewer
 * who may not run the task's crewmate (D6) reads it all, and its foot says why nothing is
 * offered — no *Add to Fen's code*, no ask to fix.
 */
import { crewTaskReview, type ReviewPress } from "@t3tools/client-runtime/zerops";
import type { ReviewTone } from "@t3tools/client-runtime/zerops/reviewVerdict";
import { pieceAt } from "@t3tools/client-runtime/zerops/work/pieceProcess";
import type {
  ProcessMate,
  ProcessPress,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import type { CrewLock } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import { crewPieceStory } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import {
  CREW_PROCESS_WORDS,
  CREW_ROW_VERBS,
  crewLockWords,
  crewRowVerbLine,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import {
  CREW_FINISHED_TASK_STATES,
  type CrewCommand,
  type CrewTask,
  type EnvironmentId,
} from "@t3tools/contracts";
import type { MateMarkState, MateTintId } from "@t3tools/shared/brand";
import { useState } from "react";

import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { useCrew } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { useCrewCommand } from "~/zerops/crew/useCrewCommand";
import type { ReviewTarget } from "~/zerops/review";
import { useNowMs } from "~/zerops/useNowMs";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

import { crewmateFace } from "../crew/CrewLeadPlan.logic";
import { MateFace, STATUS_BADGE_TONE } from "../primitives";
import { ProcessLine, StepPress } from "../process/ProcessLine";
import { useReviewWide, WorkSheet, WorkSheetChecksPassed, WorkSheetHistory } from "./WorkSheet";
import { crewLandCommand } from "./ZeropsReview.logic";
import { ReviewSection, useReviewFold } from "./ZeropsReviewSurface";

/** A verdict's tone as the card under Now washes it. */
const VERDICT_TONE = {
  ok: "ok",
  asks: "attention",
  attention: "attention",
  failed: "failed",
  busy: "busy",
  done: "default",
  quiet: "default",
} as const satisfies Record<ReviewTone, "default" | "ok" | "busy" | "attention" | "failed">;

/** What a check's state reads as beside its dot. */
const CHECK_WORD = { passed: "Passed", failed: "Failed", running: "Running" } as const;
const CHECK_TONE = { passed: "ok", failed: "failed", running: "busy" } as const;

export function ZeropsCrewTaskReview({
  target,
  titleId,
  onClose,
}: {
  readonly target: Extract<ReviewTarget, { readonly kind: "crew-task" }>;
  readonly titleId: string;
  readonly onClose: () => void;
}) {
  const { snapshot, view } = useCrew(target.environmentId);
  const access = useCrewAccess(target.environmentId, snapshot);
  const mate = useZeropsMate(target.environmentId);
  const row = view?.tasks.find((candidate) => candidate.task.id === target.taskId);
  const session = useZeropsSessionOptional();
  const nameOf = useHqPersonNames(session?.activeOrganization?.id);
  const now = useNowMs();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  if (snapshot === null || view === null || row === undefined) {
    return (
      <WorkSheet
        now={<Loading label="The crew" shape="line" />}
        onClose={onClose}
        title="Crew piece"
        titleId={titleId}
      />
    );
  }
  const { task, owner } = row;
  const pieces = [...view.tasks].sort((a, b) => a.task.number - b.task.number);
  const viewerId = session?.user?.id ?? "";
  const paths = snapshot.attention
    .filter((entry) => entry.kind === "conflict" && entry.taskId === task.id)
    .flatMap((entry) => entry.paths);
  const laneConflicts =
    owner?.crewmate.openTaskId === task.id && owner.crewmate.lane?.state === "conflicts";
  const face = crewmateFace(task.owner, owner);
  const lead = view.lead === null ? undefined : crewmateFace(view.lead.crewmate.handle, view.lead);
  const mateName = mate.kind === "mate" ? mate.mate.name : "the Mate";
  const story = crewPieceStory(task, snapshot.attention, {
    builder: face.name,
    lead: lead?.name,
    mate: mateName,
    person:
      task.createdBy === null || task.createdBy === viewerId
        ? "you"
        : (nameOf(task.createdBy) ?? "someone"),
  });
  return (
    <CrewTaskData
      conflicts={paths.length > 0 ? paths : laneConflicts ? ["the files it changed"] : []}
      environmentId={target.environmentId}
      builtMs={story.builtMs}
      face={face}
      history={story.history}
      // What adds the work or hands it back reaches its crewmate's login.
      lock={access.reach({ kind: "tasks", taskIds: [task.id] })}
      mateName={mateName}
      onClose={onClose}
      lead={lead}
      piece={{
        at: pieces.findIndex((candidate) => candidate.task.id === task.id) + 1,
        of: pieces.length,
      }}
      reader={{
        person: { id: viewerId, name: nameOf(viewerId) ?? "You" },
        now,
        clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat),
      }}
      task={task}
      titleId={titleId}
    />
  );
}

/** Where the review's own presses are placed, so their refusal reads back here. */
const REVIEW_ORIGIN = "review";

function CrewTaskData({
  environmentId,
  ...props
}: Omit<CrewTaskReviewViewProps, "press" | "pressedAt" | "onLand" | "onAsk"> & {
  readonly environmentId: EnvironmentId;
}) {
  const crewCommand = useCrewCommand(environmentId);
  const [press, setPress] = useState<ReviewPress>({ kind: "idle" });
  // The task's state when Land was pressed: the engine answers before the snapshot moves.
  const [pressedAt, setPressedAt] = useState<string | undefined>(undefined);
  // A refusal's sentence is the engine's own, and shows once its answer has been read.
  const refusal = crewCommand.errorAt(REVIEW_ORIGIN);
  if (press.kind === "refused" && press.reason.length === 0 && refusal !== null) {
    setPress({ kind: "refused", reason: refusal });
  }
  const land = async () => {
    setPressedAt(props.task.state);
    setPress({ kind: "running" });
    const result = await crewCommand.send(crewLandCommand(props.task), REVIEW_ORIGIN);
    setPress(result === null ? { kind: "refused", reason: "" } : { kind: "done" });
  };
  return (
    <CrewTaskReviewView
      {...props}
      onAsk={(command) => {
        void crewCommand.send(command, REVIEW_ORIGIN).then((result) => {
          if (result !== null) props.onClose();
        });
      }}
      onLand={() => {
        void land();
      }}
      press={
        press.kind === "refused" && press.reason.length === 0
          ? { kind: "refused", reason: "The crew didn't add it." }
          : press
      }
      pressedAt={pressedAt}
    />
  );
}

interface CrewTaskReviewViewProps {
  readonly task: CrewTask;
  /** The crewmate whose work it is. */
  readonly face: {
    readonly name: string;
    readonly tint: MateTintId | null;
    readonly face: MateMarkState;
  };
  /** The paths its copy conflicts on. */
  readonly conflicts: ReadonlyArray<string>;
  /** The Mate whose code the work goes into. */
  readonly mateName: string;
  readonly press: ReviewPress;
  /** The task's state when *Add to Fen's code* was pressed. */
  readonly pressedAt?: string | undefined;
  /** The task's crewmate is not this viewer's to run (D6): nothing is offered, and the foot says why. */
  readonly lock?: CrewLock | null;
  readonly titleId?: string | undefined;
  /** The crew's lead, who handed the piece out. */
  readonly lead?: CrewTaskReviewViewProps["face"] | undefined;
  /** Where it stands among its crew's pieces: "Piece 2/4". */
  readonly piece: { readonly at: number; readonly of: number };
  /** Who reads it: their own step is the one they act on. */
  readonly reader: ProcessReader;
  /** How long its builder took to build it (`crewPieceStory`). */
  readonly builtMs?: number | undefined;
  /** What happened to it, oldest first (`crewPieceStory`). */
  readonly history: ReadonlyArray<{ readonly words: string; readonly at: string }>;
  readonly onLand: () => void;
  /** Sends a crew command from the sheet: a conflict or a failed check handed back, Drop it. */
  readonly onAsk: (command: CrewCommand) => void;
  readonly onClose: () => void;
}

export function CrewTaskReviewView(props: CrewTaskReviewViewProps) {
  const { task, face, press } = props;
  const model = crewTaskReview({
    ownerName: face.name,
    mateName: props.mateName,
    state: task.state,
    check: task.check,
    diffStat: task.diffStat,
    conflicts: props.conflicts,
    waitingOn: task.waitingOn,
    landedCommit: task.landedCommit,
    reason: task.reason,
    press,
    pressedAt: props.pressedAt,
  });
  const lock = props.lock ?? null;
  const fix = lock === null ? model.verdict.fix : undefined;
  const primary = lock === null ? model.primary : undefined;
  // Work that went in offers nothing to anybody: its foot says so in its own words.
  const withheld =
    lock !== null && (model.primary !== undefined || model.verdict.fix !== undefined);
  const ask: CrewCommand | undefined =
    fix === undefined
      ? undefined
      : model.verdict.state === "land-conflict"
        ? { _tag: "askResolve", taskId: task.id }
        : { _tag: "askFix", taskId: task.id };
  const at = pieceAt(model.verdict.state, { offered: primary?.enabled === true });
  const builder: ProcessMate = {
    id: task.owner,
    name: face.name,
    tint: face.tint ?? "violet",
  };
  const onPress = (pressed: ProcessPress) => {
    if (pressed.act === "accept-piece") props.onLand();
  };
  const checksFold = useReviewFold();
  const briefFold = useReviewFold();
  const historyFold = useReviewFold();
  const wide = useReviewWide();
  // What ends it, in its ··· menu: Drop it, while it is not finished and is this reader's to run.
  const discard: CrewCommand = { _tag: "discard", taskId: task.id };
  const menu =
    lock !== null || CREW_FINISHED_TASK_STATES.has(task.state)
      ? undefined
      : [
          {
            label: CREW_ROW_VERBS.dropIt,
            tip: crewRowVerbLine("dropIt", props.mateName),
            destructive: true,
            onPress: () => props.onAsk(discard),
          },
        ];
  return (
    <WorkSheet
      frame={wide?.wide === true ? "wide" : "sheet"}
      menu={menu}
      onExpand={wide?.toggle}
      holders={
        <>
          {face.tint === null ? null : <MateFace size={20} state={face.face} tint={face.tint} />}
          <Badge>{`Piece ${String(props.piece.at)}/${String(props.piece.of)}`}</Badge>
          {props.lead?.tint == null ? null : (
            <MateFace size={16} state={props.lead.face} tint={props.lead.tint} />
          )}
        </>
      }
      now={
        at === undefined ? (
          <Card size="sm" tone={VERDICT_TONE[model.verdict.tone]} variant="wash">
            <Text render={<p />} variant="description">
              <span className="font-medium text-foreground">{model.verdict.title}</span>
              {model.verdict.why.length === 0 ? null : ` · ${model.verdict.why}`}
            </Text>
          </Card>
        ) : (
          <ProcessLine
            onPress={onPress}
            process={{
              process: "piece",
              id: task.id,
              builder,
              owner: props.reader.person,
              at,
              tookMs: props.builtMs,
            }}
            reader={props.reader}
            writing={press.kind === "running"}
            // The reader's Review offers Accept where the piece is theirs to add.
            yours={
              at === "review" && primary !== undefined ? (
                <StepPress
                  onPress={onPress}
                  press={{
                    act: "accept-piece",
                    label: WORK_PRESS_WORDS.accept,
                    tip: CREW_PROCESS_WORDS.acceptPieceTip(face.name),
                    look: "primary",
                    target: task.id,
                  }}
                />
              ) : null
            }
          />
        )
      }
      nowFoot={
        <>
          {press.kind === "refused" ? (
            <Failure cause={press.reason} role="alert" size="line" />
          ) : null}
          {at !== undefined && !withheld ? null : (
            <Text render={<p />} variant="remark">
              {withheld ? crewLockWords(lock.ownership) : model.consequence}
            </Text>
          )}
          {at !== undefined || (primary === undefined && ask === undefined) ? null : (
            <div className="flex flex-wrap items-center gap-2">
              {primary === undefined ? null : (
                <Button
                  disabled={!primary.enabled || press.kind === "running"}
                  onClick={props.onLand}
                  size="sm"
                  variant="primary"
                >
                  {press.kind === "running" ? <Spinner size="xs" /> : null}
                  {primary.label}
                </Button>
              )}
              {fix === undefined || ask === undefined ? null : (
                <Button
                  onClick={() => {
                    props.onAsk(ask);
                  }}
                  size="sm"
                  variant="secondary"
                >
                  {`Ask ${face.name} to ${fix.verb}`}
                </Button>
              )}
            </div>
          )}
        </>
      }
      onClose={props.onClose}
      title={task.title}
      titleId={props.titleId}
    >
      {task.check === null ? null : (
        <ReviewSection
          count={task.check.state === "passed" ? <WorkSheetChecksPassed count={1} /> : "1"}
          fold={checksFold}
          title="Checks"
        >
          <Badge dot tone={STATUS_BADGE_TONE[CHECK_TONE[task.check.state]]}>
            {CHECK_WORD[task.check.state]}
          </Badge>
        </ReviewSection>
      )}
      <ReviewSection fold={briefFold} title="Brief">
        <p className="text-body leading-5.5 text-pretty">{task.brief}</p>
        {task.doneWhen.length === 0 ? null : (
          <p className="text-body leading-5.5 text-pretty text-muted-foreground">
            Done when: {task.doneWhen}
          </p>
        )}
      </ReviewSection>
      {props.history.length === 0 ? null : (
        <ReviewSection count={String(props.history.length)} fold={historyFold} title="History">
          <WorkSheetHistory
            moments={props.history.map(({ words, at }) => ({
              words,
              at: props.reader.clock(at),
            }))}
          />
        </ReviewSection>
      )}
    </WorkSheet>
  );
}
