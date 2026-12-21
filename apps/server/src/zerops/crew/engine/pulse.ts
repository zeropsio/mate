/**
 * A crew's pulse (`CrewPulse`): whether it runs, from the turns that really run and the crew's own
 * steps under way, never from its plan; and its crewmates' newest finished words (`CrewSaid`).
 * Pure, over the crew's state and what its frame reads beside it. Every time it names is one the
 * crew recorded, never the clock's, so reading it again while nothing moved says the same.
 *
 * @module crew/engine/pulse
 */
import type { CrewAttention, CrewProgress, CrewPulse, CrewSaid } from "@t3tools/contracts";
import { firstLineWords } from "@t3tools/shared/messagePreview";
import * as DateTime from "effect/DateTime";

import { runProgress, waitsOnMate } from "./decide.run.ts";
import { isAtWork, isWorking, loginAtLimit, membersInOrder, type CrewState } from "./state.ts";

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
/** A run's pause at a limit it was started with, not a person's. */
const AT_LIMIT: ReadonlySet<string> = new Set(["usage", "budget", "time"]);

const iso = (millis: number): string => DateTime.formatIso(DateTime.makeUnsafe(millis));

/** The crew's run at work (`isAtWork`): the one starting, else the one on or finishing. */
const runAtWork = (state: CrewState) =>
  isAtWork(state) ? (state.starting?.run ?? state.run) : null;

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
  const turns = members.filter((member) => member.active !== null);
  const coming = members.filter(
    (member) => member.active === null && isWorking(state, member.handle),
  );
  const inFlight = Object.entries(state.effects).filter(
    ([id, effect]) => !held.has(id) && !MOVES_NOTHING.has(effect.kind),
  );
  if (
    turns.length > 0 ||
    coming.length > 0 ||
    inFlight.some(([, e]) => e.kind === "crew.deliver")
  ) {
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
  if (members.some((member) => loginAtLimit(state, member.login))) return waits("limit");
  if (input.needs.length > 0) return waits("you");
  if (startHeld || waitsOnMate(state)) return waits("mate");
  return pulse({ kind: "still" }, lastEnd);
};

/**
 * The newest finished message of the crew's crewmates: the last words of a turn that ended, on one
 * line (`firstLineWords`, its credentials masked); none before one, and none of a crewmate whose
 * last turn said nothing. A crewmate's words of a turn running now are not finished.
 */
export const crewSaidOf = (state: CrewState): CrewSaid | undefined => {
  let said: CrewSaid | undefined;
  let at = Number.NEGATIVE_INFINITY;
  for (const member of membersInOrder(state)) {
    const note = member.lastNote;
    const end = member.lastEnd;
    if (note === null || end === null || end.at <= at) continue;
    const words = firstLineWords(note.text);
    if (words === null) continue;
    said = { handle: member.handle, words, at: iso(end.at) };
    at = end.at;
  }
  return said;
};

/**
 * How far the crew's run at work is: `runProgress`'s pieces done of planned. None while no run of
 * it is at work, and none for a run with no piece yet.
 */
export const crewProgressOf = (
  state: CrewState,
  needs: ReadonlyArray<CrewAttention>,
): CrewProgress | undefined => {
  const run = runAtWork(state);
  if (run === null) return undefined;
  const { done, total } = runProgress(state, run, needs.length > 0);
  return total === 0 ? undefined : { done, total };
};
