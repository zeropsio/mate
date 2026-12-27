/**
 * What the Mate says of its crew's run, as every surface reads it: each piece's standing
 * (`CrewTask.standing`) and what the run is made of (`CrewSnapshot.work`). An older Mate sends
 * neither: only here is a standing told from its piece's state, and its count, where it sends none,
 * is not known.
 */
import type {
  CrewAttention,
  CrewPieceStands,
  CrewRun,
  CrewSnapshot,
  CrewTask,
} from "@t3tools/contracts";

import { crewOffPlan } from "@t3tools/shared/crewPieces";

import { crewAcceptWaits, crewLeadJudges } from "./builderWork.ts";
import { CREW_BROKE_WORDS } from "./phrases.ts";

/** What an older Mate's frame leaves to tell a piece's standing by. */
export interface CrewStandsBy {
  readonly needs: ReadonlyArray<CrewAttention>;
  readonly run: Pick<CrewRun, "state" | "options"> | null;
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
      const builder = { handle: task.owner, name: task.owner, working: works };
      if (crewAcceptWaits(task, [builder]) !== null) return "checking";
      if (crewLeadJudges(task, run, needs)) return "lead-reviews";
      if (at === "waiting-on-you") return "review";
      const itself =
        run?.options.landing === "check" ||
        (run?.options.landing === "lead" && at === "ready" && !has("ready-to-land"));
      return itself ? "checking" : "review";
    }
    case "working":
    case "rework":
      return works ? "building" : "started";
    default:
      return "checking";
  }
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
          (!crewOffPlan(task) && (task.state !== "landed" || since(task.landedAt))),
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
