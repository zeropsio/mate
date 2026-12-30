/**
 * A session's life in the step: its idle wake, the agent's due turn, its close and what a close loses.
 *
 * @module engine/domain/decide.sessions
 */
import {
  isCardAsk,
  wakeId as deriveWakeId,
  type Principal,
  type SessionCloseReason,
  type SessionId,
  SessionSubject,
  WORK_ENDED,
  workEndAtClose,
  zeropsUserIdOf,
} from "@t3tools/contracts";
import { changedOptionIds } from "@t3tools/shared/modelOptions";

import {
  activeRun,
  type ConversationState,
  crewCarriesOn,
  modeFor,
  type RunRecord,
  type SessionRecord,
} from "./state.ts";
import { ENGINE, type StepBuilder } from "./decide.step.ts";
import { askLeaseRelease } from "./decide.lease.ts";
import { closeHelperCalls, LOST_HOW, noteLostWork, workLives } from "./decide.lostWork.ts";
import { settleLateSteers } from "./decide.queue.ts";

/** How long an open session sits with nothing to do before the engine closes it. */
export const SESSION_IDLE_MS = 30 * 60_000;

/**
 * How long a session opened while the person writes waits for their message: an agent's process
 * holds memory, so one opened for a message never sent closes soon. Writing on asks again.
 */
export const PREPARED_IDLE_MS = 5 * 60_000;

export const idleWakeId = (b: StepBuilder, session: SessionId) =>
  deriveWakeId(b.state.conversationId, "session-idle", session);

export const armIdle = (b: StepBuilder, idleMs = SESSION_IDLE_MS): void => {
  const session = b.state.session;
  if (session === null || b.state.closing !== null || b.state.queue.length > 0) return;
  if (b.state.wakes[idleWakeId(b, session.id)] !== undefined) return;
  waitIdle(b, session.id, idleMs);
};

/** The least a session is kept on from the writer's last ask, so asks seconds apart write nothing. */
const WRITING_HELD_MS = PREPARED_IDLE_MS - 60_000;

/** The person writes: a session about to close as idle waits for their message. */
export const holdForWriting = (b: StepBuilder, session: SessionId): void => {
  const idle = b.state.wakes[idleWakeId(b, session)];
  if (idle === undefined || idle.dueAt >= b.now + WRITING_HELD_MS) return;
  waitIdle(b, session, PREPARED_IDLE_MS);
};

const waitIdle = (b: StepBuilder, session: SessionId, idleMs: number): void => {
  b.emit({
    _tag: "WakeArmed",
    wakeId: idleWakeId(b, session),
    kind: "session-idle",
    dueAt: b.now + idleMs,
    cron: null,
    principal: ENGINE,
    joins: null,
    text: null,
  });
};

/**
 * How long the engine expects the agent's own turn on what it finished, once no run is on: Claude
 * opens it within seconds (Milo's stress run 4: 1.6–3.3 s). One that never comes, or one turn that
 * took several results, holds nothing longer. The update's drain waits for it too.
 */
export const AGENT_TURN_DUE_MS = 30_000;

export const turnDueWakeId = (b: Pick<StepBuilder, "state">) =>
  deriveWakeId(b.state.conversationId, "agent-turn-due", "next");

/**
 * The Mate's finished work waits for the turn its agent opens to take the result
 * (`reportsDue`): with no run on, the conversation goes on until that turn opens, within
 * `AGENT_TURN_DUE_MS` of now. A run on, or one waiting to go, is the conversation going on.
 */
export const expectAgentTurn = (b: StepBuilder): void => {
  if (b.state.reportsDue.length === 0) return;
  if (b.state.session === null || b.state.closing !== null) return;
  if (b.state.activeRunId !== null || b.state.queue.length > 0) return;
  b.emit({
    _tag: "WakeArmed",
    wakeId: turnDueWakeId(b),
    kind: "agent-turn-due",
    dueAt: b.now + AGENT_TURN_DUE_MS,
    cron: null,
    principal: ENGINE,
    joins: b.state.latestRunId,
    text: null,
  });
};

/** A run started: the agent's own turn, if one was due, is no longer waited for. */
export const endTurnDue = (b: StepBuilder): void => {
  if (b.state.wakes[turnDueWakeId(b)] === undefined) return;
  b.emit({ _tag: "WakeCancelled", wakeId: turnDueWakeId(b), reason: "a run started" });
};

