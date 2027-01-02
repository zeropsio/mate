/**
 * What the Mate says of its crew's run, as every surface reads it: each piece's standing
 * (`CrewTask.standing`) and what the run is made of (`CrewSnapshot.work`). An older Mate sends
 * neither: only here is a standing told from its piece's state, and its count, where it sends none,
 * is not known.
 */
import {
  CREW_FINISHED_TASK_STATES,
  CREW_NO_CODE_TASK_STATES,
  type CrewAttention,
  type CrewPieceStands,
  type CrewRun,
  type CrewSnapshot,
  type CrewTask,
} from "@t3tools/contracts";

import { crewOffPlan } from "@t3tools/shared/crewPieces";

/**
 * What stopped a piece, by the crew's row that says so: the one word its row ends in. A check
 * failed only where a check ran; a builder whose turn ended without a report stopped mid-way. Its
 * keys are every standing that stops a piece (`crewRunStanding` places a piece with one as broke).
 */
export const CREW_BROKE_WORDS = {
  "check-failed": "Check failed",
  stalled: "Stopped mid-way",
  interrupted: "Interrupted",
  parked: "Stopped",
  "cant-start": "Couldn't start",
  conflict: "Clashes",
  "dependency-gone": "Held up",
  "dependency-elsewhere": "Held up",
} as const satisfies Partial<Record<CrewAttention["kind"], string>>;

/** A standing that stops a piece. */
export type CrewBrokeKind = keyof typeof CREW_BROKE_WORDS;

/** What a piece's state says: the one reading of `CrewTask.state` for clients and the Mate's words. */
export interface CrewPieceRead {
  /** The state itself, for a list's order, a word per state, and an edit's `seen`. */
  readonly stage: CrewTask["state"];
  /** Nothing more happens to it: in, closed or taken off. */
  readonly finished: boolean;
  readonly landed: boolean;
  /** Finished with no code to put in: a question answered, a review given. */
  readonly closed: boolean;
  /** Taken off the plan. */
  readonly discarded: boolean;
  /** Put down by its run's stop before anybody started it: not started, never dropped. */
  readonly leftByStop: boolean;
  /** Its builder asked something and waits; an older Mate says it by the state alone. */
  readonly asks: boolean;
}

export function crewPieceRead({
  state,
  standing,
}: Pick<CrewTask, "state" | "standing">): CrewPieceRead {
  const discarded = state === "discarded";
  return {
    stage: state,
    finished: CREW_FINISHED_TASK_STATES.has(state),
    landed: state === "landed",
    closed: CREW_NO_CODE_TASK_STATES.has(state),
    discarded,
    leftByStop: discarded && standing === "next",
    asks:
      standing === undefined || standing === "unknown"
        ? state === "blocked"
        : standing === "asks" || standing === "asks-lead" || standing === "asks-mate",
  };
}

/** What an older Mate's frame leaves to tell a piece's standing by. */
export interface CrewStandsBy {
  readonly needs: ReadonlyArray<CrewAttention>;
  readonly run: { readonly busy: boolean; readonly landing: CrewRun["options"]["landing"] };
  readonly working: ReadonlySet<string>;
}

/** What a piece is at and who acts on it. */
export function crewPieceStands(task: CrewTask, by: CrewStandsBy): CrewPieceStands {
  return task.standing === undefined || task.standing === "unknown"
    ? standsOfOlder(task, by)
    : task.standing;
}

function standsOfOlder(task: CrewTask, { needs, run, working }: CrewStandsBy): CrewPieceStands {
  const at = task.state;
  switch (at) {
    case "landed":
      return "in";
    case "answered":
    case "reviewed":
    case "proposed":
      return at;
    case "discarded":
      return "dropped";
  }
  if (task.withLead === true) return "with-lead";
  const has = (kind: CrewAttention["kind"]) =>
    needs.some((need) => need.kind === kind && need.taskId === task.id);
  const broke = needs.some((need) => need.taskId === task.id && need.kind in CREW_BROKE_WORDS);
  if (broke || at === "parked") return "broke";
  const works = working.has(task.owner);
  switch (at) {
    case "queued":
      return "next";
    case "blocked":
      if (has("question")) return "asks";
      return task.waitsFor === "mate" ? "asks-mate" : "asks-lead";
    case "waiting-on-you":
    case "review":
    case "ready": {
      if ((task.reviewing ?? []).length > 0 || works) return "checking";
      if (crewLeadJudges(task, run, needs)) return "lead-reviews";
      if (at === "waiting-on-you") return "review";
      const itself =
        run.landing === "check" ||
        (run.landing === "lead" && at === "ready" && !has("ready-to-land"));
      return itself ? "checking" : "review";
    }
    case "working":
    case "rework":
      return works ? "building" : "started";
    default:
      return "checking";
  }
}

