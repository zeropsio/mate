/**
 * A crew piece's sheet, read on the web: the piece, its crewmate and lead as faces, what happened to
 * it, who reads it and what its presses send. The sheet's view only draws what this answers.
 */
import {
  crewTaskReview,
  type CrewTaskReviewInput,
  type ReviewPress,
} from "@t3tools/client-runtime/zerops";
import type { CrewLock } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import {
  crewPieceOrdinal,
  crewPieceRead,
  crewRunWorkOf,
} from "@t3tools/client-runtime/zerops/crew/crewPieceStands";
import { crewPieceStory, crewRunRead } from "@t3tools/client-runtime/zerops/crew/crewRunStanding";
import {
  crewPieceReview,
  type CrewReviewSnapshot,
} from "@t3tools/client-runtime/zerops/crew/crewReview";
import { pieceAt } from "@t3tools/client-runtime/zerops/work/pieceProcess";
import { crewPieceFiles } from "@t3tools/client-runtime/zerops/crew/crewPieceDiff";
import type { GitCommitFile } from "@t3tools/shared/hqGitBrowse/commit";
import { crewAcceptWaits } from "@t3tools/client-runtime/zerops/crew/builderWork";
import type { PieceProcess, ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import { listWords } from "@t3tools/shared/listWords";
import {
  recordedPersonId,
  type CrewCommand,
  type CrewTask,
  type EnvironmentId,
  type ScopedThreadRef,
  type ThreadId,
} from "@t3tools/contracts";
import { scopeThreadRef } from "@t3tools/client-runtime/environment";
import {
  CREW_PROCESS_WORDS,
  crewPossessive,
  crewReviewVerdict,
  crewShowFailedWords,
  crewTaskName,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";

import { useComposerDraftStore } from "~/composerDraftStore";
import { buildThreadRouteParams } from "~/threadRoutes";
import { askedDraft } from "~/zerops/useAskMate";
import { useClientSettings } from "~/hooks/useSettings";
import { formatDayAwareTimestamp } from "~/timestampFormat";
import { crewmateFace, type CrewmateFace } from "~/zerops/crew/crewmateFace";
import { useCrew } from "~/zerops/crew/useCrew";
import { useCrewAccess } from "~/zerops/crew/useCrewAccess";
import { crewPressFailedWords, useCrewCommand } from "~/zerops/crew/useCrewCommand";
import { useNowMs } from "~/zerops/useNowMs";
import { useHqPersonNames } from "~/zerops/useZeropsMateOwners";
import { useZeropsMate } from "~/zerops/useZeropsMates";
import { useZeropsSessionOptional } from "~/zerops/ZeropsSessionProvider";

/** What a crew piece's sheet shows, once its crew has been read. */
export interface CrewTaskSheet {
  readonly task: CrewTask;
  /** The crewmate whose work it is. */
  readonly face: CrewmateFace;
  /** Its builder's conversation, where *Ask <builder> to change it* is written; `null` before one. */
  readonly builderThread: ThreadId | null;
  /** The crew's lead, who handed the piece out. */
  readonly lead: CrewmateFace | undefined;
  /** The paths its copy conflicts on. */
  readonly conflicts: ReadonlyArray<string>;
  /** The Mate whose code the work goes into. */
  readonly mateName: string;
  /** The task's crewmate is not this viewer's to run (D6). */
  readonly lock: CrewLock | null;
  /** Where it stands among its run's pieces, as the run's card counts them (`crewPieceOrdinal`). */
  readonly piece: { readonly at: number; readonly of: number } | null;
  /** Who reads it: their own step is the one they act on. */
  readonly reader: ProcessReader;
  /** How long its builder took to build it. */
  readonly builtMs: number | undefined;
  /** The crewmates who judge it, or will once it is checked; `null` where that is its reader. */
  readonly judges: NonNullable<PieceProcess["reviewer"]> | null;
  /** Its crew adds it by itself once its lead accepts it: nobody's Accept is waited for. */
  readonly addsItself: boolean;
  /** What happened to it, oldest first. */
  readonly history: ReadonlyArray<{ readonly words: string; readonly at: string }>;
  readonly acceptWaits: ReturnType<typeof crewAcceptWaits>;
  /**
   * Its reviewer's verdict, where one judged it (`crewReviewVerdict`), and the reviewer's notes: the
   * report of the review piece that judged it, folded under the verdict as "Wren's notes".
   */
  readonly review: {
    readonly head: string;
    readonly note: string | null;
    readonly sentBack: boolean;
    readonly notes: { readonly title: string; readonly report: string } | null;
  } | null;
  /** Why its builder's copy did not start on dev at its last Show on dev (`crewShowFailedWords`). */
  readonly showFailed: string | null;
  /** A review piece's piece (`task.reviews`), by its name and id; `null` for any other piece. */
  readonly reviews: { readonly taskId: string; readonly name: string } | null;
}

/**
 * Which crewmates judge a piece: whoever is at it or next to it now (`crewPieceReview`), else the
 * readers its plan gave it, else the lead of a run that adds its pieces by itself. `null` where its
 * person alone does.
 */
function judgesOf(
  task: CrewTask,
  snapshot: CrewReviewSnapshot,
  mateName: string,
): CrewTaskSheet["judges"] {
  const { crewmates, board, run } = snapshot;
  const face = (handle: string, names: ReadonlyArray<string>, now: boolean, words: string) => {
    const mate = crewmates.find((each) => each.handle === handle);
    return mate === undefined
      ? null
      : { id: mate.handle, name: listWords(names), tint: mate.tint, now, words };
  };
  const review = crewPieceReview(task, snapshot, mateName, crewRunRead(snapshot));
  if (review !== null) return face(review.handle, review.names, review.now, review.words);
  const readers = crewmates.filter((mate) =>
    board.tasks.some(
      (each) =>
        each.reviews === task.id && each.owner === mate.handle && !crewPieceRead(each).discarded,
    ),
  );
  const next =
    readers.length > 0 || run?.options.landing !== "lead"
      ? readers
      : crewmates.filter((mate) => mate.kind === "lead");
  const [first] = next;
  return first === undefined
    ? null
    : face(
        first.handle,
        next.map((mate) => mate.displayName),
        false,
        "",
      );
}

/** The piece's sheet, or `null` while its crew is still being read. */
export function useCrewTaskSheet(
  environmentId: EnvironmentId,
  crewId: string,
  taskId: string,
): CrewTaskSheet | null {
  const { snapshot, view, current } = useCrew(environmentId, crewId);
  const access = useCrewAccess(environmentId, snapshot);
  const mate = useZeropsMate(environmentId);
  const row = view?.tasks.find((candidate) => candidate.task.id === taskId);
  const session = useZeropsSessionOptional();
  const nameOf = useHqPersonNames(session?.activeOrganization?.id);
  const now = useNowMs();
  const timestampFormat = useClientSettings((settings) => settings.timestampFormat);
  if (snapshot === null || view === null || row === undefined) return null;
  const { task, owner } = row;
  const viewerId = session?.user?.id ?? "";
  const paths = snapshot.attention
    .filter((entry) => entry.kind === "conflict" && entry.taskId === task.id)
    .flatMap((entry) => entry.paths);
  const laneConflicts =
    owner?.crewmate.openTaskId === task.id && owner.crewmate.lane?.state === "conflicts";
  const face = crewmateFace(task.owner, owner);
  const lead = view.lead === null ? undefined : crewmateFace(view.lead.crewmate.handle, view.lead);
  const mateName = mate.kind === "mate" ? mate.mate.name : "the Mate";
  const nameOfCrewmate = (handle: string) =>
    view.crewmates.find((row) => row.crewmate.handle === handle)?.crewmate.displayName ?? handle;
  const giver = task.createdBy === null ? null : recordedPersonId(task.createdBy);
  const story = crewPieceStory(
    task,
    snapshot.attention,
    {
      builder: face.name,
      lead: lead?.name,
      mate: mateName,
      person: giver === null || giver === viewerId ? "you" : (nameOf(giver) ?? "someone"),
    },
    // The review pieces that judged it, each verdict a moment of its own.
    snapshot.board.tasks
      .filter((other) => other.reviews === task.id && other.verdict !== undefined)
      .map((other) => ({ reviewer: nameOfCrewmate(other.owner), verdict: other.verdict })),
  );
  return {
    showFailed: owner == null ? null : crewShowFailedWords(owner.crewmate),
    reviews: (() => {
      const reviewed =
        task.reviews === undefined
          ? undefined
          : snapshot.board.tasks.find((other) => other.id === task.reviews);
      return reviewed === undefined
        ? null
        : { taskId: reviewed.id, name: crewTaskName(reviewed.title) };
    })(),
    acceptWaits: crewAcceptWaits(
      task,
      snapshot,
      new Set(view.crewmates.flatMap((row) => (row.working ? [row.crewmate.handle] : []))),
      mateName,
      current && !access.reading,
    ),
    review: (() => {
      if (task.review === null) return null;
      const by = task.review.by;
      const reviewer = by === null ? null : nameOfCrewmate(by);
      const report = snapshot.board.tasks
        .findLast((other) => other.reviews === task.id && other.owner === by)
        ?.report?.trim();
      return {
        ...crewReviewVerdict(task.review, reviewer),
        notes:
          reviewer === null || report === undefined || report === ""
            ? null
            : { title: `${crewPossessive(reviewer)} notes`, report },
      };
    })(),
    conflicts: paths.length > 0 ? paths : laneConflicts ? ["the files it changed"] : [],
    builtMs:
      story.builtMs ??
      (task.check?.startedAt === undefined || task.startedAt === undefined
        ? undefined
        : Math.max(0, Date.parse(task.check.startedAt) - Date.parse(task.startedAt))),
    judges: judgesOf(task, snapshot, mateName),
    addsItself: snapshot.run?.options.landing === "lead",
    builderThread: owner?.crewmate.currentThreadId ?? null,
    face,
    history: story.history,
    // What adds the work or hands it back reaches its crewmate's login.
    lock: access.reach({ kind: "tasks", taskIds: [task.id] }),
    mateName,
    lead,
    piece: crewPieceOrdinal(crewRunWorkOf(snapshot, snapshot.run), task.id),
    reader: {
      person: { id: viewerId, name: nameOf(viewerId) ?? "You" },
      now,
      clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat),
    },
    task,
  };
}

/**
 * *Ask <builder> to change it*: the ask about a piece, written into its builder's composer for the
 * reader to finish. The builder's card in its conversation and the piece's sheet write the same.
 */
export function writePieceChangeAsk(builderThread: ScopedThreadRef, pieceTitle: string): void {
  const drafts = useComposerDraftStore.getState();
  drafts.setPrompt(
    builderThread,
    askedDraft(
      drafts.getComposerDraft(builderThread)?.prompt,
      CREW_PROCESS_WORDS.changeAbout(crewTaskName(pieceTitle)),
    ),
  );
}

/** Where the review's own presses are placed, so their refusal reads back here. */
const REVIEW_ORIGIN = "review";

/**
 * The command a crew task's Land sends. *Land now* takes only work its crewmate never reported or
 * that was sent back (the engine refuses it on anything else); *Land* takes the rest — a ready
 * task, a reported one it accepts first, one that waited on the person's edits. It holds for the
 * version its person saw: the change they read (`read`), else the piece as it is drawn.
 */
export function crewLandCommand(
  task: {
    readonly id: string;
    readonly state: CrewTask["state"];
    readonly standing?: NonNullable<CrewTask["standing"]>;
    readonly accept?: CrewTask["accept"];
    readonly version?: number | undefined;
  },
  read: CrewPieceDiffRead = { kind: "unread" },
): {
  readonly _tag: "land" | "landNow";
  readonly taskId: string;
  readonly version?: number;
} {
  const drawn =
    task.accept != null && "version" in task.accept ? task.accept.version : task.version;
  const seen = (read.kind === "unread" ? undefined : read.version) ?? drawn;
  const { stage } = crewPieceRead(task);
  return {
    _tag: task.accept?.act ?? (stage === "working" || stage === "rework" ? "landNow" : "land"),
    taskId: task.id,
    ...(seen === undefined ? {} : { version: seen }),
  };
}

/** The states a reviewer's verdict decides what comes next in: passed and waiting, or sent back. */
const JUDGED_STATES: ReadonlySet<CrewTask["state"]> = new Set(["review", "ready", "rework"]);

/** The reviewer's verdict its sheet leads with; none where a refused press says why first. */
export const crewShownReview = <Review>(
  review: Review | null,
  stage: CrewTask["state"],
  press: ReviewPress,
): Review | null => (press.kind !== "refused" && JUDGED_STATES.has(stage) ? review : null);

/**
 * What a crew piece's sheet offers its reader, from its verdict (`crewTaskReview`): its Add and its
 * ask back to the crewmate, both withheld where the crewmate is not the reader's to run (its foot
 * then says why, `withheld`); where the piece stands on its line (`at`); and Drop it (`discard`),
 * while the piece is not finished and is the reader's to run.
 */
export function crewTaskSheetVerdict({
  task,
  ownerName,
  mateName,
  conflicts,
  press,
  pressedAt,
  lock,
  acceptWaits,
  judges = null,
  reviewsName = null,
}: {
  readonly task: CrewTask;
  /** The crewmates who judge it (`CrewTaskSheet.judges`). */
  readonly judges?: CrewTaskSheet["judges"];
  readonly ownerName: string;
  readonly mateName: string;
  readonly conflicts: ReadonlyArray<string>;
  readonly press: ReviewPress;
  readonly pressedAt: CrewTaskReviewInput["pressedAt"];
  readonly lock: CrewLock | null;
  readonly acceptWaits: ReturnType<typeof crewAcceptWaits>;
  /** The name of the piece a review piece reviews (`task.reviews`); `null` for none or unknown. */
  readonly reviewsName?: string | null;
}) {
  const { stage, leftByStop, finished } = crewPieceRead(task);
  const model = crewTaskReview({
    ownerName,
    mateName,
    state: leftByStop ? "queued" : stage,
    version: task.version,
    check: task.check,
    diffStat: task.diffStat,
    conflicts,
    waitingOn: task.waitingOn,
    landedCommit: task.landedCommit,
    reason: task.reason,
    press:
      press.kind === "done" && task.accept !== undefined && acceptWaits !== null
        ? { kind: "idle" }
        : press,
    pressedAt,
    ...(task.verdict === undefined ? {} : { review: { ...task.verdict, of: reviewsName } }),
  });
  const fix = lock === null ? model.verdict.fix : undefined;
  // An Accept that waits is offered off, its reason beside it: the Mate would refuse the press.
  const primary =
    lock !== null || task.accept === null
      ? undefined
      : acceptWaits?.disabled === true && model.primary !== undefined
        ? { ...model.primary, enabled: false }
        : model.primary;
  const ask: CrewCommand | undefined =
    fix === undefined
      ? undefined
      : model.verdict.state === "land-conflict"
        ? { _tag: "askResolve", taskId: task.id }
        : { _tag: "askFix", taskId: task.id };
  const discard: CrewCommand | undefined =
    lock !== null || finished ? undefined : { _tag: "discard", taskId: task.id };
  return {
    model,
    fix,
    primary,
    // Work that went in offers nothing to anybody: its foot says so in its own words.
    withheld: lock !== null && (model.primary !== undefined || model.verdict.fix !== undefined),
    ask,
    // A piece whose Accept waits still stands at the reader's step: the step says why it waits.
    at: pieceAt(model.verdict.state, {
      offered: primary !== undefined && model.primary?.enabled === true,
      crewJudges: judges !== null,
      merging: crewPieceRead(task).stage === "merging" && press.kind === "idle",
    }),
    discard,
    waits: primary === undefined ? null : (acceptWaits?.line ?? null),
    // Nobody has begun it: all there is to read is its brief, and this is the word beside it.
    notBegun:
      model.verdict.state === "land-not-yet" && stage !== "blocked" ? model.verdict.why : null,
  };
}

/**
 * The sheet's presses: Add, a crew command it sends, with how the last one went, and *Ask
 * <builder> to change it*, written into `builderThread` (`null` before it has one) and opened there.
 */
export function useCrewTaskPress(
  environmentId: EnvironmentId,
  crewId: string,
  task: CrewTask,
  changes: ReturnType<typeof useCrewPieceDiff>,
  builderThread: ThreadId | null,
  onClose: () => void,
): {
  readonly press: ReviewPress;
  readonly onChange: (() => void) | null;
  /** The task's state when Add was pressed, and the version it named. */
  readonly pressedAt: CrewTaskReviewInput["pressedAt"];
  readonly onLand: () => void;
  readonly onAsk: (command: CrewCommand) => void;
} {
  const crewCommand = useCrewCommand(environmentId, undefined, crewId);
  const navigate = useNavigate();
  const [press, setPress] = useState<ReviewPress>({ kind: "idle" });
  const [pressedAt, setPressedAt] = useState<CrewTaskReviewInput["pressedAt"]>(undefined);
  // A refusal's sentence is the engine's own, and shows once its answer has been read.
  const refusal = crewCommand.errorAt(REVIEW_ORIGIN);
  if (press.kind === "refused" && press.reason.length === 0 && refusal !== null) {
    setPress({ kind: "refused", reason: refusal });
  }
  const land = async () => {
    const { read } = changes;
    const command = crewLandCommand(task, read);
    setPressedAt({ state: crewPieceRead(task).stage, version: command.version });
    setPress({ kind: "running" });
    const result = await crewCommand.send(command, REVIEW_ORIGIN);
    setPress(result === null ? { kind: "refused", reason: "" } : { kind: "done" });
    // The piece may have changed since it was read: the next press is on the change as it is now.
    if (result === null && read.kind !== "unread") changes.load();
  };
  return {
    onChange:
      builderThread === null
        ? null
        : () => {
            const thread = scopeThreadRef(environmentId, builderThread);
            writePieceChangeAsk(thread, task.title);
            onClose();
            void navigate({
              to: "/$environmentId/$threadId",
              params: buildThreadRouteParams(thread),
            });
          },
    onAsk: (command) => {
      void crewCommand.send(command, REVIEW_ORIGIN).then((result) => {
        if (result !== null) onClose();
      });
    },
    onLand: () => {
      void land();
    },
    press:
      press.kind === "refused" && press.reason.length === 0
        ? { kind: "refused", reason: "The crew didn't add it." }
        : press,
    pressedAt,
  };
}

/** Review's read of a piece's change: not read, on its way, read, or why it could not be. */
export type CrewPieceDiffRead =
  | { readonly kind: "unread" }
  /** `version` is the one read before, which its person still knows it by. */
  | { readonly kind: "reading"; readonly version?: number | undefined }
  | {
      readonly kind: "read";
      readonly files: ReadonlyArray<GitCommitFile>;
      readonly truncated: boolean;
      /** The version of the piece these files are; absent from an older server. */
      readonly version?: number | undefined;
    }
  | {
      readonly kind: "failed";
      readonly words: string;
      readonly version?: number | undefined;
    };

/**
 * A piece's change as Review draws it, read from its builder's copy on the Mate (`pieceDiff`)
 * when Review is opened, and read again on Try again.
 */
export function useCrewPieceDiff(
  environmentId: EnvironmentId,
  crewId: string,
  taskId: string,
): { readonly read: CrewPieceDiffRead; readonly load: () => void } {
  const commands = useCrewCommand(environmentId, undefined, crewId);
  const [read, setRead] = useState<CrewPieceDiffRead>({ kind: "unread" });
  const load = () => {
    if (read.kind === "reading") return;
    const version = read.kind === "unread" ? undefined : read.version;
    setRead({ kind: "reading", version });
    void commands.send({ _tag: "pieceDiff", taskId }).then((answer) => {
      setRead(
        answer?._tag === "pieceDiff"
          ? {
              kind: "read",
              files: crewPieceFiles(answer.diff),
              truncated: answer.diff.truncated,
              version: answer.version,
            }
          : { kind: "failed", words: crewPressFailedWords(commands.lastFailure()), version },
      );
    });
  };
  return { read, load };
}
