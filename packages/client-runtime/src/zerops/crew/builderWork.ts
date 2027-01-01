/**
 * A builder's own work: each piece the person's message opened in a builder's conversation while
 * no run was on (`CrewTask.direct`). It is the Mate's work — a builder opens no Draft — so it counts
 * in the Mate's Drafts from that message until it lands, when the Mate opens its Draft and
 * the Draft counts instead. Its card, in the builder's conversation, reads Build by the builder,
 * then its check on the builder's part, then Open a Draft by the Mate. A piece the builder was
 * handed is one piece of a task: its card reads Build by the builder, then the owner's Review.
 * Once the Mate's Draft carries a piece (`pieceDraft`), that Draft is the piece's: its card follows
 * the Draft, and the builder's face stands with the Draft's row and on the pill while it is open.
 *
 * Pure: the pill, the Mate's popover and the builder's conversation draw these answers.
 */
import type { CrewSnapshot, CrewTask, Crewmate } from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";

import { crewPieceRead } from "./crewPieceStands.ts";
import { crewRunRead } from "./crewRunStanding.ts";
import { crewPieceReview, type CrewReviewSnapshot } from "./crewReview.ts";
import { crewPossessive, crewWorkingOnWords, CREW_RUN_WORDS } from "./phrases.ts";
import type {
  PieceProcess,
  ProcessMate,
  ProcessPart,
  ProcessPerson,
  WorkProcess,
} from "../work/processSteps.ts";

/** A builder's own piece, the builder whose it is, and the open Draft of the Mate's that carries it. */
export interface BuilderPiece {
  readonly task: CrewTask;
  readonly builder: Crewmate;
  /** The Mate's open Draft that carries it (`pieceDraft`): that Draft counts it, not the piece. */
  readonly draft?: { readonly number: number } | undefined;
}

/**
 * The builders' own pieces of a crew the Mate's work holds, each with its builder, oldest first:
 * opened by the person's message with no run on, from then until it lands, closes or is discarded,
 * and, once landed, while an open Draft of the Mate's carries it (`pieceDraft`), with that Draft.
 */
export function builderPieces(
  snapshot: Pick<CrewSnapshot, "board" | "crewmates">,
  mateProjectId: string,
  drafts: ReadonlyArray<OpenDraft>,
): ReadonlyArray<BuilderPiece> {
  return snapshot.board.tasks.flatMap((task) => {
    if (task.direct !== true) return [];
    const carried = pieceDraft(task, mateProjectId, drafts);
    if (carried === undefined && crewPieceRead(task).finished) return [];
    const builder = snapshot.crewmates.find(
      (row) => row.handle === task.owner && row.kind === "writer",
    );
    if (builder === undefined) return [];
    return [
      carried === undefined
        ? { task, builder }
        : { task, builder, draft: { number: carried.number } },
    ];
  });
}

/**
 * The pieces whose cards stand in a builder's own conversation: each the person's message opened
 * there with no run on, from that message on, landed ones too; one that closed with nothing to add
 * (a question answered) or was discarded has no card.
 */
export function ownPieces(tasks: ReadonlyArray<CrewTask>, handle: string): ReadonlyArray<CrewTask> {
  return tasks.filter((task) => {
    const { discarded, closed } = crewPieceRead(task);
    return task.direct === true && task.owner === handle && !discarded && !closed;
  });
}

/** Where a builder's own piece's check stands, by its state. */
function checkOf(task: CrewTask): ProcessPart["check"] {
  switch (crewPieceRead(task).stage) {
    case "checking":
      return "running";
    case "review":
    case "ready":
    case "landing":
    case "landed":
      return "done";
    default:
      return task.check?.state === "failed" ? "failed" : "waiting";
  }
}

/** Its builder still builds it: its check has not run yet, so Build's time moves on. */
export function builderPieceBuilds(task: CrewTask): boolean {
  return checkOf(task) === "waiting";
}