/**
 * Whether a built piece is its lead's to judge, so its Accept is not asked of the person: its run is
 * on and gives its reviews to the lead (`landing`), and the Mate has not passed it on to the person,
 * which it does once the lead leaves it unattended (its `review-wait` row). The person may still
 * accept it from its sheet.
 */
export function crewLeadJudges(
  task: Pick<CrewTask, "id" | "state">,
  run: CrewStandsBy["run"],
  attention: ReadonlyArray<Pick<CrewAttention, "kind" | "taskId">>,
): boolean {
  return (
    task.state === "review" &&
    run.busy &&
    run.landing === "lead" &&
    !attention.some((need) => need.kind === "review-wait" && need.taskId === task.id)
  );
}

/** A run's pieces as the Mate says them. */
export interface CrewRunWorkRead {
  /** Everything of the run in its plan's order, its reviews and what was dropped included. */
  readonly tasks: ReadonlyArray<CrewTask>;
  /** How many of its pieces are in the code, of how many agreed; `null` where not known. */
  readonly count: { readonly inCode: number; readonly total: number } | null;
  /** Its counted pieces' ids, in order: a piece's place among them ("Piece 2 of 4"). */
  readonly counted: ReadonlyArray<string>;
}

/** What `run` is made of; with no run, everything on the crew's Board, uncounted. */
export function crewRunWorkOf(
  snapshot: Pick<CrewSnapshot, "board" | "work" | "progress">,
  run: Pick<CrewRun, "id" | "startedAt"> | null,
): CrewRunWorkRead {
  const { tasks } = snapshot.board;
  if (run === null) return { tasks, count: null, counted: [] };
  const { work, progress } = snapshot;
  if (work?.run === run.id) {
    const byId = new Map(tasks.map((task) => [task.id, task]));
    return {
      tasks: work.tasks.flatMap((id) => byId.get(id) ?? []),
      count: { inCode: work.done, total: work.counted.length },
      counted: work.counted,
    };
  }
  const start = Date.parse(run.startedAt);
  const since = (at: string | null) => at !== null && Date.parse(at) >= start;
  return {
    // Made since the run began, or an earlier one it carries on.
    tasks: tasks
      .filter(
        (task) =>
          since(task.createdAt) ||
          (!crewOffPlan(task.state) && (task.state !== "landed" || since(task.landedAt))),
      )
      .sort((left, right) => left.number - right.number),
    count: progress === undefined ? null : { inCode: progress.done, total: progress.total },
    counted: [],
  };
}

/** Where a piece stands among its run's, as its card counts them; `null` for one not counted. */
export function crewPieceOrdinal(
  { counted }: Pick<CrewRunWorkRead, "counted">,
  taskId: string,
): { readonly at: number; readonly of: number } | null {
  const at = counted.indexOf(taskId);
  return at < 0 ? null : { at: at + 1, of: counted.length };
}

/** The first of the pieces `ids` names that is not in yet: what a piece waits for. */
export const crewPieceAfter = (
  ids: ReadonlyArray<string>,
  tasksById: ReadonlyMap<string, CrewTask>,
): CrewTask | undefined =>
  ids
    .map((id) => tasksById.get(id))
    .find((task) => {
      if (task === undefined) return false;
      const { landed, closed } = crewPieceRead(task);
      return !landed && !closed;
    });

/** Whose word a begun piece waits for: its crew's lead's, where its builder named no piece. */
export const crewWordFrom = (
  task: Pick<CrewTask, "waitsForWord">,
  crewmates: CrewSnapshot["crewmates"],
): CrewSnapshot["crewmates"][number] | undefined =>
  task.waitsForWord === true ? crewmates.find((mate) => mate.kind === "lead") : undefined;

/** Whose move a piece is: who judges it once it is built, before that who builds it. */
export const crewPieceWith = (
  task: Pick<CrewTask, "owner" | "state" | "reviewing">,
  crewmates: CrewSnapshot["crewmates"],
): CrewSnapshot["crewmates"][number] | undefined => {
  const judge = task.state === "review" ? task.reviewing?.[0] : undefined;
  return crewmates.find((mate) => mate.handle === (judge ?? task.owner));
};

/**
 * Whom a piece whose crewmate has no turn on it waits for: whose move the piece it comes after is,
 * else its lead's word; `undefined` for nobody. A review never waits for the piece it reviews.
 */
export const crewWaitsFor = (
  task: Pick<CrewTask, "dependsOn" | "reviews" | "waitsForWord">,
  tasks: ReadonlyArray<CrewTask>,
  crewmates: CrewSnapshot["crewmates"],
): CrewSnapshot["crewmates"][number] | undefined => {
  const after = crewPieceAfter(
    task.dependsOn.filter((id) => id !== task.reviews),
    new Map(tasks.map((each) => [each.id, each])),
  );
  return after === undefined ? crewWordFrom(task, crewmates) : crewPieceWith(after, crewmates);
};
