/**
 * Turns the agent starts itself and the run each joins.
 *
 * @module engine/domain/decide.ownTurns
 */
import {
  isMateTaskConversation,
  type Principal,
  type RunId,
  type RunTrigger,
  type TurnHandle,
} from "@t3tools/contracts";

import { activeRun, type RunRecord } from "./state.ts";
import { refusedWith, steeredWith, whereWith } from "./told.ts";
import { takeResults } from "./decide.drew.ts";
import type { StepBuilder } from "./decide.step.ts";
import { withLostWorkNote } from "./decide.lostWork.ts";
import { endTurnDue, misfit, onAnothersLogin } from "./decide.sessions.ts";
import { queueRun, refusalsFor, wordsOf } from "./decide.queue.ts";
import {
  askAdmission,
  isAutoCompaction,
  markStarted,
  updatePerson,
  wordsGo,
  wordsLeft,
} from "./decide.runs.ts";
import { stop } from "./decide.send.ts";
import { chapterTask, taskActedFor } from "./decide.taskChange.ts";

/**
 * The run a turn the agent opened itself joins, and that run's principal: the steered run when the
 * turn is a steer's own, else the run whose turn started the oldest finished work still due (the
 * result the agent takes up first), else the latest that ran. A compaction's goes on with the run
 * it compacted; any other latest run is only the latest (`latest`): nothing says the turn goes on
 * with its work, so it takes none of its Drafts. It joins none when that run was stopped; with no
 * run before it there is nobody to act for.
 */
export const selfJoins = (
  b: StepBuilder,
  steered: RunId | undefined,
):
  | { readonly joins: RunId | null; readonly principal: Principal; readonly latest: boolean }
  | undefined => {
  const named = steered ?? b.state.reportsDue[0];
  // A message folded into a later run's turn never ran: the latest that ran is before it.
  const latestId =
    b.state.endedRuns.findLast((id) => b.state.runs[id]?.end?.kind !== "folded") ??
    b.state.latestRunId;
  // A run since forgotten (pruned with the oldest ended runs) gives way to the latest.
  const known = named === undefined ? undefined : b.state.runs[named];
  const joined = known ?? (latestId === null ? undefined : b.state.runs[latestId]);
  if (joined === undefined || joined.principal.kind === "engine") return undefined;
  // A run the person stopped stays stopped: a turn after it answers on a card of its own.
  const stopped = joined.end?.kind === "stopped";
  return {
    joins: stopped ? null : joined.id,
    principal: joined.principal,
    latest: known === undefined && !isAutoCompaction(joined),
  };
};

/** `turn` was filed under the run beside its own turn: its items are the run's, its end is not. */
export const filedBeside = (run: RunRecord, turn: TurnHandle | undefined): boolean =>
  turn !== undefined && turn !== run.turn && (run.filed?.some((f) => f.turn === turn) ?? false);

/**
 * The run a turn that opened while `sending`'s message is on its way is filed under: the steered
 * run for the turn a steer opened, the run whose finished work the agent's own turn takes up (as
 * a helper's late words go to their ended run), else the run on its way. Never one the person
 * stopped, nor the engine's own.
 */
const filingRun = (b: StepBuilder, sending: RunRecord, steered: RunId | undefined): RunRecord => {
  const taken = steered ?? b.state.reportsDue[0];
  const run = taken === undefined ? undefined : b.state.runs[taken];
  if (run === undefined || run.principal.kind === "engine" || run.end?.kind === "stopped") {
    return sending;
  }
  return run;
};

/**
 * A turn opened while a run's message is on its way: Claude and Antigravity end the agent's own
 * turn as the message lands and run the message in a turn of its own; Claude takes the message
 * into the turn a steer opened. The turn is filed beside a run's own turn (`filingRun`), which it
 * never moves: the run's own turn stays the one to stop and to end with.
 */
export const fileTurn = (
  b: StepBuilder,
  sending: RunRecord,
  turn: TurnHandle,
  providerTurnId: string | null,
  steered: RunId | undefined,
  wokenBy: ReadonlyArray<string> | undefined,
): void => {
  const own = steered === undefined;
  const under = filingRun(b, sending, steered);
  b.emit({
    _tag: "TurnFiled",
    runId: under.id,
    turn,
    providerTurnId,
    own,
    ...(own && wokenBy?.length ? { fromWork: true as const } : {}),
  });
  if (!own) return;
  takeResults(b, under.id);
  endTurnDue(b);
};

/** The run a steer still in flight was asked into, when `turn` is that steer's message. */
export const steerOpened = (b: StepBuilder, turn: TurnHandle): RunId | undefined => {
  const prefix = `${turn}/e/provider.steer/`;
  const effect = Object.values(b.state.effects).find(
    (entry) => entry.kind === "provider.steer" && entry.id.startsWith(prefix),
  );
  return effect?.runId ?? undefined;
};

/**
 * The run admitted (first in line, nothing of it sent) when it is a person's message that can go
 * into a running turn as a steer: words and files in the mode the turn runs in, on a session that
 * takes a steer and fits it, never a taken task's work (its brief, or the press that says a refused
 * one again), which starts a run of its own. The line keeps its order: a message behind it waits for it.
 */
