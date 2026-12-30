/**
 * Wakes: armed, fired, the agent's own schedule, the watchdog.
 *
 * @module engine/domain/decide.wakes
 */
import * as Cron from "effect/Cron";
import * as Result from "effect/Result";
import {
  wakeId as deriveWakeId,
  type Principal,
  type RunDraft,
  type RunId,
  isCardAsk,
} from "@t3tools/contracts";

import type { Command } from "./command.ts";
import {
  HELD_FOR_SEND,
  type ConversationState,
  type ArmedWake,
  type RunRecord,
  crewCarriesOn,
} from "./state.ts";
import { Rejected, type StepBuilder } from "./decide.step.ts";
import { isUsageWake } from "./evolve.ts";
import {
  CARD_UNDRAWN,
  stoppedWorkWakeId,
  MCP_READY,
  runPending,
  rearmLostWork,
} from "./decide.lostWork.ts";
import {
  idleWakeId,
  closeSession,
  sessionClosed,
  stopWakeId,
  STOP_LIMIT_MS,
} from "./decide.sessions.ts";
import {
  continuationOff,
  queueCutWork,
  queueRun,
  resumesUnarchived,
  resumesUnheard,
  usageWakeResumes,
} from "./decide.queue.ts";
import {
  WATCHDOG_SILENCE_MS,
  endRun,
  admitNext,
  armWatchdog,
  actsForSomeone,
} from "./decide.runs.ts";

const nextCronTime = (expression: string, now: number): number => {
  const parsed = Cron.parse(expression);
  if (Result.isFailure(parsed)) throw new Rejected("invalid-wake", `bad cron: ${expression}`);
  return Cron.next(parsed.success, now).getTime();
};

export const armWake = (b: StepBuilder, command: Extract<Command, { _tag: "ArmWake" }>): void => {
  actsForSomeone(b);
  const cron = command.cron ?? null;
  const cronNext = cron === null ? undefined : nextCronTime(cron, b.now);
  const dueAt = command.dueAt ?? cronNext;
  if (dueAt === undefined) throw new Rejected("invalid-wake", "a wake needs a due time or a cron");
  if (command.kind === "watchdog" || command.kind === "stop-deadline")
    throw new Rejected("invalid-wake", "Only the engine can arm this wake.");
  const id = deriveWakeId(b.state.conversationId, command.kind, command.key);
  if (command.rearm === true && b.state.wakes[id] === undefined)
    throw new Rejected("wake-not-armed", "it fired or was cancelled since");
  b.emit({
    _tag: "WakeArmed",
    wakeId: id,
    kind: command.kind,
    dueAt,
    cron,
    principal: b.envelope.principal,
    joins: command.joins ?? null,
    text: command.text ?? null,
    ...(command.about === undefined ? {} : { about: command.about }),
  });
  b.result = { ...b.result, wakeId: id };
};