/**
 * Whether a builder is at its piece, by its crew's one answer (`crewAtWorkNow`): its turn `runs`,
 * `none` runs (it ended, or was stopped, whatever the piece's state still says), or `unseen`, its
 * crew's frame not current.
 */
export type BuilderTurn = "runs" | "none" | "unseen";

/**
 * A builder's own piece as its card's process: Build by the builder while it builds, its check on
 * its part (the dev service or pool it works in), and the Mate's Open a Draft once it is checked,
 * done where its landing already went out on a branch of the origin (the Mate's Draft holds it).
 * Build's time runs from its latest attempt's start to `nowMs` while it builds, and to its landing
 * once it landed; a piece whose attempt start was never recorded has none.
 */
export function builderPieceProcess(input: {
  readonly task: CrewTask;
  readonly builder: Pick<Crewmate, "handle" | "displayName" | "tint" | "host" | "part">;
  readonly mate: ProcessMate;
  readonly owner: ProcessPerson;
  readonly nowMs: number;
  readonly turn: BuilderTurn;
}): WorkProcess {
  const { part, tookMs } = builderPiecePart(input.task, input.builder, input.nowMs, input.turn);
  const frame = { process: "work", mate: input.mate, owner: input.owner, part } as const;
  return part.check === "done"
    ? { ...frame, at: "opening", tookMs }
    : { ...frame, at: "building", tookMs };
}

/**
 * A builder's own piece as its part of its card — its builder, the part its check runs on and
 * where that check stands — and how long it has been built: from its latest attempt's start to
 * `nowMs` while it builds, to its landing once it landed; none where its start was never recorded.
 * What a Draft that carries it adds to the Draft's own moment, as `builderPieceProcess` does
 * before one.
 */
export function builderPiecePart(
  task: CrewTask,
  builder: Pick<Crewmate, "handle" | "displayName" | "tint" | "host" | "part">,
  nowMs: number,
  turn: BuilderTurn,
): { readonly part: ProcessPart; readonly tookMs: number | undefined } {
  const check = checkOf(task);
  const { asks, landed } = crewPieceRead(task);
  const startedMs = task.startedAt === undefined ? undefined : Date.parse(task.startedAt);
  const endMs =
    check === "waiting" ? nowMs : task.landedAt === null ? undefined : Date.parse(task.landedAt);
  const tookMs =
    startedMs === undefined || endMs === undefined ? undefined : Math.max(0, endMs - startedMs);
  return {
    part: {
      builder: { id: builder.handle, name: builder.displayName, tint: builder.tint },
      place: builder.part ?? builder.host ?? "",
      check,
      ...(asks ? { asks: true as const } : {}),
      ...(turn === "runs" ? {} : ({ rests: turn === "none" ? "no-turn" : "unseen" } as const)),
      ...(landed && task.delivered ? { drafted: true as const } : {}),
    },
    tookMs,
  };
}

/** An open Draft of the Mate's application, as its detail lists it (`HqAppDetailRead.openChanges`). */
export type OpenDraft = Pick<HqChange, "number" | "mateProjectId" | "branch">;

/**
 * Which Draft carries a builder's own piece: this Mate's one open Draft on the branch the piece's
 * landing went out on (`CrewTask.deliveredOn`). None while the landing did not go out, where no
 * open Draft of the Mate's is on that branch (another Mate's, or it merged or closed), and where
 * two stand on it, which claims neither.
 */
export function pieceDraft<Draft extends OpenDraft>(
  task: Pick<CrewTask, "deliveredOn">,
  mateProjectId: string,
  drafts: ReadonlyArray<Draft>,
): Draft | undefined {
  const on = task.deliveredOn;
  if (on === undefined) return undefined;
  const holding = drafts.filter(
    (draft) => draft.mateProjectId === mateProjectId && draft.branch === on,
  );
  return holding.length === 1 ? holding[0] : undefined;
}

/**
 * The pieces a builder was handed (by its lead's plan, or through the crew) whose cards stand in
 * its own conversation, at the foot of their chapter: each with code of its own on its way, from
 * the plan's Accept on; one not accepted yet, closed with nothing to add, or discarded has none,
 * and a lead's or a reviewer's conversation holds none. While a run of the conversation's builds one
 * (`running`), the run on screen says so and the piece has no foot of its own.
 */
