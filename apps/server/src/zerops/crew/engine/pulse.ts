/**
 * A crew's pulse (`CrewPulse`): whether it runs, from the turns that really run and the crew's own
 * steps under way, never from its plan; and its crewmates' newest finished words (`CrewSaid`).
 * Pure, over the crew's state and what its frame reads beside it. Every time it names is one the
 * crew recorded, never the clock's, so reading it again while nothing moved says the same.
 *
 * @module crew/engine/pulse
 */
import type {
  CrewAttention,
  CrewPieceStands,
  CrewProgress,
  CrewPulse,
  CrewSaid,
} from "@t3tools/contracts";
import * as DateTime from "effect/DateTime";

import { runProgress, waitsOnMate } from "./decide.run.ts";
import { pieceStands } from "./pieceStands.ts";
import { runWorkOf } from "./runWork.ts";
import {
  isAtWork,
  isTurnPurpose,
  loginHold,
  membersInOrder,
  openTaskOf,
  tasksInOrder,
  tasksOf,
  type CrewState,
  type MemberRecord,
} from "./state.ts";

/** What the crew's pulse reads beside its state. */
export interface PulseInput {
  /** What waits on the person now (`crewNeedsYou`). */
  readonly needs: ReadonlyArray<CrewAttention>;
  /** The effects the Mate's update holds back now, of every owner (`CrewView.heldForUpdate`). */
  readonly held: ReadonlyArray<string>;
  /** The crew at work a start up next waits out, by its name (`CrewView.behind`). */
  readonly behind?: string | undefined;
}

/** The crew's own steps, by the effects that do them. */
const STEP_OF: Readonly<Record<string, NonNullable<CrewPulse["step"]>>> = {
  "crew.copy.acquire": "starting",
  "crew.tree.start": "starting",
  "crew.lane.create": "starting",
  "crew.lane.reset": "starting",
  "crew.lane.keep": "starting",
  "crew.mergeIn": "checking",
  "crew.check": "checking",
  "crew.land": "landing",
  "crew.tree.handBack": "landing",
  "crew.draft.copy": "landing",
};
/** Which step of several under way the pulse says: the one nearest the run's end. */
const STEP_ORDER: ReadonlyArray<NonNullable<CrewPulse["step"]>> = [
  "landing",
  "checking",
  "starting",
];
/** Effects that tell or tidy and move no piece: HQ told of the run, an idle copy given back, an app read. */
const MOVES_NOTHING: ReadonlySet<string> = new Set([
  "crew.taskProgress",
  "crew.copy.release",
  "crew.app.probe",
]);
/** A past run's pause at a spend or time limit it was started with, not a person's. */
const AT_LIMIT: ReadonlySet<string> = new Set(["budget", "time"]);

/** A crewmate its login holds (`loginHold`) that has work to go on with: the lead's, or a piece. */
const heldWithWork = (state: CrewState, member: MemberRecord): boolean =>
  loginHold(state, member.login) !== null &&
  (member.kind === "lead" ||
    openTaskOf(state, member.handle) !== undefined ||
    tasksOf(state, member.handle).some((task) => task.state === "queued"));

const iso = (millis: number): string => DateTime.formatIso(DateTime.makeUnsafe(millis));

/** The crew's run at work (`isAtWork`): the one starting, else the one on or finishing. */
const runAtWork = (state: CrewState) =>
  isAtWork(state) ? (state.starting?.run ?? state.run) : null;

/** Who has a turn running, in seat order, whether a run of the crew is on or not. */
export const crewTurnsOf = (state: CrewState): ReadonlyArray<MemberRecord> =>
  membersInOrder(state).filter((member) => member.active !== null);

/**
 * Whether the crew runs now (`CrewPulse`), while a run of it is on, starts or is up next; none
 * otherwise. In order: it works while a crewmate has a turn running (named in seat order) or one
 * is on its way, or else while its own step runs; it waits for its Mate's update, a limit, a pause,
 * the Mate's crew at work, the person or the Mate; and a running run none of these holds stands
 * still, which its lead is woken for (`standing`).
 */