export const wakeFired = (
  b: StepBuilder,
  id: Extract<Command, { _tag: "WakeFired" }>["wakeId"],
  armedSeq: number | undefined,
) => {
  const wake = b.state.wakes[id];
  if (wake === undefined) throw new Rejected("wake-not-armed");
  if ((armedSeq !== undefined || wake.kind === "stop-deadline") && armedSeq !== wake.armedSeq) {
    throw new Rejected("wake-not-armed", "armed again since");
  }
  b.emit({ _tag: "WakeFired", wakeId: id, dueAt: wake.dueAt });
  b.result = { ...b.result, wakeId: id };
  if (wake.cron !== null) {
    b.emit({
      _tag: "WakeArmed",
      wakeId: id,
      kind: wake.kind,
      dueAt: nextCronTime(wake.cron, Math.max(b.now, wake.dueAt)),
      cron: wake.cron,
      principal: wake.principal,
      joins: wake.joins,
      text: wake.text,
      ...(wake.about === undefined ? {} : { about: wake.about }),
    });
  }
  switch (wake.kind) {
    case "stop-deadline": {
      const run = wake.joins === null ? undefined : b.state.runs[wake.joins];
      if (
        !run?.stopAsked ||
        run.id !== b.state.activeRunId ||
        run.sessionId === null ||
        stopWakeId(b, run) !== id
      )
        return;
      if (b.state.session?.id === run.sessionId && b.state.closing === null) {
        closeSession(b, "stop");
        if (b.now < run.stopAsked.at + STOP_LIMIT_MS) return;
      }
      endRun(b, run, { kind: "stopped", by: run.stopAsked.by }, "inferred-from-close");
      if (b.state.session?.id === run.sessionId) sessionClosed(b, run.sessionId, "stop");
      return admitNext(b);
    }
    case "watchdog":
      return watchdogFired(b, wake);
    // The agent's own turn never came: the conversation is at rest.
    case "agent-turn-due":
      return;
    case "session-idle": {
      // Closes the session only if it is still the one that sat idle and nothing needs it.
      const session = b.state.session;
      const idle =
        session !== null &&
        id === idleWakeId(b, session.id) &&
        b.state.activeRunId === null &&
        Object.values(b.state.requests).every((request) => isCardAsk(request.kind));
      if (idle) closeSession(b, "idle");
      return;
    }
    case "restart-continuation": {
      const joined = wake.joins;
      const refusal = continuationOff(b.state, wake);
      if (refusal !== null) {
        if (joined !== null) b.emit({ _tag: "RunNotContinued", runId: joined, reason: refusal });
        admitNext(b);
        return;
      }
      startFromWake(b, wake.kind, id, wake, "before-new-work");
      return;
    }
    case "agent-schedule":
      return agentScheduleFired(b, id, wake);
    case "lost-work":
    case MCP_READY:
    case CARD_UNDRAWN:
      if (crewCarriesOn(b.state) || id === stoppedWorkWakeId(b)) return;
      if (b.state.archived) return rearmLostWork(b, wake, HELD_FOR_SEND);
      if (runPending(b.state) || (wake.kind !== "lost-work" && b.state.activeRunId !== null)) {
        return rearmLostWork(b, wake, HELD_FOR_SEND);
      }
      startFromWake(b, wake.kind, id, wake);
      return;
    case "usage-resume":
    case "usage-probe":
      // A crewmate's limit only held the queue: its crew decides how it goes on.
      if (usageWakeResumes(b.state, wake)) {
        const place = resumesUnheard(b.state, wake) ? "first" : "before-new-work";
        startFromWake(b, wake.kind, id, wake, place);
      } else if (b.state.archived && resumesUnarchived(b.state, wake)) {
        // Kept until the archive is lifted. A probe pauses nothing by itself.
        rearmLostWork(b, { ...wake, kind: "usage-probe" }, HELD_FOR_SEND);
      }
      admitNext(b);
      return;
    default:
      if (!b.state.archived) startFromWake(b, wake.kind, id, wake);
      return;
  }
};

/**
 * The archive is lifted: the messages it held go on, and before them the work a usage limit cut
 * whose reset passed meanwhile.
 */
export const unarchived = (b: StepBuilder): void => {
  const kept = Object.values(b.state.wakes).find(
    ({ kind, dueAt }) => isUsageWake(kind) && dueAt === HELD_FOR_SEND,
  );
  if (kept === undefined) return admitNext(b);
  wakeFired(b, kept.id, undefined);
};

/**
 * A prompt the agent scheduled for itself (Claude's CronCreate) lives in its CLI only, unless it
 * asked for it to persist: a Stop, a restart or a crash ends that CLI and the schedule with it
 * (Milo's recheck on 0.15.44: a wake set before a Stop never fired). The engine keeps a wake of its
 * own at the schedule's time, joined to the run that set it: while the session that run worked in
 * lives, the CLI fires the prompt itself and the engine's wake passes; once it is gone, the
 * engine's wake sends the agent its own prompt.
 */
const AGENT_SCHEDULE = "agent-schedule";

