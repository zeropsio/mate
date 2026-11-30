/**
 * The change a call handed the person: the Draft zcp's handover names, which a turn's finishing
 * message can link to.
 */
import { changeOfZcpAnswer } from "@t3tools/shared/hqChanges";

import { readRecord, readString } from "../cards/decode.ts";
import type {
  ChangeRefusal,
  ZeropsCall,
  ZeropsOperationPullRequest,
  ZeropsTimelineEntry,
} from "./types.ts";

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

function isHandoverCall(call: Pick<ChangeCall, "toolName" | "input">): boolean {
  const action = call.input?.action;
  return (
    call.toolName === CHANGE_TOOL && typeof action === "string" && HANDOVER_ACTIONS.has(action)
  );
}

function readChangeAnswer(resultText: string | undefined): Record<string, unknown> | null {
  if (resultText === undefined) return null;
  try {
    return readRecord(JSON.parse(resultText)) ?? null;
  } catch {
    // A provider can return the failure as text instead of a zcp error document.
    return { error: resultText };
  }
}

/**
 * The change a finished `zerops_workflow` open-change or describe-change call names in its answer;
 * none for its close-change, a call that did not complete, or any other tool. `toolName` is
 * normalized, as `ZeropsCall.toolName`.
 */
export function handedChangeOfCall(call: ChangeCall): ZeropsOperationPullRequest | null {
  if (!call.completed || !isHandoverCall(call)) return null;
  const answer = readChangeAnswer(call.resultText);
  const change = answer === null ? null : changeOfZcpAnswer(answer);
  return change === null ? null : { repository: change.repo, number: change.number };
}

/**
 * A failed handover's evidence for the fix request. Null when the call has no error to send,
 * undefined when the call is not a failed handover.
 */
export function refusedChangeOfCall(
  call: Omit<ChangeCall, "completed"> & Pick<ZeropsCall, "status">,
): ChangeRefusal | null | undefined {
  if (call.status !== "failed" || !isHandoverCall(call)) return undefined;
  const answer = readChangeAnswer(call.resultText);
  const error = readString(answer?.error)?.trim();
  if (!error) return null;
  return {
    class: readString(answer?.class),
    apiCode: readString(answer?.apiCode),
    error: readString(answer?.diagnostic)?.trim() || error,
    suggestion: readString(answer?.suggestion),
  };
}

/** A failure class has one phrase for all of its HQ reason codes. */
export function changeRefusalNotice(
  { class: failureClass }: Pick<ChangeRefusal, "class" | "apiCode">,
  mateName = "This Mate",
) {
  const cause =
    failureClass === "refused"
      ? `${mateName} couldn't get the draft ready for review.`
      : failureClass === "unreachable"
        ? `${mateName} couldn't reach HQ to prepare the draft.`
        : `${mateName} couldn't prepare the draft.`;
  return { title: "Draft needs attention", cause, press: `Ask ${mateName} to fix it` };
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
    const answer = readChangeAnswer(call.resultText);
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