export const cancelIdle = (b: StepBuilder): void => {
  for (const wake of Object.values(b.state.wakes)) {
    if (wake.kind === "session-idle") {
      b.emit({ _tag: "WakeCancelled", wakeId: wake.id, reason: "a run was admitted" });
    }
  }
};

export const mayKeepBusySession = (reason: SessionCloseReason): boolean =>
  reason === "idle" || reason === "tools";

export const STOP_GRACE_MS = 45_000;
export const STOP_LIMIT_MS = 60_000;

export const stopWakeId = (b: StepBuilder, run: RunRecord) =>
  deriveWakeId(b.state.conversationId, "stop-deadline", `${run.id}/${run.sessionId}`);

export const armStop = (b: StepBuilder, run: RunRecord, closing = false): void => {
  if (run.stopAsked === null) return;
  b.emit({
    _tag: "WakeArmed",
    wakeId: stopWakeId(b, run),
    kind: "stop-deadline",
    dueAt: run.stopAsked.at + (closing ? STOP_LIMIT_MS : STOP_GRACE_MS),
    cron: null,
    principal: ENGINE,
    joins: run.id,
    text: null,
  });
};

/** Asks the session to close; nothing goes into it until it has. */
export const closeSession = (b: StepBuilder, reason: SessionCloseReason): void => {
  const { session, closing } = b.state;
  if (session === null) return;
  if (closing !== null && !(reason === "signed-out" && mayKeepBusySession(closing.reason))) return;
  const run = activeRun(b.state);
  const stopping = run?.sessionId === session.id && run.stopAsked !== null ? run : undefined;
  if (stopping !== undefined) armStop(b, stopping, true);
  const effect = b.effect("session.close", session.id, session.closeAttempts + 1, null, {
    sessionId: session.id,
    ...(stopping?.stopAsked
      ? {
          until: stopping.stopAsked.at + STOP_LIMIT_MS,
          generation: session.generation ?? b.state.threadGeneration,
        }
      : {}),
    reason,
  });
  b.emit({ _tag: "SessionClosing", sessionId: session.id, reason, effectId: effect });
};

/**
 * The agent's tools were replaced under its session (a zcp commit, design section 6 step 5): the CLI
 * and its `zcp serve` keep the old ones for their life, so the session is marked and closed once at
 * rest; the next run resumes it on a new one with the new tools.
 */
export const replaceTools = (b: StepBuilder): void => {
  const session = b.state.session;
  if (session === null || b.state.closing !== null) return;
  if (session.toolsStale !== true) b.emit({ _tag: "SessionToolsReplaced", sessionId: session.id });
  endStaleTools(b);
};

/**
 * A session whose tools were replaced closes when it is at rest: no run on or waiting, no question
 * open but a card's, no background work of the agent's that a close would end. Called on the
 * replacement and whenever the conversation comes to rest; never under a running turn.
 */
export const endStaleTools = (b: StepBuilder): void => {
  const session = b.state.session;
  if (session?.toolsStale !== true || b.state.closing !== null) return;
  if (b.state.queue.length > 0 || b.state.activeRunId !== null) return;
  if (!Object.values(b.state.requests).every((request) => isCardAsk(request.kind))) return;
  if (agentOwes(b.state)) return;
  closeSession(b, "tools");
};

/**
 * Whether a close would cut the agent off from work it still owes: background work alive
 * (`workLives`; a resting helper owes nothing), or finished results its agent has not yet taken up in a turn of its own (`reportsDue`, which a close
 * clears). The update's drain holds for the same two: live work (`SessionHost.updateBlockers`)
 * and results it waits a turn for (`engineStateBlockers`).
 */
export const agentOwes = (state: ConversationState): boolean =>
  workLives(state) || state.reportsDue.length > 0;

/**
 * What a live session lacks to run the conversation's next run, or null when it fits — the one
 * place a session is closed to be opened again. A rotation asked since it opened replaces it. It fits by
 * what the engine asked for when it opened it — the model, the instance and the driver, never the
 * driver's own spelling of the model — and by the conversation's settings: its runtime mode, and
 * every model option it does not take per turn (a session opened before the engine said fits any).
 * `run`: the run it would take, whose own mode counts (`modeFor`), and whose login: a run goes
 * only on the login it was admitted on, so a session started on another person's is replaced, with
 * the work living in it. The same person's new sign-in fits: the agent holds theirs either way.
 */