/** The CLI's words for a job it scheduled: "Scheduled one-shot task <id> (…)". */
const SCHEDULED_JOB = /Scheduled (?:one-shot task|recurring job) (\S+) \(/u;

const resultText = (result: unknown): string => {
  const content = (result as { readonly content?: unknown } | null)?.content;
  if (typeof content === "string") return content;
  if (!Array.isArray(content)) return "";
  return content
    .map((part) => ((part as { readonly text?: unknown })?.text as string | undefined) ?? "")
    .join("");
};

const scheduleWakeId = (b: StepBuilder, job: string) =>
  deriveWakeId(b.state.conversationId, AGENT_SCHEDULE, job);

export const agentSchedule = (b: StepBuilder, run: RunRecord, data: unknown): void => {
  const call = data as {
    readonly toolName?: unknown;
    readonly input?: Record<string, unknown> | null;
    readonly result?: unknown;
  } | null;
  if (call?.toolName === "CronDelete") {
    const job = call.input?.id;
    const wakeId = typeof job === "string" ? scheduleWakeId(b, job) : undefined;
    if (wakeId !== undefined && b.state.wakes[wakeId] !== undefined)
      b.emit({ _tag: "WakeCancelled", wakeId, reason: "the agent cancelled it" });
    return;
  }
  if (call?.toolName !== "CronCreate") return;
  const { cron, prompt, recurring, durable } = call.input ?? {};
  // One it asked to persist the CLI keeps across sessions itself.
  if (typeof cron !== "string" || typeof prompt !== "string" || durable === true) return;
  const job = SCHEDULED_JOB.exec(resultText(call.result))?.[1];
  if (job === undefined) return;
  const parsed = Cron.parse(cron);
  if (Result.isFailure(parsed)) return;
  b.emit({
    _tag: "WakeArmed",
    wakeId: scheduleWakeId(b, job),
    kind: AGENT_SCHEDULE,
    dueAt: Cron.next(parsed.success, b.now).getTime(),
    // Recurring unless the agent said otherwise, as the CLI reads it.
    cron: recurring === false ? null : cron,
    principal: run.principal,
    joins: run.id,
    text: prompt,
  });
};

/** What the agent is told with a recurring prompt of its own that ended with its session. */
const scheduleEndedText = (prompt: string, cron: string): string =>
  `${prompt}\n\n(This was your recurring schedule "${cron}". It ended with its session: this is its last run. Schedule it again if it should go on.)`;

const agentScheduleFired = (
  b: StepBuilder,
  id: Extract<Command, { _tag: "WakeFired" }>["wakeId"],
  wake: ArmedWake,
): void => {
  const scheduledIn = wake.joins === null ? undefined : b.state.runs[wake.joins]?.sessionId;
  // Its CLI still runs: it fires the prompt itself.
  if (scheduledIn != null && b.state.session?.id === scheduledIn) return;
  if (wake.cron !== null)
    b.emit({ _tag: "WakeCancelled", wakeId: id, reason: "its session ended" });
  if (b.state.archived) return;
  // Its own prompt at the conversation's end: never under the run that set it.
  startFromWake(b, AGENT_SCHEDULE, id, {
    joins: null,
    principal: wake.principal,
    text: wake.cron === null ? (wake.text ?? "") : scheduleEndedText(wake.text ?? "", wake.cron),
  });
};

const startFromWake = (
  b: StepBuilder,
  cause: string,
  id: Extract<Command, { _tag: "WakeFired" }>["wakeId"],
  wake: {
    readonly lostRuns?: ArmedWake["lostRuns"];
    readonly joins: RunId | null;
    readonly principal: Principal;
    readonly text: string | null;
    readonly about?: RunDraft;
  },
  /** Where cut work's run goes among those waiting; without one, after them. */
  place?: "first" | "before-new-work",
): void => {
  // A run that continues another (a restart's continuation, a usage resume) works as it did.
  const joined = wake.joins === null ? undefined : b.state.runs[wake.joins];
  const run = queueRun(b, {
    trigger: () => ({ kind: "wake", cause, wakeId: id }),
    ...(wake.lostRuns === undefined ? {} : { lostRuns: wake.lostRuns }),
    joins: wake.joins,
    principal: wake.principal,
    maintenance: false,
    text: wake.text ?? "",
    ...(joined === undefined ? {} : { interactionMode: joined.interactionMode }),
    ...(wake.about === undefined ? {} : { about: wake.about }),
  });
  if (place !== undefined) queueCutWork(b, run, place === "first");
  admitNext(b);
};

/**
 * Whether the agent waits on the person for `run`'s message: an ask stands in its session from a
 * turn parked on it that the message runs in, or that the message, still on its way, waits behind
 * (the agent's own turn, asking as the message reached the driver).
 */
const waitsOnPerson = (state: ConversationState, run: RunRecord): boolean =>
  Object.values(state.requests).some(
    (request) =>
      request.answerable &&
      request.parks !== undefined &&
      state.runs[request.runId]?.sessionId === run.sessionId &&
      (request.parks === run.turn || run.state === "sending"),
  );

const watchdogFired = (b: StepBuilder, wake: ArmedWake): void => {
  const run = wake.joins === null ? undefined : b.state.runs[wake.joins];
  // A running run is watched, and one whose message is on its way (its turn may never come); one
  // waiting on a person is not silent, it is waiting.
  if (run === undefined || (run.state !== "running" && run.state !== "sending")) return;
  if (run.unresponsiveSince !== null) return;
  // Its turn waits on the person's answer: watched again after it.
  if (waitsOnPerson(b.state, run)) return armWatchdog(b, run, b.now);
  // Silent since the last word the watchdog saw: the send, its turn's start, or what it said.
  const lastActivity = Math.max(
    run.lastActivityAt ?? 0,
    run.startedAt ?? 0,
    wake.dueAt - WATCHDOG_SILENCE_MS,
  );
  if (b.now - lastActivity >= WATCHDOG_SILENCE_MS) {
    b.emit({ _tag: "RunUnresponsive", runId: run.id, silentSince: lastActivity });
    return;
  }
  armWatchdog(b, run, lastActivity);
};