export const crewPulseOf = (state: CrewState, input: PulseInput): CrewPulse | undefined => {
  const run = runAtWork(state);
  if (run === null && state.upNext === null) return undefined;
  const members = membersInOrder(state);
  const ends = members.flatMap((member) => (member.lastEnd === null ? [] : [member.lastEnd.at]));
  const lastEnd = Math.max(run?.startedAt ?? state.upNext?.at ?? 0, ...ends);
  const pulse = (
    fields: Omit<CrewPulse, "since" | "who">,
    since: number,
    who: ReadonlyArray<string> = [],
  ) => ({
    ...fields,
    since: iso(since),
    who: [...who],
  });

  const held = new Set(input.held);
  const turns = crewTurnsOf(state);
  // A turn sent and not started yet is on its way, but for one the update holds back.
  const coming = Object.entries(state.deliveries).some(
    ([id, delivery]) => !held.has(id) && isTurnPurpose(delivery.purpose),
  );
  const inFlight = Object.entries(state.effects).filter(
    ([id, effect]) => !held.has(id) && !MOVES_NOTHING.has(effect.kind),
  );
  if (turns.length > 0 || coming || inFlight.some(([, e]) => e.kind === "crew.deliver")) {
    // The run's working stretch; a paused run's turn still ending counts from its own start.
    const oldest = turns.length === 0 ? lastEnd : Math.min(...turns.map((m) => m.active!.since));
    return pulse(
      { kind: "works" },
      run?.since ?? oldest,
      turns.map((member) => member.handle),
    );
  }
  const startHeld = (state.starting?.held ?? []).length > 0;
  const steps = new Set(inFlight.flatMap(([, effect]) => STEP_OF[effect.kind] ?? []));
  if (state.starting !== null && !startHeld) steps.add("starting");
  const step = STEP_ORDER.find((each) => steps.has(each));
  if (step !== undefined || inFlight.length > 0) {
    return pulse({ kind: "works", ...(step === undefined ? {} : { step }) }, lastEnd);
  }

  const waits = (on: NonNullable<CrewPulse["on"]>, since = lastEnd) =>
    pulse({ kind: "waits", on }, since);
  if (Object.entries(state.effects).some(([id]) => held.has(id))) return waits("update");
  if (run === null) {
    return pulse(
      {
        kind: "waits",
        on: "crew",
        ...(input.behind === undefined ? {} : { behind: input.behind }),
      },
      state.upNext!.at,
    );
  }
  if (run.state === "paused") {
    return waits(
      run.reason !== null && AT_LIMIT.has(run.reason) ? "limit" : "paused",
      run.pausedAt ?? lastEnd,
    );
  }
  // Nobody works and a login holds crewmates with work: the crew is at its limit.
  if (members.some((member) => heldWithWork(state, member))) return waits("limit");
  if (input.needs.length > 0) return waits("you");
  if (startHeld || waitsOnMate(state)) return waits("mate");
  return pulse({ kind: "still" }, lastEnd);
};

/**
 * The newest finished message of the crew's crewmates (`MemberRecord.lastSaid`): the last words of
 * a turn that ended, whatever its crewmate does since; none before one. A running turn's words are
 * not finished.
 */
export const crewSaidOf = (state: CrewState): CrewSaid | undefined => {
  let said: CrewSaid | undefined;
  let at = Number.NEGATIVE_INFINITY;
  for (const member of membersInOrder(state)) {
    const last = member.lastSaid ?? null;
    if (last === null || last.at <= at) continue;
    said = { handle: member.handle, words: last.words, at: iso(last.at) };
    at = last.at;
  }
  return said;
};

/** A built piece's standings before it goes in. */
const IN_REVIEW: ReadonlySet<CrewPieceStands> = new Set(["checking", "lead-reviews", "review"]);
/** The standings of a review that stopped before its verdict, its lead's to settle or the person's. */
const BROKE_OFF: ReadonlySet<CrewPieceStands> = new Set(["broke", "with-lead"]);

/**
 * How far the crew's run at work is: `runProgress`'s pieces done of planned, and those of its pieces
 * built and not in yet, which wait for their review, check or landing, or are under it. None while no run of it is at work, and none for a run with no piece yet.
 */
export const crewProgressOf = (
  state: CrewState,
  needs: ReadonlyArray<CrewAttention>,
): CrewProgress | undefined => {
  const run = runAtWork(state);
  if (run === null) return undefined;
  const { done, total } = runProgress(state, run, needs);
  if (total === 0) return undefined;
  const counted = new Set(runWorkOf(state, run).counted);
  const tasks = tasksInOrder(state);
  // A piece whose review broke off is in no review: its lead or the person settles it first.
  const broke = new Set(
    tasks.flatMap((task) =>
      task.reviews !== undefined && BROKE_OFF.has(pieceStands(state, task, needs))
        ? [task.reviews]
        : [],
    ),
  );
  const review = tasks.filter(
    (task) =>
      counted.has(task.id) && !broke.has(task.id) && IN_REVIEW.has(pieceStands(state, task, needs)),
  ).length;
  return { done, total, review };
};
