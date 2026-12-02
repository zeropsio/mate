/**
 * The Crew tab's head: the goal's title, and the mode line under it — what the
 * crew is doing, how far its plan is, and its one press (the owner's
 * decision, 2026-09-29: one Stop, and *Keep going…* when a limit stopped it) —
 * and the crew's limits on a quiet line of their own, in every state, so
 * nothing moves when a run starts or stops (the owner, 2026-12-02: "simplify,
 * unify, make clearer"; state changes in place): where a run stands while it
 * is on, where it stood once paused or stopped, the limits the next run keeps
 * at rest. How far the plan is and the limits are the conversation's line's
 * words (`crewPlanProgress`, `crewRunLimitsWords`): one fact, said one way.
 *
 * - No run on: it works when you give it something; while someone works, it
 *   works with you, and *Let it work on its own…* starts a run; while nobody
 *   works and something waits on you, it says so; while its copies are being
 *   made, it says so as the crew card does.
 * - A run running: working on its own, and *Stop*. Pause is no longer
 *   offered. Only a crewmate at work is "working", its clock running on; with
 *   nobody at work and something waiting on you it says so, its clock
 *   standing.
 * - A run stopped by a limit: which, and *Keep going…* — for its time, only
 *   while something is left to do. A refused turn offers *Try again*.
 *
 * A viewer who may not run the crew (D6) is offered *Stop* alone: a colleague
 * stops what they may not start (`crewModePressLock`).
 *
 * Pure: every word comes from the crew phrases.
 */
import {
  CREW_BOARD_TASK_UNREAD,
  CREW_BRIEF_EMPTY_WORD,
  CREW_BUILDS_ON_MAIN,
  CREW_COPIES_READYING,
  CREW_WAITING_ON_YOU,
  CREW_MODE_PRESS,
  CREW_MODE_PRESS_LINES,
  CREW_WORKING_WITH_YOU,
  CREW_WORKS_WHEN_ASKED,
  CREW_WRAPPING_UP,
  crewBriefPlainText,
  crewOnItsOwnWord,
  crewRunKeepsWords,
  crewRunLimitsWords,
  crewStoppedWords,
  crewStripPlanWord,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewAccess, CrewLock } from "@t3tools/client-runtime/zerops/crew/crewAccess";
import type { CrewMeter } from "@t3tools/client-runtime/zerops/crew/crewMeter";
import type { CrewRun, CrewSummary, CrewTask } from "@t3tools/contracts";
import { CREW_BRIEF_TEMPLATE } from "@t3tools/shared/crewTemplates";

import type { CrewDraftLine } from "../../ask/crewAsk.logic";
import { CREW_RUN_DEFAULT_LIMITS } from "./CrewRunDialog.logic";

export type CrewModePressKind = keyof typeof CREW_MODE_PRESS;

export interface CrewModePress {
  readonly kind: CrewModePressKind;
  readonly label: string;
  /** What it does: the press's tooltip. */
  readonly line: string;
}

export interface CrewModeLine {
  /** What the crew is doing. */
  readonly words: string;
  /** How far its plan is, as the conversation's line says it; `null` while the plan holds no piece. */
  readonly progress: string | null;
  /**
   * The crew's limits, in every state, so the head never changes height: where a run stands against
   * them while it is on or stopped, else the limits the next run keeps.
   */
  readonly limits: string;
  readonly press: CrewModePress | null;
}

export interface CrewModeInput {
  readonly run: CrewRun | null;
  /** How many crewmates' threads work right now. */
  readonly workingCount: number;
  readonly tasks: ReadonlyArray<Pick<CrewTask, "state">>;
  /** A crewmate's copy is still being made, as the crew card says it. */
  readonly readying?: boolean;
  /** Something stands on *Waiting on you*: an ask, a plan to start, work to land. */
  readonly waitsOnYou: boolean;
  /** Now, for the run's clock while a crew turn runs (`CrewRun.countingFrom`). */
  readonly nowMs: number;
  /** The plan the usage stop watches (`crewPlanOf`); "your plan" while unnamed. */
  readonly plan?: string;
  /** Whether the crew's run costs money or a plan's usage (`crewMetered`). */
  readonly meter: CrewMeter;
}

const press = (kind: CrewModePressKind): CrewModePress => ({
  kind,
  label: CREW_MODE_PRESS[kind],
  line: CREW_MODE_PRESS_LINES[kind],
});

/** A task someone is on, with or without a turn running: made, checked or going in. */
const AT_WORK: ReadonlySet<CrewTask["state"]> = new Set([
  "working",
  "rework",
  "merging",
  "checking",
  "landing",
]);

const atWork = (input: Pick<CrewModeInput, "workingCount" | "tasks">): boolean =>
  input.workingCount > 0 || input.tasks.some((task) => AT_WORK.has(task.state));

const leftToDo = (input: CrewModeInput): boolean =>
  atWork(input) || input.tasks.some((task) => task.state === "queued");

/**
 * Where a running run stands: at work while a crewmate's turn runs, its clock running on from
 * when the Mate read it; else waiting on you when something does, or between turns, its clock
 * standing. A task left at work with no turn running (stopped midway, a conflict, a failed check)
 * is work left to do, never a crewmate working.
 */
export function crewRunStanding(
  run: Pick<CrewRun, "elapsedMs" | "countingFrom">,
  input: Omit<CrewModeInput, "run" | "plan" | "meter">,
): { readonly at: "working" | "waiting-on-you" | "between"; readonly elapsedMs: number } {
  const working = input.workingCount > 0 || run.countingFrom != null;
  if (!working) {
    return { at: input.waitsOnYou ? "waiting-on-you" : "between", elapsedMs: run.elapsedMs };
  }
  const from = run.countingFrom == null ? null : Date.parse(run.countingFrom);
  return {
    at: "working",
    elapsedMs: run.elapsedMs + (from === null ? 0 : Math.max(0, input.nowMs - from)),
  };
}

