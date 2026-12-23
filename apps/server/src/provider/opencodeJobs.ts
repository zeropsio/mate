/**
 * OpenCode 2's background work as Mate reads it. A job (a background shell, a subagent, an image,
 * a video, a code-mode run) outlives the turn that started it; once it finishes, OpenCode puts its
 * result in the session's inbox as a synthetic `<background-result>` item and runs the session by
 * itself to hand it to the model.
 *
 * @module opencodeJobs
 */
import type { JobInfo, SessionInboxItem } from "@opencode/client";
import {
  RuntimeTaskId,
  type TaskCompletedPayload,
  type TaskStartedPayload,
} from "@t3tools/contracts";

import { STOPPED_ALONE } from "./stoppedAlone.ts";

/** A job's lifecycle as Mate's task events: its start once, its end once. */
export type OpenCodeJobTask =
  | { readonly type: "task.started"; readonly payload: TaskStartedPayload }
  | { readonly type: "task.completed"; readonly payload: TaskCompletedPayload };

/** What the adapter knows of a job beside OpenCode's update of it. */
export interface OpenCodeJobSeen {
  /** Its start was told and its end was not. */
  readonly running: boolean;
  /** It runs in a subagent's session, not the thread's own. */
  readonly child: boolean;
  /** The tool call that started it. */
  readonly call?: string | undefined;
  /** What it returned, from its result in the inbox. */
  readonly result?: string | undefined;
}

const JOB_END = {
  completed: "completed",
  error: "failed",
  // A cancelled job sends no result: nothing waits for a turn to take it.
  cancelled: "stopped",
} as const;

const words = (text: string | undefined) => {
  const trimmed = text?.trim();
  return trimmed ? trimmed : undefined;
};

/**
 * The task event an update of a job tells, or nothing when it changes nothing Mate shows. A
 * subagent is a helper, any other job background work; a subagent's own job is that subagent's,
 * whose job id is its session's.
 */
export function openCodeJobTask(job: JobInfo, seen: OpenCodeJobSeen): OpenCodeJobTask | undefined {
  const title = words(job.title);
  const linkage = {
    taskId: RuntimeTaskId.make(job.id),
    taskType: job.kind,
    agentKind: job.kind === "subagent" ? ("agent" as const) : ("background" as const),
    ...(title === undefined ? {} : { title }),
    ...(seen.child ? { agentId: job.sessionID } : {}),
    ...(seen.call === undefined ? {} : { toolUseId: seen.call }),
  };
  if (job.status === "running") {
    if (seen.running) return undefined;
    const description = words(
      job.kind === "shell" ? job.command : job.kind === "subagent" ? job.description : job.title,
    );
    return {
      type: "task.started",
      payload: { ...linkage, ...(description === undefined ? {} : { description }) },
    };
  }
  if (!seen.running) return undefined;
  const summary = words(seen.result);
  return {
    type: "task.completed",
    payload: {
      ...linkage,
      status: JOB_END[job.status],
      ...(summary === undefined ? {} : { summary }),
    },
  };
}

// OpenCode's own reading of the item it wraps a result in.
const BACKGROUND_RESULT = /^<background-result\b[^>]*>\n?([\s\S]*?)\n?<\/background-result>$/;

/** A finished job's result waiting in the inbox: the job it is of and what it returned. */
export function openCodeBackgroundResult(
  item: SessionInboxItem,
): { readonly job: string; readonly text: string | undefined } | undefined {
  if (item.type !== "synthetic") return undefined;
  const metadata = item.payload.metadata;
  // A shell's result names its job; a subagent's its session, which is its job's id.
  const job = metadata?.jobID ?? metadata?.childID;
  if (typeof job !== "string") return undefined;
  return { job, text: words(BACKGROUND_RESULT.exec(item.payload.text)?.[1]) };
}

/**
 * The word that a person stopped a job, for the session that started it. OpenCode itself tells that
 * session only "Subagent cancelled", and runs it to hand that over: this goes first and starts no
 * run, so the agent reads both at once.
 */
export const openCodeStoppedWord = (job: Pick<JobInfo, "id" | "kind" | "sessionID" | "title">) => ({
  sessionID: job.sessionID,
  text:
    `The person stopped the ${job.kind} “${words(job.title) ?? job.id}” (${job.id}) before it ` +
    `finished. ${STOPPED_ALONE}`,
  delivery: "steer" as const,
  resume: false,
});

/**
 * Whether a run OpenCode starts with no turn of Mate's open is a turn of its own, by what waits
 * in its inbox: a finished job's result, a message, anything but a compaction alone (Mate's own
 * compaction runs as one and is no turn).
 */
export const openCodeRunIsTurn = (waiting: Iterable<SessionInboxItem["type"]>): boolean => {
  const kinds = [...waiting];
  return kinds.length === 0 || kinds.some((kind) => kind !== "compaction");
};
