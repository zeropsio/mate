/**
 * A crew piece's sheet: the one sheet of its work (`WorkCardSheet`) with no path of its own — a row
 * names it (its builder's face, "Piece 2/4", the lead who handed it out) — then where it stands: its
 * steps (Built with how long it took, then the reader's), or its reviewer's verdict; its presses at
 * the sheet's foot (Accept, and beside it what the builder's card in its conversation offers: Try it
 * and Ask <builder> to change it); and its folds: the builder's Report (open), Checks, Brief, History (P41); ··· holds Drop it. One
 * nobody has begun stands nowhere yet: its row says so, and its Brief, open, is the first thing under it. Accept adds it to the Mate's code as
 * one commit, nothing shipped until the Mate ships it. A verdict the block draws no step for (a clash, a failing check, work on its way
 * in) says itself in the steps' place, its own press at the foot: a clash or a failing check is the crewmate's
 * to fix, and the press hands it over with the crew's own ask.
 *
 * `CrewTaskReviewView` takes every read handed in, so the harness shows each state. A viewer
 * who may not run the task's crewmate (D6) reads it all, and its foot says why nothing is
 * offered — no *Add to Fen's code*, no ask to fix.
 */
import type { ReviewPress } from "@t3tools/client-runtime/zerops";
import type { ReviewTone } from "@t3tools/client-runtime/zerops/reviewVerdict";
import type {
  ProcessMate,
  ProcessPress,
  ProcessReader,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import { crewPieceRead } from "@t3tools/client-runtime/zerops/crew/crewPieceStands";
import {
  CREW_PROCESS_WORDS,
  CREW_ROW_VERBS,
  crewLockWords,
  crewRowVerbLine,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { WORK_PRESS_WORDS } from "@t3tools/client-runtime/zerops/phaseWords";
import type { MateMarkState, MateTintId } from "@t3tools/shared/brand";
import { CheckIcon, Undo2Icon } from "lucide-react";
import type { ComponentProps, ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button, InlineButton } from "~/components/ui/button";
import { Dot } from "~/components/ui/dot";
import { Failure } from "~/components/ui/failure";
import { Loading } from "~/components/ui/loading";
import { Spinner } from "~/components/ui/spinner";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";
import { useOpenReview, type ReviewTarget } from "~/zerops/review";
import { GitChangedFiles, GitDiffFiles } from "../gitBrowser/GitDiffFiles";
import {
  crewShownReview,
  crewTaskSheetVerdict,
  type CrewTaskSheet,
  useCrewPieceDiff,
  useCrewTaskPress,
  useCrewTaskSheet,
} from "~/zerops/useCrewTaskSheet";

import { CrewTryIt } from "../crew/CrewTryIt";
import { MateFace, STATUS_BADGE_TONE } from "../primitives";
import { ProcessLine, StepPress } from "../process/ProcessLine";
import { TaskBrief } from "../TaskBrief";
import { useReviewWide, WorkCardSheet, WorkSheetChecksPassed, WorkSheetHistory } from "./WorkSheet";
import { WorkSheetNow, WorkSheetPresses } from "./workSheetDock";
import { ReviewFailed, ReviewSection, useReviewFold } from "./ZeropsReviewSurface";

/** A verdict's tone as the dot before its words. */
const VERDICT_TONE = {
  ok: "success",
  asks: "warning",
  attention: "warning",
  failed: "danger",
  busy: "info",
  done: "neutral",
  quiet: "neutral",
} as const satisfies Record<ReviewTone, ComponentProps<typeof Dot>["tone"]>;

/** Where a piece stands in words, past its mark: a verdict and what it rests on. */
function Verdict({
  mark,
  head,
  why,
}: {
  readonly mark: ReactNode;
  readonly head: string;
  readonly why: string | null;
}) {
  return (
    <div className="flex min-w-0 items-start gap-2.5">
      <span className="flex h-lh shrink-0 items-center text-body">{mark}</span>
      <div className="grid min-w-0 gap-0.5">
        <Text render={<p />} variant="heading">
          {head}
        </Text>
        {why === null || why.length === 0 ? null : (
          <Text render={<p />} variant="description">
            {why}
          </Text>
        )}
      </div>
    </div>
  );
}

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
  const sheet = useCrewTaskSheet(target.environmentId, target.crewId, target.taskId);
  if (sheet === null) {
    return (
      <WorkCardSheet
        card={
          <WorkSheetNow>
            <Loading label="The crew" shape="line" />
          </WorkSheetNow>
        }
        onClose={onClose}
        title="Crew piece"
        titleId={titleId}
      />
    );
  }
  return (
    <CrewTaskData
      crewId={target.crewId}
      environmentId={target.environmentId}
      onClose={onClose}
      sheet={sheet}
      titleId={titleId}
    />
  );
}

function CrewTaskData({
  environmentId,
  crewId,
  sheet,
  titleId,
  onClose,
}: {
  readonly environmentId: Parameters<typeof useCrewTaskPress>[0];
  readonly crewId: string;
  readonly sheet: CrewTaskSheet;
  readonly titleId: string;
  readonly onClose: () => void;
}) {
  const changes = useCrewPieceDiff(environmentId, crewId, sheet.task.id);
  const presses = useCrewTaskPress(
    environmentId,
    crewId,
    sheet.task,
    changes,
    sheet.builderThread,
    onClose,
  );
  const openReview = useOpenReview();
  const { task } = sheet;
  const reviewed = sheet.reviews;
  return (
    <CrewTaskReviewView
      {...sheet}
      {...presses}
      changes={changes}
      onClose={onClose}
      onOpenReviewed={
        reviewed === null
          ? undefined
          : () => openReview({ kind: "crew-task", environmentId, crewId, taskId: reviewed.taskId })
      }
      titleId={titleId}
      tryIt={
        // As the builder's result row offers it: its work tried before it goes in.
        crewPieceRead(task).stage === "ready" ? (
          <CrewTryIt
            crewId={crewId}
            environmentId={environmentId}
            handle={task.owner}
            title={task.title}
          />
        ) : null
      }
    />
  );
}

interface CrewTaskReviewViewProps {
  readonly task: CrewTaskSheet["task"];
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
  /** The task's state when *Add to Fen's code* was pressed, and the version it named. */
  readonly pressedAt?: ReturnType<typeof useCrewTaskPress>["pressedAt"];
  /** The task's crewmate is not this viewer's to run (D6): nothing is offered, and the foot says why. */
  readonly lock?: CrewTaskSheet["lock"];
  readonly titleId?: string | undefined;
  /** The crew's lead, who handed the piece out. */
  readonly lead?: CrewTaskReviewViewProps["face"] | undefined;
  /** Where it stands among its run's pieces: "Piece 2/4"; `null` for a piece off the plan. */
  readonly piece: { readonly at: number; readonly of: number } | null;
  /** Who reads it: their own step is the one they act on. */
  readonly reader: ProcessReader;
  /** How long its builder took to build it (`crewPieceStory`). */
  readonly builtMs?: number | undefined;
  /** The crewmates who judge it (`CrewTaskSheet.judges`); none where its reader does. */
  readonly judges?: CrewTaskSheet["judges"] | undefined;
  /** Its crew adds it by itself (`CrewTaskSheet.addsItself`). */
  readonly addsItself?: boolean | undefined;
  /** What happened to it, oldest first (`crewPieceStory`). */
  readonly history: ReadonlyArray<{ readonly words: string; readonly at: string }>;
  readonly onLand: () => void;
  /** *Try it* beside Accept, where its work can be tried before it goes in. */
  readonly tryIt?: ReactNode;
  /** Why its Accept waits (`CrewTaskSheet.acceptWaits`); none where it may be pressed. */
  readonly acceptWaits?: CrewTaskSheet["acceptWaits"] | undefined;
  /** Its reviewer's verdict and notes (`CrewTaskSheet.review`). */
  readonly review?: CrewTaskSheet["review"] | undefined;
  /** Why its builder's copy did not start on dev (`CrewTaskSheet.showFailed`). */
  readonly showFailed?: string | null | undefined;
  /** A review piece's piece (`CrewTaskSheet.reviews`): its verdict links there. */
  readonly reviews?: CrewTaskSheet["reviews"] | undefined;
  /** Opens the sheet of the piece a review piece reviews; absent where nothing opens it. */
  readonly onOpenReviewed?: (() => void) | undefined;
  /** What the piece changes, read when Changes opens (`useCrewPieceDiff`); absent in a harness. */
  readonly changes?: ReturnType<typeof useCrewPieceDiff> | undefined;
  /** *Ask <builder> to change it* beside Accept; `null` where its builder has no conversation yet. */
  readonly onChange?: (() => void) | null;
  /** Sends a crew command from the sheet: a conflict or a failed check handed back, Drop it. */
  readonly onAsk: ReturnType<typeof useCrewTaskPress>["onAsk"];
  readonly onClose: () => void;
}

export function CrewTaskReviewView(props: CrewTaskReviewViewProps) {
  const { task, face, press } = props;
  const lock = props.lock ?? null;
  const { model, fix, primary, withheld, ask, at, discard, waits, notBegun } = crewTaskSheetVerdict(
    {
      task,
      ownerName: face.name,
      mateName: props.mateName,
      conflicts: props.conflicts,
      press,
      pressedAt: props.pressedAt,
      lock,
      acceptWaits: props.acceptWaits ?? null,
      judges: props.judges ?? null,
      reviewsName: props.reviews?.name ?? null,
    },
  );
  const builder: ProcessMate = {
    id: task.owner,
    name: face.name,
    tint: face.tint ?? "violet",
  };
  const onPress = (pressed: ProcessPress) => {
    if (pressed.act === "accept-piece") props.onLand();
  };
  // A piece its reviewer judged says that verdict first, its box and the presses that follow from
  // it: Accept, Try it, Ask to change it where it passed; Accept what it has so far where it
  // went back.
  const review = props.review ?? null;
  const judged = crewShownReview(review, crewPieceRead(task).stage, press);
  const notesFold = useReviewFold();
  const reason = waits === null ? null : <Text variant="description">{waits}</Text>;
  const reviewPresses =
    at === "review" && primary !== undefined ? (
      <>
        {reason}
        <StepPress
          onPress={onPress}
          press={{
            act: "accept-piece",
            disabled: !primary.enabled || press.kind === "running",
            label: WORK_PRESS_WORDS.accept,
            tip: CREW_PROCESS_WORDS.acceptPieceTip(face.name),
            look: "primary",
            target: task.id,
          }}
        />
        {props.tryIt}
        {props.onChange == null ? null : (
          <Tooltip>
            <TooltipTrigger render={<Button onClick={props.onChange} size="sm" variant="ghost" />}>
              {WORK_PRESS_WORDS.change(face.name)}
            </TooltipTrigger>
            <TooltipPopup className="max-w-xs">
              {CREW_PROCESS_WORDS.changePieceTip(face.name)}
            </TooltipPopup>
          </Tooltip>
        )}
      </>
    ) : null;
  const anyway =
    primary === undefined ? null : (
      <>
        {reason}
        <Tooltip>
          <TooltipTrigger
            render={
              <Button
                disabled={!primary.enabled || press.kind === "running"}
                onClick={props.onLand}
                size="sm"
                variant="secondary"
              />
            }
          >
            {press.kind === "running" ? <Spinner size="xs" /> : null}
            {CREW_PROCESS_WORDS.acceptAnyway(face.name)}
          </TooltipTrigger>
          <TooltipPopup className="max-w-xs">{model.consequence}</TooltipPopup>
        </Tooltip>
      </>
    );
  const reportFold = useReviewFold(true);
  const changesFold = useReviewFold();
  const checksFold = useReviewFold();
  const briefFold = useReviewFold(notBegun !== null);
  const historyFold = useReviewFold();
  const wide = useReviewWide();
  // What ends it, in its ··· menu: Drop it, while it is not finished and is this reader's to run.
  const menu =
    discard === undefined
      ? undefined
      : [
          {
            label: CREW_ROW_VERBS.dropIt,
            tip: crewRowVerbLine("dropIt", props.mateName),
            destructive: true,
            onPress: () => props.onAsk(discard),
          },
        ];
  // The piece's presses where no step of its line holds them.
  const presses =
    judged !== null ? (
      judged.sentBack ? (
        anyway
      ) : (
        reviewPresses
      )
    ) : (at !== undefined && at !== "building") ||
      (primary === undefined && ask === undefined) ? null : (
      <>
        {reason}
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
      </>
    );
  const consequence = (at === undefined && judged === null && notBegun === null) || withheld;
  return (
    <WorkCardSheet
      frame={wide?.wide === true ? "wide" : "sheet"}
      menu={menu}
      onExpand={wide?.toggle}
      card={
        <>
          <div className="flex min-w-0 items-center gap-2.5">
            {face.tint === null ? null : <MateFace size={20} state={face.face} tint={face.tint} />}
            {props.piece === null ? null : (
              <Badge>{`Piece ${String(props.piece.at)}/${String(props.piece.of)}`}</Badge>
            )}
            {notBegun === null ? null : (
              <Text className="min-w-0 truncate" render={<span />} variant="meta">
                {notBegun}
              </Text>
            )}
            {props.lead?.tint == null ? null : (
              <MateFace size={16} state={props.lead.face} tint={props.lead.tint} />
            )}
          </div>
          <WorkSheetNow>
            {notBegun !== null ? null : judged !== null ? (
              <Verdict
                head={judged.head}
                mark={
                  judged.sentBack ? (
                    <Undo2Icon aria-hidden="true" className="size-4 text-status-failed" />
                  ) : (
                    <CheckIcon aria-hidden="true" className="size-4 text-status-ok" />
                  )
                }
                why={judged.note}
              />
            ) : at === undefined ? (
              <Verdict
                head={model.verdict.title}
                mark={
                  <Dot
                    pulse={model.verdict.tone === "busy"}
                    tone={VERDICT_TONE[model.verdict.tone]}
                  />
                }
                why={model.verdict.why}
              />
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
                  checkedSince:
                    task.check?.startedAt === undefined
                      ? undefined
                      : Date.parse(task.check.startedAt),
                  ...(task.check?.state === "passed" ? { checked: true } : {}),
                  ...(props.judges == null ? {} : { reviewer: props.judges }),
                  ...(props.addsItself === true ? { into: props.mateName } : {}),
                }}
                reader={props.reader}
                writing={press.kind === "running"}
                // The reader's Review offers Accept where the piece is theirs to add.
                yours={reviewPresses}
              />
            )}
          </WorkSheetNow>
          {presses === null ? null : <WorkSheetPresses>{presses}</WorkSheetPresses>}
        </>
      }
      foot={
        props.showFailed == null && props.reviews == null && !consequence ? undefined : (
          <>
            {props.showFailed == null ? null : <Failure cause={props.showFailed} size="line" />}
            {/* A review piece is done with its verdict: it links to the piece that verdict moved. */}
            {props.reviews == null || props.onOpenReviewed === undefined ? null : (
              <InlineButton onClick={props.onOpenReviewed} tone="muted">
                {props.reviews.name}
              </InlineButton>
            )}
            {!consequence ? null : (
              <Text render={<p />} variant="remark">
                {withheld && lock !== null ? crewLockWords(lock.ownership) : model.consequence}
              </Text>
            )}
          </>
        )
      }
      onClose={props.onClose}
      title={task.title}
      titleId={props.titleId}
    >
      {review?.notes == null ? null : (
        <ReviewSection fold={notesFold} title={review.notes.title}>
          <p className="text-body leading-5.5 text-pretty whitespace-pre-line">
            {review.notes.report}
          </p>
        </ReviewSection>
      )}
      {task.report === null || task.report.trim() === "" ? null : (
        <ReviewSection fold={reportFold} title="Report">
          <p className="text-body leading-5.5 text-pretty whitespace-pre-line">{task.report}</p>
        </ReviewSection>
      )}
      {props.changes === undefined || task.diffStat === null ? null : (
        <ReviewSection
          count={
            props.changes.read.kind === "read" ? String(props.changes.read.files.length) : undefined
          }
          fold={{
            open: changesFold.open,
            onToggle: () => {
              const read = props.changes?.read.kind;
              if (!changesFold.open && (read === "unread" || read === "failed"))
                props.changes?.load();
              changesFold.onToggle();
            },
          }}
          title="Changes"
        >
          <PieceChanges changes={props.changes} taskId={task.id} />
        </ReviewSection>
      )}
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
        <TaskBrief
          surface={false}
          text={
            task.doneWhen.length === 0
              ? task.brief
              : `${task.brief}\n\n**Done when:** ${task.doneWhen}`
          }
        />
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
    </WorkCardSheet>
  );
}

