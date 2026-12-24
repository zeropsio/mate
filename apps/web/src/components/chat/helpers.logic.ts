/**
 * A helper's own work, read off the thread: its steps — the calls the server
 * forwards tagged with it (`agentId`: its task, or its launch before its task
 * is known) — as a run of its own, the record the Mate's run card draws; what it
 * does now, in the same words a step of the Mate's says.
 *
 * A driver that forwards no helper's calls (OpenCode, Antigravity, Grok,
 * Cursor; Claude and Codex before the server forwarded them) leaves a helper
 * with no steps: its card is its task, its progress and its report.
 */
import type { OrchestrationThreadActivity, TurnId } from "@t3tools/contracts";
import {
  isActiveSubagentStatus,
  type RuntimeSubagent,
} from "@t3tools/client-runtime/state/subagentRuntime";

import { firstLineWords, pathNames } from "@t3tools/shared/messagePreview";

import { deriveTimelineEntries, deriveWorkLogEntries } from "../../session-logic";
import { deriveMessagesTimelineRows } from "./MessagesTimeline.logic";
import type { MessagesTimelineRow } from "./timelineRows/row";
import { phraseWords, stepOf } from "~/zerops/runSteps/steps";

type HelperRecord = Extract<MessagesTimelineRow, { kind: "record" }>;

const STEP_KINDS: ReadonlySet<string> = new Set(["tool.started", "tool.updated", "tool.completed"]);

function payloadOf(activity: OrchestrationThreadActivity): Record<string, unknown> | null {
  return typeof activity.payload === "object" && activity.payload !== null
    ? (activity.payload as Record<string, unknown>)
    : null;
}

/** The turn a helper's own run is drawn as: its own, never one of the Mate's. */
function helperTurnId(helper: Pick<RuntimeSubagent, "id">): TurnId {
  return `helper:${helper.id}` as TurnId;
}

/**
 * Its calls' rows, as rows of a run of its own: untagged, so the quiet
 * timeline keeps them, and in its own turn. A helper's call starts with all
 * of its input (the server reads it whole off the helper's snapshot), so its
 * start draws the step at once — a Mate's start draws nothing until its
 * input has streamed in.
 */
function helperStepActivities(
  activities: ReadonlyArray<OrchestrationThreadActivity>,
  helper: Pick<RuntimeSubagent, "id" | "toolUseId">,
): OrchestrationThreadActivity[] {
  const turnId = helperTurnId(helper);
  return activities.flatMap((activity) => {
    if (!STEP_KINDS.has(activity.kind)) return [];
    const payload = payloadOf(activity);
    if (payload === null) return [];
    // Tagged with it: by its task, or by its launch while the server did not
    // know its task yet. An untagged row is the Mate's, drawn there.
    const owner = payload.agentId;
    const mine = owner !== undefined && (owner === helper.id || owner === helper.toolUseId);
    if (!mine) return [];
    const { agentId: _agentId, parentToolUseId: _parent, ...own } = payload;
    return [
      {
        ...activity,
        kind: activity.kind === "tool.started" ? "tool.updated" : activity.kind,
        turnId,
        payload: own,
      } as OrchestrationThreadActivity,
    ];
  });
}

/**
 * Its run as the Mate's run card draws one: each call a step, the one in
 * flight on its now line, its clock from its start to its end. Null while it
 * has no steps — a driver that forwards none, or none yet.
 */
export function helperRecord(input: {
  readonly helper: RuntimeSubagent;
  readonly activities: ReadonlyArray<OrchestrationThreadActivity>;
  /** The clock its last words wait against (`LAST_WORDS_GRACE_MS`). */
  readonly nowMs?: number;
}): HelperRecord | null {
  const { helper } = input;
  const steps = helperStepActivities(input.activities, helper);
  if (steps.length === 0) return null;
  const live = isActiveSubagentStatus(helper.status);
  const turnId = helperTurnId(helper);
  const startedAt = helper.startedAt ?? helper.firstSeenAt;
  // Its report is its last word, as the Mate's answer is its run's: it wrote. Cancelled, it
  // stopped mid-work. A helper has no engine run to say either, so its own status does.
  const report = live ? null : (helper.result ?? helper.error);
  const stopped = helper.status === "interrupted" || helper.status === "cancelled";
  const rows = deriveMessagesTimelineRows({
    timelineEntries: deriveTimelineEntries([], [], deriveWorkLogEntries(steps)),
    latestTurn: {
      turnId,
      state: live
        ? "running"
        : helper.status === "failed"
          ? "error"
          : helper.status === "interrupted" || helper.status === "cancelled"
            ? "interrupted"
            : "completed",
      startedAt,
      completedAt: helper.completedAt,
    },
    runningTurnId: live ? turnId : null,
    isWorking: live,
    activeTurnStartedAt: live ? startedAt : null,
    // A helper has no engine card: its record is at work while the helper runs.
    runCards: {},
    ...(input.nowMs === undefined ? {} : { nowMs: input.nowMs }),
  });
  const record = rows.find((row): row is HelperRecord => row.kind === "record") ?? null;
  if (record === null || record.status === null) return record;
  // Its clock is its own: from when it started to when it ended.
  return {
    ...record,
    id: `helper-record:${helper.id}`,
    turnKey: `helper:${helper.id}`,
    status: {
      ...record.status,
      ...(live ? { atWork: true as const } : {}),
      ...(report === null ? {} : { wrote: true as const }),
      ...(stopped ? { face: "stopped" as const } : {}),
      startedAt,
      endedAt: live ? null : (helper.completedAt ?? record.status.endedAt),
    },
  };
}