/**
 * How far a crew's plan is: its pieces in the Mate's code of every piece on it — a piece the lead
 * only proposed, or one dropped, is not on it; `null` while it holds none. The conversation's line
 * and the Crew tab's head both say this.
 */
export function crewPlanProgress(
  tasks: ReadonlyArray<Pick<CrewTask, "state">>,
): { readonly done: number; readonly total: number } | null {
  const onPlan = tasks.filter((task) => task.state !== "proposed" && task.state !== "discarded");
  if (onPlan.length === 0) return null;
  return { done: onPlan.filter((task) => task.state === "landed").length, total: onPlan.length };
}

export function crewModeLine(input: CrewModeInput): CrewModeLine {
  const { run } = input;
  const plan = crewPlanProgress(input.tasks);
  const progress = plan === null ? null : crewStripPlanWord(plan.done, plan.total);
  // Where a run stood when it stopped, or the limits the next one keeps: the last run's, else the
  // run dialog's first.
  const stood =
    run === null ? null : crewRunLimitsWords(run, run.elapsedMs, input.meter, input.plan);
  const keeps = crewRunKeepsWords(
    run === null ? CREW_RUN_DEFAULT_LIMITS : run.options,
    input.meter,
    input.plan,
  );
  const line = (words: string, pressed: CrewModePress | null, limits: string): CrewModeLine => ({
    words,
    progress,
    limits,
    press: pressed,
  });
  if (run === null || run.state === "finished" || run.state === "stopped") {
    const limits = run?.state === "stopped" && stood !== null ? stood : keeps;
    if (input.readying === true) return line(CREW_COPIES_READYING, null, limits);
    if (atWork(input)) return line(CREW_WORKING_WITH_YOU, press("letItWork"), limits);
    return line(input.waitsOnYou ? CREW_WAITING_ON_YOU : CREW_WORKS_WHEN_ASKED, null, limits);
  }
  const limits = stood ?? keeps;
  switch (run.state) {
    case "running": {
      const { at, elapsedMs } = crewRunStanding(run, input);
      return line(
        crewOnItsOwnWord(at),
        press("stop"),
        crewRunLimitsWords(run, elapsedMs, input.meter, input.plan),
      );
    }
    case "finishing":
      return line(CREW_WRAPPING_UP, null, limits);
    case "paused": {
      const words = crewStoppedWords(run, input.plan);
      switch (run.reason) {
        case "refused":
          return line(words, press("tryAgain"), limits);
        case "time":
          return line(words, leftToDo(input) ? press("keepGoing") : null, limits);
        case "budget":
        case "usage":
        case "person":
        case null:
          return line(words, press("keepGoing"), limits);
      }
    }
  }
}

/** Where the crew builds, on the head's one line for it, and the Board task its run is for. */
export interface CrewWhereLine {
  readonly words: string;
  /** The Board task the run that is on is for, by its title in quotes; `null` for none. */
  readonly task: string | null;
}

/**
 * The head's where line, in every state with a crew so the head never changes height: the Draft
 * the run that is on works in, or where the next run would build, as the crew card says it
 * (`crewDraftLine`), else on main; and, while its run is for one, the Board task — by its title,
 * or as its Board task while the Board is unread.
 */
export function crewWhereLine(
  draft: CrewDraftLine | null,
  task: { readonly title: string | null } | null,
): CrewWhereLine {
  return {
    words: draft?.words ?? CREW_BUILDS_ON_MAIN,
    task: task === null ? null : task.title === null ? CREW_BOARD_TASK_UNREAD : `“${task.title}”`,
  };
}

/**
 * What the mode line's press meets for this viewer, by what it sends: *Stop*
 * is every member's — a runaway crew on somebody's account never waits for
 * them — while *Keep going…* and *Try again* resume the run and *Let it work
 * on its own…* starts one, each reaching the whole crew.
 */
export function crewModePressLock(
  kind: CrewModePressKind,
  run: Pick<CrewRun, "id"> | null,
  access: Pick<CrewAccess, "command" | "crew">,
): CrewLock | null {
  switch (kind) {
    case "stop":
      return run === null ? access.crew : access.command({ _tag: "stop", runId: run.id });
    case "keepGoing":
    case "tryAgain":
      return run === null ? access.crew : access.command({ _tag: "resume", runId: run.id });
    case "letItWork":
      return access.crew;
  }
}

interface CrewGoalTitle {
  /** The goal's title, or the question it answers while it has none. */
  readonly title: string;
  readonly placeholder: boolean;
  /** Its first lines, on hover; `null` while there are none worth reading. */
  readonly hover: string | null;
}

const TEMPLATE_TITLE = "New brief";
const TEMPLATE_OPENING = crewBriefPlainText(CREW_BRIEF_TEMPLATE).split("\n")[0];

/** The head's title: the goal's own, never the template's placeholder. */
export function crewGoalTitle(
  crew: Pick<CrewSummary, "briefTitle" | "briefExcerpt">,
): CrewGoalTitle {
  const plain = crewBriefPlainText(crew.briefExcerpt);
  const hover = plain === "" || plain.split("\n")[0] === TEMPLATE_OPENING ? null : plain;
  const title = crew.briefTitle.trim();
  return title === "" || title === TEMPLATE_TITLE
    ? { title: CREW_BRIEF_EMPTY_WORD, placeholder: true, hover }
    : { title, placeholder: false, hover };
}