/** The piece's change, file by file, as a commit's page draws one; bounded where the Mate cut it. */
function PieceChanges({
  changes,
  taskId,
}: {
  readonly changes: ReturnType<typeof useCrewPieceDiff>;
  readonly taskId: string;
}) {
  const { read, load } = changes;
  if (read.kind === "failed")
    return <ReviewFailed onRetry={load} reason={read.words} what="The changes couldn't be read." />;
  if (read.kind !== "read")
    return (
      <Text render={<p />} variant="description">
        Reading the changes…
      </Text>
    );
  return (
    <div className="flex min-w-0 flex-col gap-3">
      {read.truncated ? (
        <Text render={<p />} variant="note">
          Too large to show whole: the last files are left out.
        </Text>
      ) : null}
      <GitDiffFiles
        className="h-[60vh] min-h-0"
        files={read.files}
        later={NO_LATER}
        onAgain={load}
        onLoad={() => {}}
        renderHeader={(jump) => (
          <GitChangedFiles
            files={read.files}
            filesTruncated={read.truncated}
            onJump={jump}
            totalFiles={read.files.length}
          />
        )}
        sha={`crew-piece:${taskId}`}
      />
    </div>
  );
}

/** No hunks are left for later: the Mate answers each file whole. */
const NO_LATER: Parameters<typeof GitDiffFiles>[0]["later"] = new Map();
