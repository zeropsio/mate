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
import {
  CREW_FINISHED_TASK_STATES,
  CREW_NO_CODE_TASK_STATES,
  type CrewAttention,
  type CrewRun,
  type CrewSnapshot,
  type CrewTask,
  type Crewmate,
} from "@t3tools/contracts";
import type { HqChange } from "@t3tools/shared/hqChanges";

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
    if (carried === undefined && CREW_FINISHED_TASK_STATES.has(task.state)) return [];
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
  return tasks.filter(
    (task) =>
      task.direct === true &&
      task.owner === handle &&
      task.state !== "discarded" &&
      !CREW_NO_CODE_TASK_STATES.has(task.state),
  );
}

/** Where a builder's own piece's check stands, by its state. */
function checkOf(task: CrewTask): ProcessPart["check"] {
  switch (task.state) {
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

/** Its builder asked something and waits; an older Mate says it by the piece's state alone. */
function asksFirst({ standing, state }: Pick<CrewTask, "standing" | "state">): boolean {
  return standing === undefined || standing === "unknown"
    ? state === "blocked"
    : standing === "asks" || standing === "asks-lead" || standing === "asks-mate";
}

/** Its builder still builds it: its check has not run yet, so Build's time moves on. */
export function builderPieceBuilds(task: CrewTask): boolean {
  return checkOf(task) === "waiting";
}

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
}): WorkProcess {
  const { part, tookMs } = builderPiecePart(input.task, input.builder, input.nowMs);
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
): { readonly part: ProcessPart; readonly tookMs: number | undefined } {
  const check = checkOf(task);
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
      ...(asksFirst(task) ? { asks: true as const } : {}),
      ...(task.state === "landed" && task.delivered ? { drafted: true as const } : {}),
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
  return tasks.filter(
    (task) =>
      task.direct !== true &&
      task.owner === crewmate.handle &&
      task.state !== "proposed" &&
      task.state !== "discarded" &&
      !CREW_NO_CODE_TASK_STATES.has(task.state) &&
      !(running && builderPieceBuilds(task)),
  );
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
  const handed = handedAt(task.state);
  const stopped = input.stopped;
  const at = stopped && (handed === "building" || handed === "queued") ? "stopped" : handed;
  // Its builder asked and waits for the answer, or its next turn waits for the Mate's update: it
  // builds nothing meanwhile.
  const moment =
    at !== "building" ? at : asksFirst(task) ? "waits" : input.heldForUpdate ? "held" : at;
  // Nor while its crew's pulse names it in no turn: under way on paper, nobody builds it now.
  return moment === "building" && input.working === false ? "next-turn" : moment;
}

/**
 * A handed piece as its card's process: its builder's Build, then the owner's Review, whose Accept
 * adds it to the task's work. Build has taken from its attempt's start until now while it builds,
 * and until it landed once in; nothing where its start is not recorded.
 */
export function handedPieceProcess(input: {
  readonly task: CrewTask;
  readonly builder: ProcessMate;
  readonly owner: ProcessPerson;
  readonly nowMs: number;
  /**
   * Its crew: the run, whose stop ends a piece not built yet (the Mate settles its needs too), and
   * who judges a built one, a reviewer or the lead (`crewLeadJudges`). `null` while unread.
   */
  readonly crew: {
    readonly run: Pick<CrewRun, "state" | "options"> | null;
    readonly crewmates: ReadonlyArray<Pick<Crewmate, "handle" | "displayName" | "tint" | "kind">>;
    readonly attention: ReadonlyArray<Pick<CrewAttention, "kind" | "taskId">>;
  } | null;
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
  const moment = handedPieceMoment(task, {
    stopped: crew?.run?.state === "stopped",
    heldForUpdate: input.heldForUpdate,
    working: input.working,
  });
  const started = task.startedAt === undefined ? Number.NaN : Date.parse(task.startedAt);
  const until =
    moment === "building" || moment === "waits" || moment === "held" || moment === "next-turn"
      ? input.nowMs
      : moment === "done" && task.landedAt !== null
        ? Date.parse(task.landedAt)
        : Number.NaN;
  const tookMs = until - started;
  const reviewer =
    crew === null || moment !== "review"
      ? undefined
      : (crew.crewmates.find((crewmate) => task.reviewing?.includes(crewmate.handle)) ??
        (crewLeadJudges(task, crew.run, crew.attention)
          ? crew.crewmates.find((crewmate) => crewmate.kind === "lead")
          : undefined));
  return {
    process: "piece",
    id: task.id,
    builder: input.builder,
    owner: input.owner,
    at: moment,
    ...(reviewer === undefined
      ? {}
      : { reviewer: { id: reviewer.handle, name: reviewer.displayName, tint: reviewer.tint } }),
    ...((moment === "waits" && task.waitsFor === "mate") || moment === "held"
      ? { waitsFor: input.mate }
      : {}),
    ...(Number.isFinite(tookMs) && tookMs >= 0 ? { tookMs } : {}),
  };
}

/**
 * Whether a built piece is its lead's to judge, so its Accept is not asked of the person: its run is
 * on and gives its reviews to the lead (`landing`), and the Mate has not passed it on to the person,
 * which it does once the lead leaves it unattended (its `review-wait` row). The person may still
 * accept it from its sheet.
 */
export function crewLeadJudges(
  task: Pick<CrewTask, "id" | "state">,
  run: Pick<CrewRun, "state" | "options"> | null,
  attention: ReadonlyArray<Pick<CrewAttention, "kind" | "taskId">>,
): boolean {
  return (
    task.state === "review" &&
    run?.state === "running" &&
    run.options.landing === "lead" &&
    !attention.some((need) => need.kind === "review-wait" && need.taskId === task.id)
  );
}

/** Why a built piece's Accept waits: its crewmates review it, or its builder's turn runs. */
export type CrewAcceptWaits =
  | { readonly kind: "reviewing"; readonly names: ReadonlyArray<string> }
  | { readonly kind: "working"; readonly name: string };

/**
 * Why a built piece's Accept waits, where it does; `null` where Accept may be pressed. The Mate
 * refuses an Accept while the piece's reviewers have not judged it (`task.reviewing`) and while its
 * builder's turn runs, so nothing half-changed goes in: every Accept reads this before the press.
 */
export function crewAcceptWaits(
  task: Pick<CrewTask, "owner" | "reviewing">,
  crewmates: ReadonlyArray<{
    readonly handle: string;
    readonly name: string;
    readonly working: boolean;
  }>,
): CrewAcceptWaits | null {
  const nameOf = (handle: string) =>
    crewmates.find((crewmate) => crewmate.handle === handle)?.name ?? handle;
  const reviewing = task.reviewing ?? [];
  if (reviewing.length > 0) return { kind: "reviewing", names: reviewing.map(nameOf) };
  const builder = crewmates.find((crewmate) => crewmate.handle === task.owner);
  return builder?.working === true ? { kind: "working", name: builder.name } : null;
}
