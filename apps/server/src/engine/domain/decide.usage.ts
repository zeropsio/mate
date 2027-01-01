/**
 * A usage limit: the pause, the probe wakes, and trying past it.
 *
 * @module engine/domain/decide.usage
 */
import { wakeId as deriveWakeId } from "@t3tools/contracts";

import type { ProviderUsageReport } from "./command.ts";
import { isUsageWake } from "./evolve.ts";
import { activeRun, type ConversationState, type RunRecord } from "./state.ts";
import { paused, type StepBuilder } from "./decide.step.ts";
import { CONTINUE_TEXT, admitNext, sendAgain } from "./decide.runs.ts";
import { closeSession } from "./decide.sessions.ts";
import { wakeFired } from "./decide.wakes.ts";

/** The first probe of a usage limit whose reset is unknown, and the longest a probe waits. */
const USAGE_PROBE_FIRST_MS = 15 * 60_000;
export const USAGE_PROBE_MAX_MS = 60 * 60_000;

export const resetTime = (resetsAt: string): number | null => {
  if (resetsAt === "unknown") return null;
  const at = Date.parse(resetsAt);
  return Number.isNaN(at) ? null : at;
};

/**
 * A usage limit met in a turn filed beside a run's own (the agent's, opened as a message was on
 * its way) is not that message's: it never ran. A turn the driver parks on it (Claude) holds its
 * session until the reset, with the message queued behind it in a CLI that only a close frees,
 * and the close would lose it: the message goes back to the head of the queue and is sent on a
 * new session with its own words, where its own turn meets the limit and pauses the conversation.
 * One that parks nothing ends with the message's landing, which then runs as it was sent.
 */
export const limitBeside = (b: StepBuilder, parks: boolean): void => {
  const sending = activeRun(b.state);
  if (!parks || sending?.state !== "sending") return;
  const reason =
    "the agent met its usage limit in a turn of its own before this message reached it";
  const send = Object.values(b.state.effects).find(
    (effect) => effect.kind === "provider.send" && effect.runId === sending.id,
  );
  // Its result says nothing of the message now: the message goes again.
  if (send !== undefined) {
    b.emit({
      _tag: "EffectOutcomeRecorded",
      effectId: send.id,
      kind: send.kind,
      outcome: { kind: "cut", reason },
    });
  }
  sendAgain(b, sending, { reason, resentAfter: "a usage limit closed the session" });
  closeSession(b, "usage-limit");
  admitNext(b);
};

/**
 * A usage limit ended `run` and holds the queue. A known reset arms a resume that joins it at the
 * provider's reported reset; an
 * unknown one arms a probe that tries to resume it, waiting 15 minutes, then twice as long after
 * each probe the limit refuses, up to an hour. Only the probe's outcome ends anything; the
 * person can write sooner.
 */
export const limited = (b: StepBuilder, run: RunRecord, resetsAt: number | null): void => {
  // One limit at a time: the newest says when the queue may go on.
  cancelUsageWakes(b, "a newer usage limit");
  if (resetsAt === null) {
    const last = b.state.usageProbeMs;
    const delay = last === null ? USAGE_PROBE_FIRST_MS : Math.min(2 * last, USAGE_PROBE_MAX_MS);
    b.emit({
      _tag: "WakeArmed",
      wakeId: deriveWakeId(b.state.conversationId, "usage-probe", run.id),
      kind: "usage-probe",
      dueAt: b.now + delay,
      cron: null,
      principal: run.principal,
      joins: run.id,
      text: CONTINUE_TEXT,
    });
    return;
  }
  b.emit({
    _tag: "WakeArmed",
    wakeId: deriveWakeId(b.state.conversationId, "usage-resume", run.id),
    kind: "usage-resume",
    dueAt: resetsAt,
    cron: null,
    principal: run.principal,
    joins: run.id,
    text: CONTINUE_TEXT,
  });
};

/**
 * Whether the provider's report shows the limit that pauses the conversation is gone: read after
 * the limit, under another credential than the one that hit it. A limit whose credential nobody
 * read lifts on the first report that names one: refused again, it carries the name and holds for
 * it, so that is tried once. Windows with room do not say so:
 * a source can show room on a limit the provider still refuses on (a spend cap, a model's own
 * limit), and every refused attempt ends a run that reads the sources again, so trusting them
 * re-ran the refused run every few seconds. The pause waits for its resume or probe, or the person.
 */
export const limitGone = (state: ConversationState, usage: ProviderUsageReport): boolean => {
  const limit = state.usageLimit;
  if (!paused(state) || limit === null || usage.checkedAt <= limit.at) return false;
  return (
    usage.credentialFingerprint !== null &&
    limit.credentialFingerprint !== usage.credentialFingerprint
  );
};

/**
 * The pause a usage limit holds lifts and the work tries the provider now: a message the limit left
 * unread first, then the held one, else the limited run's resume. A provider that still refuses ends that run as a usage limit
 * again, and the pause is back until the reset it names. Without a pause, only what is queued goes.
 */
export const tryPastLimit = (b: StepBuilder, reason: string): void => {
  if (!paused(b.state)) return admitNext(b);
  const wake = Object.values(b.state.wakes).find((candidate) => isUsageWake(candidate.kind));
  b.emit({ _tag: "UsagePauseLifted", reason });
  if (wake === undefined) return admitNext(b);
  wakeFired(b, wake.id, undefined);
};

/**
 * The agent instance whose usage limit holds the queue: the one its limited run was admitted for.
 * A turn the agent started itself is admitted for none and runs on the session of the run it joins.
 */
export const agentAtLimit = (state: ConversationState): string | null => {
  const wake = Object.values(state.wakes).find((candidate) => isUsageWake(candidate.kind));
  let run = wake?.joins == null ? undefined : state.runs[wake.joins];
  while (run?.preparedFor === null && run.joins !== null) run = state.runs[run.joins];
  return run?.preparedFor ?? null;
};

export const cancelUsageWakes = (b: StepBuilder, reason: string): void => {
  for (const wake of Object.values(b.state.wakes)) {
    if (isUsageWake(wake.kind)) b.emit({ _tag: "WakeCancelled", wakeId: wake.id, reason });
  }
};