export const waitingMessage = (b: StepBuilder): RunRecord | undefined => {
  const session = b.state.session;
  if (
    session === null ||
    !session.capabilities.steer ||
    b.state.closing !== null ||
    b.state.recovery
  )
    return;
  const first = activeRun(b.state);
  if (first?.state !== "admitted" || misfit(b.state, session, first) !== null) return;
  if (onAnothersLogin(session, first)) return;
  if (first.trigger.kind !== "person" || first.principal.kind !== "person") return;
  if (first.maintenance || first.interactionMode !== "default") return;
  // One that goes again may have reached the agent: only a send of its own says so to it.
  if (first.resentAfter !== undefined) return;
  if (first.taskId !== null && !isMateTaskConversation(b.state.conversationId)) return;
  return first.personBody?.delivery.state === "queued" ? first : undefined;
};

/**
 * The agent opened a turn of its own while a person's message waited: the message goes into that
 * turn as a steer, the agent reads it at its next step, and the turn is the message's run — the
 * agent answers it there. It carries what its own send would: the refusals, where it is, its task.
 * Not admitted yet, its words wait in the turn (`admittedInTurn`).
 */
export const joinOwnTurn = (
  b: StepBuilder,
  run: RunRecord,
  turn: TurnHandle,
  providerTurnId: string | null,
  wokenBy: ReadonlyArray<string> | undefined,
): void => {
  const ready = run.prepare === "done" && preparedForAgent(b, run);
  if (ready) steerOwnMessage(b, run);
  markStarted(
    b,
    b.run(run.id),
    providerTurnId,
    turn,
    ready ? "steered" : "in-turn",
    wokenBy?.length ? "from-work" : true,
  );
  takeResults(b, run.id);
  if (!ready && run.prepare !== "asked") askAdmission(b, b.run(run.id));
};

const preparedForAgent = (b: StepBuilder, run: RunRecord): boolean =>
  run.preparedFor === (b.state.agent?.instanceId ?? null);

/**
 * The admission of a message waiting in the agent's own turn settled: its words go into that turn,
 * or come back to their sender refused, and the turn runs on. One the session no longer takes waits
 * for the turn's end.
 */
export const admittedInTurn = (b: StepBuilder, run: RunRecord, refusal: string | null): void => {
  const { session } = b.state;
  // Its turn's end gives the words back (`endRun`).
  if (run.stopAsked !== null) return;
  if (preparedForAgent(b, run) && refusal !== null) {
    const goes = wordsGo(b.state, run, { kind: "failed", reason: refusal, next: null }, b.now);
    return updatePerson(b, run, "refused", refusal, goes);
  }
  if (session === null || session.id !== run.sessionId || b.state.closing !== null) return;
  if (misfit(b.state, session, run) !== null) return;
  if (!preparedForAgent(b, run)) return askAdmission(b, run);
  steerOwnMessage(b, run);
  updatePerson(b, run, "steered");
  wordsLeft(b, run);
};

const steerOwnMessage = (b: StepBuilder, run: RunRecord): void => {
  const session = b.state.session!;
  const item = (run.trigger as Extract<RunTrigger, { kind: "person" }>).itemId;
  const { text, files } = wordsOf(b.state, run);
  const refused = refusedWith(withLostWorkNote(b, run, text), {
    ...run,
    refused: refusalsFor(b.state, run),
  });
  b.effect("provider.steer", item, 1, run.id, {
    runId: run.id,
    sessionId: session.id,
    itemId: item,
    text: steeredWith(whereWith(refused, run, chapterTask(b.state, run))),
    ...(files.length === 0 ? {} : { attachments: [...files] }),
    // Admitted for the instance of the session the words go into.
    instanceId: session.instanceId ?? b.state.agent?.instanceId ?? null,
    principal: run.principal,
  });
};

export const selfStarted = (
  b: StepBuilder,
  turn: TurnHandle,
  providerTurnId: string | null,
  joined: { readonly joins: RunId | null; readonly principal: Principal; readonly latest: boolean },
  wokenBy: ReadonlyArray<string> | undefined,
  steered: RunId | undefined,
) => {
  const run = queueRun(b, {
    ...(joined.latest && joined.joins !== null ? { joinsLatest: true as const } : {}),
    trigger: () => ({
      kind: "wake",
      cause: "self",
      wakeId: null,
      ...(wokenBy === undefined ? {} : { wokenBy: [...wokenBy] }),
    }),
    ...(steered === undefined ? {} : { steered }),
    joins: joined.joins,
    principal: joined.principal,
    maintenance: false,
    text: "",
  });
  b.emit({ _tag: "RunAdmitted", runId: run });
  // A steer's own turn carries the steered words, never a finished result.
  markStarted(b, b.run(run), providerTurnId, turn, "delivered", steered === undefined);
  if (steered === undefined) takeResults(b, run, wokenBy === undefined);
  if (
    joined.joins !== null &&
    b.run(run).taskId !== null &&
    taskActedFor(b.state, b.run(joined.joins)) === null
  ) {
    stop(b, run);
  }
};
