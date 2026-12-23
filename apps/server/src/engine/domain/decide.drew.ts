/**
 * What the conversation's runs drew: a design's file this Mate's own agent changed (the designs'
 * service tells it apart from a person's write and a save taken in from git) belongs to every run
 * at work when the file was last written, with what became of it over the whole run. Two runs at
 * work then both drew it, since nothing tells them apart; a run not started yet or already ended
 * drew nothing then.
 *
 * What a helper draws on after the run that started it ended (Claude's in the background) is that
 * run's work, whichever turn is open meanwhile. That run shows it until a later turn tells of the
 * helper (`HelpersTold`): each such turn shows what the helpers it tells of drew, and the last one,
 * which sums up, what all of them drew.
 *
 * @module engine/domain/decide.drew
 */
import { drewThen, type DrewHow, type RunId } from "@t3tools/contracts";

import type { Command } from "./command.ts";
import type { StepBuilder } from "./decide.step.ts";
import type { ConversationState, RunRecord, HelperDrawn } from "./state.ts";

type Drew = Extract<Command, { readonly _tag: "AgentDrew" }>;

const atWork = (run: RunRecord, at: number): boolean =>
  run.startedAt !== null && run.startedAt <= at && (run.endedAt === null || at <= run.endedAt);

const then = (first: DrewHow | null | undefined, how: DrewHow): DrewHow | null =>
  first === undefined || first === null ? how : drewThen(first, how);

/** A design's file by its names. */
type Named = Pick<Drew, "design" | "file">;
const sameFile = (one: Named, two: Named): boolean =>
  one.design === two.design && one.file === two.file;

const drawnIn = (run: RunRecord, named: Named) => run.drew?.find((each) => sameFile(each, named));

/** Puts on a run what became of a file; null: the run shows it no more. */
const show = (b: StepBuilder, runId: RunId, { design, file }: Named, how: DrewHow | null): void => {
  const drawn = drawnIn(b.run(runId), { design, file });
  if (drawn === undefined ? how === null : drawn.how === how) return;
  b.emit({ _tag: "RunDrew", runId, design, file, how });
};

/** A helper of the agent's: the run whose turn started it, and when it ended (absent: it goes on). */
interface Helper {
  readonly key: string;
  readonly runId: RunId | null;
  readonly endedAt?: number;
  /** It was stopped or lost: no turn is owed for its result. */
  readonly cut?: boolean;
  /** The run that tells of it, where its own had ended. */
  readonly toldIn?: RunId | undefined;
}

/** The helpers of the kept runs. */
const helpersOf = (state: ConversationState): ReadonlyArray<Helper> => [
  ...Object.values(state.items).flatMap(({ key, runId, body }) =>
    key === null || body.kind !== "work" || body.workKind !== "helper" ? [] : [{ key, runId }],
  ),
  ...Object.entries(state.closedItems).flatMap(([runId, closed]) =>
    Object.entries(closed).flatMap(([key, { helper, endedAt = 0, toldIn }]) =>
      helper === undefined
        ? []
        : [
            {
              key,
              runId: runId as RunId,
              endedAt,
              cut: helper === "stopped" || helper === "lost",
              toldIn,
            },
          ],
    ),
  ),
];

/** Whether a helper outlived the run that started it. */
const outlived = (state: ConversationState, { runId, endedAt }: Helper): boolean => {
  const ended = runId === null ? undefined : state.runs[runId]?.endedAt;
  return ended !== undefined && ended !== null && (endedAt === undefined || endedAt > ended);
};

const byOrdinal = (state: ConversationState) => (left: RunId, right: RunId) =>
  (state.runs[left]?.ordinal ?? 0) - (state.runs[right]?.ordinal ?? 0);

/** The runs that tell of what a run's helpers did after it, and which files each shows. */
const tellers = (state: ConversationState, from: RunId) => {
  const helpers = helpersOf(state).filter(({ runId }) => runId === from);
  const told = new Map(helpers.flatMap(({ key, toldIn }) => (toldIn ? [[key, toldIn]] : [])));
  const runs = [...new Set(told.values())].toSorted(byOrdinal(state));
  // None goes on or waits for its turn: the last reply sums them all up.
  const done = helpers.every(
    (helper) =>
      helper.endedAt !== undefined &&
      (helper.cut === true || told.has(helper.key) || !outlived(state, helper)),
  );
  return {
    runs,
    shows: (run: RunId, drawn: HelperDrawn): boolean =>
      (done && run === runs.at(-1)) || drawn.helpers.some((key) => told.get(key) === run),
  };
};

/**
 * Shows what helpers drew after their run in the runs it belongs to now. A run that ended keeps
 * what it showed, but for what was drawn by its end (`at`) and what it is found to tell of
 * (`teller`).
 */