export function handedPieces(
  tasks: ReadonlyArray<CrewTask>,
  crewmate: Pick<Crewmate, "handle" | "kind">,
  running: boolean,
): ReadonlyArray<CrewTask> {
  if (crewmate.kind !== "writer") return [];
  return tasks.filter((task) => {
    const { stage, discarded, closed } = crewPieceRead(task);
    return (
      task.direct !== true &&
      task.owner === crewmate.handle &&
      stage !== "proposed" &&
      !discarded &&
      !closed &&
      !(running && builderPieceBuilds(task))
    );
  });
}

/**
 * Where a handed piece stands, by its state: waiting for its builder to start it, built and
 * waiting for the owner, on its way in, or stopped; its builder builds it only while it is on it.
 */
function handedAt(state: CrewTask["state"]): PieceProcess["at"] {
  switch (state) {
    case "queued":
      return "queued";
    case "parked":
      return "stopped";
    case "merging":
    case "checking":
      return "checks";
    case "review":
    case "ready":
    case "waiting-on-you":
      return "review";
    case "landing":
    case "landed":
      return "done";
    default:
      return "building";
  }
}

/**
 * Where a handed piece stands this moment: by its state, and whether anything holds its builder
 * from building it (its run stopped, an answer, the Mate's update, no turn of its own running).
 * The one answer its card and the crews card's row read.
 */
export function handedPieceMoment(
  task: Pick<CrewTask, "state" | "standing">,
  input: {
    /** Its run stopped: a piece not built yet ends with it. */
    readonly stopped: boolean;
    /** Its builder's next turn waits for the Mate's update (`Crewmate.heldForUpdate`). */
    readonly heldForUpdate: boolean;
    /**
     * Its builder has a turn running now, as its crew's pulse says (`crewPulseWho`); `null` where
     * its Mate sends no pulse, and the piece's state alone says whether it is built.
     */
    readonly working: boolean | null;
  },
): PieceProcess["at"] {
  const { stage, asks } = crewPieceRead(task);
  const handed = handedAt(stage);
  const stopped = input.stopped;
  const at =
    stopped && (handed === "building" || handed === "queued" || handed === "checks")
      ? "stopped"
      : handed;
  // Its builder asked and waits for the answer, or its next turn waits for the Mate's update: it
  // builds nothing meanwhile.
  const moment = at !== "building" ? at : asks ? "waits" : input.heldForUpdate ? "held" : at;
  // Nor while its crew's pulse names it in no turn: under way on paper, nobody builds it now.
  return moment === "building" && input.working === false ? "next-turn" : moment;
}

/**
 * A handed piece as its card's process: its builder's Build, then the owner's Review, whose Accept
 * adds it to the task's work. Build has taken from its attempt's start until now while it builds,
 * until its check began while that runs, and until it landed once in; nothing where a moment is not
 * recorded.
 */
