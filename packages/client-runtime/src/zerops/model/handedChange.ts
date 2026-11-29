/**
 * The change a call handed the person: the Draft zcp's handover names, which a turn's finishing
 * message can link to.
 */
import { changeOfZcpAnswer } from "@t3tools/shared/hqChanges";

import { readRecord, readString } from "../cards/decode.ts";
import type { ZeropsCall, ZeropsOperationPullRequest, ZeropsTimelineEntry } from "./types.ts";

/** zcp's tool whose actions open and describe a change. */
const CHANGE_TOOL = "zerops_workflow";

/** Its actions whose answer hands the person a Draft; close-change names one it ends. */
const HANDOVER_ACTIONS: ReadonlySet<string> = new Set(["open-change", "describe-change"]);

interface ChangeCall {
  readonly toolName: string;
  readonly input: Readonly<Record<string, unknown>> | undefined;
  readonly completed: boolean;
  readonly resultText?: string | undefined;
}

function changeAnswerOfCall(call: Omit<ChangeCall, "completed">): Record<string, unknown> | null {
  const action = call.input?.action;
  if (
    call.toolName !== CHANGE_TOOL ||
    typeof action !== "string" ||
    !HANDOVER_ACTIONS.has(action) ||
    call.resultText === undefined
  )
    return null;
  try {
    return readRecord(JSON.parse(call.resultText)) ?? null;
  } catch {
    return null;
  }
}

/**
 * The change a finished `zerops_workflow` open-change or describe-change call names in its answer;
 * none for its close-change, a call that did not complete, or any other tool. `toolName` is
 * normalized, as `ZeropsCall.toolName`.
 */
export function handedChangeOfCall(call: ChangeCall): ZeropsOperationPullRequest | null {
  if (!call.completed) return null;
  const answer = changeAnswerOfCall(call);
  const change = answer === null ? null : changeOfZcpAnswer(answer);
  return change === null ? null : { repository: change.repo, number: change.number };
}

/**
 * Why HQ refused the change a `zerops_workflow` open-change or describe-change call asked for, in
 * HQ's own words (zcp's answer's `error`); none for a call that went through, any other call, or
 * an answer that names no reason.
 */
export function refusedChangeOfCall(call: ChangeCall): string | null {
  if (call.completed) return null;
  const error = changeAnswerOfCall(call)?.error;
  return typeof error === "string" && error.trim() !== "" ? error.trim() : null;
}

/** A retry names the same branch and service in the same turn. A service alone can move branches. */
export function draftOpenRequest(call: ZeropsCall): { key: string; branch: string } | null {
  if (call.toolName !== CHANGE_TOOL || call.input.action !== "open-change" || call.turnId === null)
    return null;
  const branch = readString(call.input.branch)
    ?.trim()
    .replace(/^refs\/heads\//u, "");
  if (!branch) return null;
  const service = readString(call.input.service)?.trim() ?? "";
  return { key: JSON.stringify([call.turnId, service, branch]), branch };
}

/** The latest completed open for each request, in call order, where zcp handed over that branch. */
export function latestDraftOpens(
  calls: ReadonlyArray<ZeropsCall>,
): ReadonlyMap<string, ZeropsCall> {
  const opened = new Map<string, ZeropsCall>();
  for (const call of calls) {
    if (call.status !== "completed") continue;
    const request = draftOpenRequest(call);
    if (request === null) continue;
    const answer = changeAnswerOfCall(call);
    if (answer?.branch === request.branch && changeOfZcpAnswer(answer) !== null) {
      opened.set(request.key, call);
    }
  }
  return opened;
}

const NO_CHANGES: ReadonlySet<string> = new Set();

/**
 * The changes a conversation's own runs left for the person, as `repo#number`: each one a push
 * carried, and each Draft zcp's handover named (`handedChangeOfCall`). A conversation places their
 * landings, whether or not a message of it names them.
 */
export function changesLeftIn(entries: ReadonlyArray<ZeropsTimelineEntry>): ReadonlySet<string> {
  const left = entries.flatMap((entry) => {
    const change =
      entry.kind === "operation"
        ? entry.operation.pullRequest
        : handedChangeOfCall({
            toolName: entry.call.toolName,
            input: entry.call.input,
            completed: entry.call.status === "completed",
            resultText: entry.call.resultText,
          });
    return change === undefined || change === null
      ? []
      : [`${change.repository}#${String(change.number)}`];
  });
  return left.length === 0 ? NO_CHANGES : new Set(left);
}