const tellDrawn = (
  b: StepBuilder,
  { at = b.now, teller, newly }: { at?: number; teller?: RunId; newly?: Named } = {},
): void => {
  for (const from of new Set(b.state.helpersDrew.map((drawn) => drawn.runId))) {
    const { runs, shows } = tellers(b.state, from);
    for (const drawn of b.state.helpersDrew.filter((each) => each.runId === from)) {
      const showing = runs.filter((run) => shows(run, drawn));
      const kept = showing.length === 0 || showing.includes(from);
      show(b, from, drawn, kept ? drawn.how : drawn.own);
      for (const id of showing) {
        const run = b.state.runs[id];
        if (id === from || run === undefined) continue;
        if (id !== teller && run.endedAt !== null && run.endedAt < at) continue;
        const isNew = newly !== undefined && sameFile(newly, drawn);
        if (isNew || drawnIn(run, drawn) === undefined) show(b, id, drawn, drawn.how);
      }
    }
  }
};

const told = (b: StepBuilder, runId: RunId, helpers: ReadonlyArray<Helper>): void => {
  if (helpers.length === 0) return;
  b.emit({ _tag: "HelpersTold", runId, helpers: helpers.map(({ key }) => key) });
  tellDrawn(b, { teller: runId });
};

/** The finished helpers no turn told of yet, whose own run had ended before them. */
const untold = (b: StepBuilder): ReadonlyArray<Helper> =>
  helpersOf(b.state).filter(
    (helper) =>
      helper.endedAt !== undefined &&
      helper.cut !== true &&
      helper.toldIn === undefined &&
      outlived(b.state, helper),
  );

/**
 * A turn the agent opened itself takes in every finished helper not told of yet: those that ended
 * between turns, and those that ended while the turn before it ran on without a further step
 * (Claude hands these over in a turn of their own, which names nothing). With none left, and
 * nothing named that woke it (`again`), it is one more turn over the results the last one took.
 */
export const takeResults = (b: StepBuilder, runId: RunId, again = false): void => {
  const due = untold(b);
  if (due.length > 0 || !again) return told(b, runId, due);
  const run = b.run(runId);
  const last = helpersOf(b.state).filter(({ toldIn }) => toldIn !== undefined && toldIn !== runId);
  const latest = last
    .map(({ toldIn }) => toldIn!)
    .toSorted(byOrdinal(b.state))
    .at(-1);
  told(
    b,
    runId,
    last.filter((helper) => helper.toldIn === latest && helper.runId === run.joins),
  );
};

/** The agent took every result: one no turn of its own told of went into the turn that ran then. */
export const resultsTaken = (b: StepBuilder): void => {
  const runs = Object.values(b.state.runs).toSorted((one, two) => one.ordinal - two.ordinal);
  const byRun = Map.groupBy(
    untold(b),
    ({ endedAt = 0 }) =>
      runs.find((run) => run.startedAt !== null && (run.endedAt === null || endedAt <= run.endedAt))
        ?.id,
  );
  for (const [run, helpers] of byRun) if (run !== undefined) told(b, run, helpers);
};

/** A file one of a run's helpers drew after it, `helper` where a call names the file. */
const helperDrew = (
  b: StepBuilder,
  run: RunRecord,
  helper: string | null,
  { design, file, how, at }: Drew,
): void => {
  const named = { design, file };
  const held = b.state.helpersDrew.find((each) => each.runId === run.id && sameFile(each, named));
  const total = then(held === undefined ? drawnIn(run, named)?.how : held.how, how);
  if (held?.how === total && (helper === null || held.helpers.includes(helper))) return;
  b.emit({ _tag: "HelperDrew", runId: run.id, helper, design, file, how: total });
  tellDrawn(b, { at, newly: named });
};

const runDrew = (b: StepBuilder, run: RunRecord, command: Drew): void => {
  show(b, run.id, command, then(drawnIn(run, command)?.how, command.how));
  // A turn that tells of helpers draws on what they drew: a later one shows it so.
  for (const drawn of b.state.helpersDrew)
    if (sameFile(drawn, command) && tellers(b.state, drawn.runId).runs.includes(run.id))
      helperDrew(b, b.run(drawn.runId), null, command);
};

export const agentDrew = (b: StepBuilder, command: Drew): void => {
  const { at, helper } = command;
  const runs = Object.values(b.state.runs);
  const helpers = helpersOf(b.state);
  const by = helpers.find(({ key }) => key === helper)?.runId ?? null;
  const from = by === null ? undefined : b.state.runs[by];
  if (helper !== undefined && from !== undefined) {
    if (atWork(from, at)) runDrew(b, from, command);
    else if (from.endedAt !== null && at > from.endedAt) helperDrew(b, from, helper, command);
    return;
  }
  const working = runs.filter((run) => atWork(run, at));
  for (const run of working) runDrew(b, run, command);
  if (working.length > 0) return;
  // Written between turns, and no call names it: the latest run whose helpers drew on then.
  const behind = runs.findLast(
    (run) =>
      run.endedAt !== null &&
      run.endedAt < at &&
      helpers.some(
        ({ runId, endedAt }) => runId === run.id && (endedAt === undefined || at <= endedAt),
      ),
  );
  if (behind !== undefined) helperDrew(b, behind, null, command);
};
