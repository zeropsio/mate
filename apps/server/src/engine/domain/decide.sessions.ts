/**
 * A session's life in the step: its idle wake, the agent's due turn, its close and what a close loses.
 *
 * @module engine/domain/decide.sessions
 */
import {
  isCardAsk,
  wakeId as deriveWakeId,
  type SessionCloseReason,
  type SessionId,
  WORK_ENDED,
  workEndAtClose,
} from "@t3tools/contracts";
import { changedOptionIds } from "@t3tools/shared/modelOptions";

import type { ConversationState, SessionRecord } from "./state.ts";
import { ENGINE, type StepBuilder } from "./decide.step.ts";
import { closeHelperCalls, LOST_HOW, noteLostWork, workLives } from "./decide.lostWork.ts";
import { queueUnheard, unheardAt } from "./decide.queue.ts";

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

export const turnDueWakeId = (b: StepBuilder) =>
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

/** Asks the session to close; nothing goes into it until it has. */
export const closeSession = (b: StepBuilder, reason: SessionCloseReason): void => {
  const session = b.state.session;
  if (session === null || b.state.closing !== null) return;
  const effect = b.effect("session.close", session.id, session.closeAttempts + 1, null, {
    sessionId: session.id,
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
 */
export const misfit = (
  state: ConversationState,
  session: SessionRecord,
): "closed" | "model" | "settings" | "tools" | null => {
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
  if (
    state.runtimeMode !== null &&
    session.runtimeMode !== null &&
    session.runtimeMode !== state.runtimeMode
  ) {
    return "settings";
  }
  if (session.options !== null) {
    const changed = changedOptionIds(session.options, agent?.options);
    const inSession = session.capabilities.inSessionOptions ?? [];
    if (inSession !== "all" && !changed.every((id) => inSession.includes(id))) return "settings";
  }
  return session.toolsStale === true ? "tools" : null;
};

/**
 * The messages steered into a turn that ended by itself before its agent said it took them: the
 * agent takes such a message into its next turn and says so then (`message-taken`), so each stays
 * open for that word and that turn (`closeTaken`) until the next run ends (`except`: that run's own)
 * or the session closes, and then closes as it is. So at most one ended run's messages wait for it.
 */
export const closeLateSteers = (b: StepBuilder, except?: string): void => {
  for (const item of Object.values(b.state.items)) {
    if (item.runId === null || item.runId === except || item.body.kind !== "person") continue;
    if (item.body.delivery.state !== "steered" || item.body.delivery.unread !== undefined) continue;
    if (b.state.runs[item.runId]?.state !== "ended") continue;
    b.emit({ _tag: "ItemClosed", runId: item.runId, itemId: item.id, body: item.body });
  }
};

/** The turn the agent opens on what it took as its last one ended begins: those messages are read. */
export const closeTaken = (b: StepBuilder): void => {
  for (const item of Object.values(b.state.items)) {
    if (item.runId === null || item.body.kind !== "person") continue;
    if (item.body.delivery.takenAt === undefined) continue;
    if (b.state.runs[item.runId]?.state !== "ended") continue;
    b.emit({ _tag: "ItemClosed", runId: item.runId, itemId: item.id, body: item.body });
  }
};

/**
 * A session is gone, and with it the background work it ran: nothing can report that work's end
 * any more (a session's own close says so through the bridge, but a restart or a close recorded
 * first never hears it), so the work ends as lost and its card stops showing it running — and the
 * Mate, which may have promised to answer once it ended, is told (`noteLostWork`). Gone too are
 * the messages it held unread: they wait again as their sender's own (`queueUnheard`).
 */
export const sessionClosed = (
  b: StepBuilder,
  sessionId: SessionId,
  reason: SessionCloseReason,
): void => {
  // An ask that outlives its run (a helper's, or one from a turn filed beside another run's)
  // lives as long as the session it asked in: nothing can take its answer after. A close the
  // bridge saw expired it already; a restart's, with no bridge left, expires it here.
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
  const unheard = b.state.session?.id === sessionId ? unheardAt(b.state, reason) : [];
  b.emit({ _tag: "SessionClosed", sessionId, reason });
  queueUnheard(b, unheard, reason);
  closeLateSteers(b);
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
};