export const misfit = (
  state: ConversationState,
  session: SessionRecord,
  run?: RunRecord,
): "closed" | "model" | "settings" | "tools" | "login" | null => {
  // Read loosely: a record from before the rotation was kept carries none.
  if (state.rotation != null) return "closed";
  const agent = state.agent;
  if (session.requestedModel !== state.model) return "model";
  if (
    agent !== null &&
    session.instanceId !== null &&
    (session.instanceId !== agent.instanceId || session.driver !== agent.driver)
  ) {
    return "model";
  }
  if (session.login !== undefined && run?.login !== undefined && run.login !== session.login) {
    return "login";
  }
  const mode = modeFor(state, run);
  if (mode !== null && session.runtimeMode !== null && session.runtimeMode !== mode) {
    return "settings";
  }
  if (session.options !== null) {
    const changed = changedOptionIds(session.options, agent?.options);
    const inSession = session.capabilities.inSessionOptions ?? [];
    if (inSession !== "all" && !changed.every((id) => inSession.includes(id))) return "settings";
  }
  return session.toolsStale === true ? "tools" : null;
};

/** Whether a run whose admission has not answered yet is another person's than the session's login. */
export const onAnothersLogin = (session: SessionRecord, run: RunRecord): boolean =>
  run.prepare !== "done" && anotherSigner(session, run.principal);

export const anotherSigner = (session: SessionRecord, principal: Principal): boolean =>
  session.login !== undefined &&
  session.login !== "token" &&
  principal.kind === "person" &&
  zeropsUserIdOf(SessionSubject.make(principal.subject)) !== session.login;

/**
 * Whether replacing the session for what it lacks would end background work its person was not
 * asked about: the change is refused and a run already waiting is held. A crewmate's agent is its
 * crew's to choose, so another agent or model still replaces its session.
 */
export const endsLiveWork = (state: ConversationState, lacks: ReturnType<typeof misfit>): boolean =>
  workLives(state) && (lacks === "settings" || (lacks === "model" && !crewCarriesOn(state)));

/**
 * A session is gone, and with it the background work it ran: nothing can report that work's end
 * any more (a session's own close says so through the bridge, but a restart or a close recorded
 * first never hears it), so the work ends as lost and its card stops showing it running — and the
 * Mate, which may have promised to answer once it ended, is told (`noteLostWork`). Gone too are
 * the messages it held unread: they wait again as their sender's own (`settleLateSteers`).
 */
export const sessionClosed = (
  b: StepBuilder,
  sessionId: SessionId,
  reason: SessionCloseReason,
): void => {
  // If a helper's request outlives its run, only the session that opened it can take the answer.
  if (b.state.session?.id === sessionId) {
    for (const request of Object.values(b.state.requests)) {
      if (request.byHelper !== true) continue;
      b.emit({
        _tag: "RequestClosed",
        runId: request.runId,
        requestId: request.id,
        state: "expired",
      });
    }
  }
  const untaken = b.state.session?.id === sessionId ? b.state.reportsDue[0] : undefined;
  if (reason === "login" && untaken !== undefined) {
    b.lost.push({
      title: null,
      runId: untaken,
      how: LOST_HOW[reason],
      finishedRuns: b.state.reportsDue,
    });
  }
  b.emit({ _tag: "SessionClosed", sessionId, reason });
  settleLateSteers(b, { sessionId, reason });
  // Its agent is gone: the turn it would have opened on its finished work never comes.
  if (b.state.wakes[turnDueWakeId(b)] !== undefined) {
    b.emit({ _tag: "WakeCancelled", wakeId: turnDueWakeId(b), reason: "its session closed" });
  }
  closeHelperCalls(b, reason === "stop" ? "stopped" : "unreturned");
  // Work still alive never reports and is told as lost; a resting helper reported, and ends
  // completed.
  for (const item of Object.values(b.state.items)) {
    if (item.body.kind !== "work" || WORK_ENDED.has(item.body.status)) continue;
    const status = workEndAtClose(item.body.status, reason === "stop");
    b.emit({
      _tag: "ItemClosed",
      runId: item.runId,
      itemId: item.id,
      body: { ...item.body, status, endedAt: item.body.endedAt ?? b.now },
    });
    if (status !== "completed") {
      b.lost.push({ title: item.body.title, runId: item.runId, how: LOST_HOW[reason] });
    }
  }
  noteLostWork(b);
  // zcp can count this session among those using a copy.
  for (const { lease } of b.state.leases) {
    const { kept } = lease;
    if (b.state.archived && kept !== undefined && kept.sessions > 0) askLeaseRelease(b, lease);
  }
};