/**
 * What it is doing this moment, as a step of the Mate's says it: its latest
 * call, else what its driver says it does, else the tool in its hands.
 * Null once it settled.
 */
export function helperNowWords(helper: RuntimeSubagent): string | null {
  if (!isActiveSubagentStatus(helper.status)) return null;
  if (helper.latestCall !== null) {
    const [entry] = deriveWorkLogEntries(helperStepActivities([helper.latestCall], helper));
    if (entry !== undefined) {
      const step = stepOf(entry);
      const words = step.words ?? (step.phrase === null ? null : phraseWords(step.phrase));
      if (words !== null && words.trim().length > 0) return words;
      if (step.code !== null) return step.code;
    }
  }
  return helper.progress ?? helper.lastToolName;
}

/** Its report's first line as plain words, a file by its name: for a row that has room for one. */
function helperReportLine(helper: RuntimeSubagent): string | null {
  const said = helper.status === "failed" ? (helper.error ?? helper.result) : helper.result;
  const words = said === null ? null : firstLineWords(said);
  return words === null ? null : pathNames(words);
}

/** Words as a title reads them: no "Helper N:" before them, no case, no closing stop. */
function asTitle(words: string): string {
  return words
    .trim()
    .replace(/^helper\s+\d+\s*:\s*/iu, "")
    .replace(/[\s.…]+$/u, "")
    .toLowerCase();
}

/** What a line says beyond the title it stands under; null when it says only the title. */
export function beyondTitle(title: string, line: string | null): string | null {
  if (line === null || line.trim().length === 0) return null;
  return asTitle(line) === asTitle(title) ? null : line;
}

/**
 * A helper row's second line: at work, what it does now; settled, its report or why it failed.
 * Never its title again: a helper with nothing more to say is one line.
 */
export function helperRowLine(helper: RuntimeSubagent): string | null {
  const line = isActiveSubagentStatus(helper.status)
    ? helperNowWords(helper)
    : helperReportLine(helper);
  return beyondTitle(helper.title, line);
}

/**
 * How many of its calls its record leaves out — a snapshot keeps a helper's
 * latest steps only — by its driver's own count; 0 where all are there, or
 * where it drew none (a driver that forwards none).
 */
export function helperCallsLeftOut(
  helper: RuntimeSubagent,
  activities: ReadonlyArray<OrchestrationThreadActivity>,
): number {
  const drawn = new Set(
    helperStepActivities(activities, helper).map((step) => payloadOf(step)?.toolCallId),
  ).size;
  const made = helper.usage?.toolUses ?? 0;
  return drawn === 0 ? 0 : Math.max(0, made - drawn);
}

/**
 * How long it has worked, by its driver's own count where it keeps one
 * (`usage.durationMs`): a row's start can be lost to the snapshot's window,
 * or stamped late, and its clock read seconds for an hour's work. Live, the
 * moment it started; settled, how long it ran.
 */
export function helperSpan(helper: RuntimeSubagent): {
  readonly since: string | null;
  readonly ranMs: number | null;
} {
  const counted = helper.usage?.durationMs;
  const startedAt = helper.startedAt ?? helper.firstSeenAt;
  if (isActiveSubagentStatus(helper.status)) {
    const byCount = counted === undefined ? null : Date.parse(helper.updatedAt) - counted;
    const byRow = Date.parse(startedAt);
    const since = byCount !== null && byCount < byRow ? byCount : byRow;
    return { since: Number.isFinite(since) ? new Date(since).toISOString() : null, ranMs: null };
  }
  const byRows =
    helper.completedAt === null ? null : Date.parse(helper.completedAt) - Date.parse(startedAt);
  const ranMs = Math.max(counted ?? 0, byRows ?? 0);
  return { since: null, ranMs: ranMs > 0 ? ranMs : null };
}

const EFFORT_WORDS: Readonly<Record<string, string>> = {
  minimal: "Minimal",
  low: "Low",
  medium: "Medium",
  high: "High",
  xhigh: "Extra high",
  max: "Max",
};

/**
 * What it ran on, as the composer names a model: "Opus 5.5 · Max", never the
 * slug ("claude-opus-5-5"). A name it does not know stays as the driver said.
 */
export function helperModelWords(model: string | null, effort: string | null): string | null {
  if (model === null) return null;
  const slug = model
    .trim()
    .replace(/\[[^\]]*\]$/u, "")
    .replace(/-\d{8}$/u, "")
    .replace(/-latest$/u, "");
  const claude = /^(?:claude-)?(opus|sonnet|haiku|fable)-(\d+)(?:-(\d+))?$/u.exec(slug);
  const gpt = /^gpt-(.+)$/u.exec(slug);
  const name =
    claude !== null
      ? `${claude[1]!.charAt(0).toUpperCase()}${claude[1]!.slice(1)} ${claude[2]}${claude[3] === undefined ? "" : `.${claude[3]}`}`
      : gpt !== null
        ? `GPT-${gpt[1]!.replace(/-codex$/u, " Codex")}`
        : model.trim();
  const level =
    effort === null ? null : (EFFORT_WORDS[effort.trim().toLowerCase()] ?? effort.trim());
  return level === null || level.length === 0 ? name : `${name} · ${level}`;
}