export function handedPieceProcess(input: {
  readonly task: CrewTask;
  readonly builder: ProcessMate;
  readonly owner: ProcessPerson;
  readonly nowMs: number;
  /**
   * Its crew: the run, whose stop ends a piece not built yet (the Mate settles its needs too), and
   * who judges a built one, a reviewer or the lead (`crewPieceReview`). `null` while unread.
   */
  readonly crew: CrewReviewSnapshot | null;
  /** Its Mate's name, whose answer a piece asking for its copy waits for, and whose update a held one. */
  readonly mate: string;
  /** Its builder's next turn waits for the Mate's update (`Crewmate.heldForUpdate`). */
  readonly heldForUpdate: boolean;
  /**
   * Its builder has a turn running now, as its crew's pulse says (`crewPulseWho`); `null` where its
   * Mate sends no pulse, and the piece's state alone says whether it is built.
   */
  readonly working: boolean | null;
}): PieceProcess {
  const { task, crew } = input;
  const reading = crewRunRead(crew);
  const moment = handedPieceMoment(task, {
    stopped: reading.stopped,
    heldForUpdate: input.heldForUpdate,
    working: input.working,
  });
  const started = task.startedAt === undefined ? Number.NaN : Date.parse(task.startedAt);
  const until =
    moment === "building" || moment === "waits" || moment === "held" || moment === "next-turn"
      ? input.nowMs
      : moment === "done" && task.landedAt !== null
        ? Date.parse(task.landedAt)
        : moment === "checks" && task.check?.startedAt !== undefined
          ? Date.parse(task.check.startedAt)
          : Number.NaN;
  const tookMs = until - started;
  const review =
    crew === null || moment !== "review" ? null : crewPieceReview(task, crew, input.mate, reading);
  const judge = crew?.crewmates.find((crewmate) => crewmate.handle === review?.handle);
  // A lead is woken only while its run is on: a piece it is not at then is the owner's to accept.
  const leftToOwner = judge?.kind === "lead" && review?.now === false && !reading.busy;
  const reviewer = leftToOwner ? undefined : judge;
  return {
    process: "piece",
    id: task.id,
    builder: input.builder,
    owner: input.owner,
    at: moment,
    ...(review === null || reviewer === undefined
      ? {}
      : {
          reviewer: {
            id: reviewer.handle,
            name: reviewer.displayName,
            tint: reviewer.tint,
            now: review.now,
            words: review.words,
          },
        }),
    ...((moment === "waits" && task.waitsFor === "mate") || moment === "held"
      ? { waitsFor: input.mate }
      : {}),
    ...(Number.isFinite(tookMs) && tookMs >= 0 ? { tookMs } : {}),
  };
}

/**
 * Why Accept waits on a handed piece's card, `null` while the lead judges it: then the next step is
 * the lead's, whatever else would hold a press. Reviewers at it hold the person's own Accept.
 */
export const handedAcceptWaits = <Waits>(
  task: CrewTask,
  process: PieceProcess,
  waits: Waits | null,
): Waits | null =>
  process.reviewer !== undefined && (task.reviewing ?? []).length === 0 ? null : waits;

export function crewAcceptWaits(
  task: CrewTask,
  snapshot: CrewReviewSnapshot,
  working: ReadonlySet<string>,
  mateName: string,
  current = true,
): { readonly disabled: boolean; readonly line: string } | null {
  if (!current) return { disabled: true, line: CREW_RUN_WORDS.reading };
  const { accept } = task;
  if (accept === null) return null;
  if (accept !== undefined && "version" in accept)
    return accept.again === "index-lock"
      ? { disabled: false, line: "Another git step held the code. Press again." }
      : null;
  const builder = snapshot.crewmates.find((mate) => mate.handle === task.owner);
  const review = () => crewPieceReview(task, snapshot, mateName, crewRunRead(snapshot))?.words;
  if (accept === undefined) {
    if ((task.reviewing ?? []).length > 0) {
      const line = review();
      return line === undefined ? null : { disabled: true, line };
    }
    return builder !== undefined && working.has(builder.handle)
      ? { disabled: true, line: crewWorkingOnWords(builder.displayName) }
      : null;
  }
  const name = builder?.displayName;
  switch (accept.not) {
    case "reviewers":
      return { disabled: true, line: review() ?? accept.line };
    case "builder-works":
      return { disabled: true, line: name === undefined ? accept.line : crewWorkingOnWords(name) };
    case "mate-works":
      return { disabled: true, line: `${mateName} is working here. Accept once its turn ends.` };
    case "on-dev":
      return {
        disabled: true,
        line:
          name === undefined
            ? accept.line
            : `${crewPossessive(name)} copy shows at ${crewPossessive(mateName)} dev address. Accept once ${name} reports.`,
      };
    case "copy-busy":
      return { disabled: true, line: "Its copy is busy for a moment" };
    case "redeploys":
    case "accepted":
    case "unknown":
      return { disabled: true, line: accept.line };
  }
}
