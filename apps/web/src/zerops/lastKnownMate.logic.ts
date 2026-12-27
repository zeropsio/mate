import type { TimestampFormat } from "@t3tools/contracts/settings";
import { messagePreviewText } from "@t3tools/shared/messagePreview";
import { formatDayAwareTimestamp } from "../timestampFormat";
import type { ZeropsAgentActivity } from "@t3tools/client-runtime/data";
import { usageLimitHistoryWords } from "./noticeWords";

/** The kinds a run is under way in: its activity's time is that run's start. */
const UNDER_WAY: ReadonlySet<string> = new Set(["working", "connecting", "monitoring"]);

/**
 * When the state was last known: its own time, except work, which is dated by its start and was seen
 * going on until HQ lost the Mate (`awaySince`, HQ's presence).
 */
function lastKnownAt(held: { kind: string; at: string }, awaySince: string | undefined): string {
  return UNDER_WAY.has(held.kind) &&
    awaySince !== undefined &&
    Date.parse(awaySince) > Date.parse(held.at)
    ? awaySince
    : held.at;
}

/** Source state is always qualified by its own time, never a reconnect or browser clock. */
export function lastKnownMateWords(
  activity: ZeropsAgentActivity | undefined,
  name: string,
  awaySince?: string | undefined,
  timestampFormat: TimestampFormat = "locale",
): string | undefined {
  const held = activity?.lastKnown;
  if (activity === undefined || held === undefined) return undefined;
  const words =
    activity.limitHistory !== undefined || held.usageLimited || held.pausedUntil !== undefined
      ? usageLimitHistoryWords(
          activity.limitHistory?.provider ?? held.limitProvider ?? "coding agent",
          null,
          activity.limitHistory?.resetsAt ?? held.pausedUntil ?? null,
          name,
          timestampFormat,
        )
      : held.kind === "failed"
        ? `${name} failed.`
        : held.kind === "approval"
          ? `${name} was waiting for approval.`
          : held.kind === "input"
            ? activity.question === undefined
              ? `${name} was waiting for an answer.`
              : `${name} was waiting for an answer: ${activity.question}`
            : held.kind === "planReady"
              ? `${name} had a plan ready for review.`
              : held.waitsOnHelpers === true
                ? `${name} was waiting for its subagents.`
                : UNDER_WAY.has(held.kind)
                  ? // What it was on, as its row said it: the row's one line is this line now.
                    activity.task === undefined
                    ? `${name} was working.`
                    : `${name} was working on: ${activity.task}`
                  : held.kind === "done"
                    ? `${name} had finished the work.`
                    : `${name} had no active work.`;
  const preview =
    activity.limitHistory !== undefined ||
    held.usageLimited ||
    held.pausedUntil !== undefined ||
    held.kind === "failed" ||
    held.kind === "input"
      ? undefined
      : // Plain words on one line, cut with an ellipsis: a row quotes the agent's markdown raw.
        activity.snippet === undefined
        ? undefined
        : (messagePreviewText(activity.snippet) ?? undefined);
  return `Last known ${formatDayAwareTimestamp(lastKnownAt(held, awaySince), timestampFormat, Date.now(), "within")}: ${words}${preview === undefined ? "" : ` ${preview}`}`;
}

/** Only a current offline presence establishes when the Mate stopped answering. */
export function mateUnreachableWords(
  name: string,
  since: string | undefined,
  timestampFormat: TimestampFormat = "locale",
  reconnecting = false,
): string {
  return `${name} ${reconnecting ? "is reconnecting" : "isn't answering"}${since === undefined ? "" : ` since ${formatDayAwareTimestamp(since, timestampFormat, Date.now(), "within")}`}.`;
}

/** A silence that leaves the person's access unchecked: whose, and since when ("14:05"). */
export function accessUncheckedWords(
  by: "zerops" | "hq",
  sinceMs: number,
  nowMs: number,
  timestampFormat: TimestampFormat = "locale",
): string {
  const since = formatDayAwareTimestamp(
    new Date(sinceMs).toISOString(),
    timestampFormat,
    nowMs,
    "within",
  ).replaceAll(" ", "\u00a0");
  // The settings call HQ "Mate's servers"; no sentence a person reads names HQ.
  return `${by === "zerops" ? "Zerops hasn't" : "Mate's servers haven't"} answered since ${since}, so your access can't be checked.`;
}

/**
 * How long a Mate may be away before its row says it isn't answering: an update's restart is back
 * within it (run 2 measured 23 s).
 */
export const MATE_AWAY_GRACE_MS = 30_000;

/** Whether a Mate away since `offlineSince` is still within its grace at `nowMs`. */
export function mateAwaySettling(offlineSince: string, nowMs: number | undefined): boolean {
  const since = Date.parse(offlineSince);
  return nowMs !== undefined && Number.isFinite(since) && nowMs - since < MATE_AWAY_GRACE_MS;
}
