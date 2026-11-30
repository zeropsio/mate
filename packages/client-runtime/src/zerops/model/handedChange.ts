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

function readHandoverAnswer(call: ChangeCall, completed: boolean) {
  if (!completed || !isHandoverCall(call)) return null;
  const answer = readChangeAnswer(call.resultText);
  if (answer === null) return null;
  const change = changeOfZcpAnswer(answer);
  return change === null ? null : { answer, change };
}

/**
 * The change a finished `zerops_workflow` open-change or describe-change call names in its answer;
 * none for its close-change, a call that did not complete, or any other tool. `toolName` is
 * normalized, as `ZeropsCall.toolName`.
 */
export function handedChangeOfCall(
  call: ChangeCall & { readonly completed: boolean },
): ZeropsOperationPullRequest | null {
  const handover = readHandoverAnswer(call, call.completed);
  return handover === null
    ? null
    : { repository: handover.change.repo, number: handover.change.number };
}

/**
 * A failed handover's evidence for the fix request. Null when the call has no error to send,
 * undefined when the call is not a failed handover.
 */
export function refusedChangeOfCall(
  call: ChangeCall & Pick<ZeropsCall, "status">,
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

function readBranch(value: unknown): string | undefined {
  return readString(value)
    ?.trim()
    .replace(/^refs\/heads\//u, "");
}

interface RepositoryHandovers {
  latest: ZeropsCall;
  readonly services: Set<string>;
  readonly branches: Set<string>;
}

type TurnHandovers = ReadonlyMap<string, ReadonlyMap<string, RepositoryHandovers>>;

/** Index completed handovers in call order, using the repository named by each reply. */
export function draftHandoversByTurn(calls: ReadonlyArray<ZeropsCall>): TurnHandovers {
  const turns = new Map<string, Map<string, RepositoryHandovers>>();
  for (const call of calls) {
    if (call.turnId === null) continue;
    const handover = readHandoverAnswer(call, call.status === "completed");
    if (handover === null) continue;
    const { answer, change } = handover;
    const repositories = turns.get(call.turnId) ?? new Map<string, RepositoryHandovers>();
    turns.set(call.turnId, repositories);
    const key = JSON.stringify([change.appId, change.repo]);
    const repository = repositories.get(key) ?? {
      latest: call,
      services: new Set<string>(),
      branches: new Set<string>(),
    };
    repository.latest = call;
    repositories.set(key, repository);
    const service = readString(answer.service)?.trim();
    // A describe reply names the change but omits the branch it was asked to describe.
    const branch = readBranch(answer.branch ?? call.input.branch);
    if (service) repository.services.add(service);
    if (branch) repository.branches.add(branch);
  }
  return turns;
}

/** A refusal can lack a repository address. Use selectors to disambiguate a multi-repository turn. */
export function handoverForRefusal(call: ZeropsCall, turns: TurnHandovers): ZeropsCall | undefined {
  const repositories = call.turnId === null ? undefined : turns.get(call.turnId);
  if (repositories === undefined) return undefined;
  const candidates = [...repositories.values()];
  if (candidates.length === 1) return candidates[0]?.latest;

  const service = readString(call.input.service)?.trim();
  const addressed = service ? candidates.filter((repo) => repo.services.has(service)) : [];
  if (addressed.length === 1) return addressed[0]?.latest;

  const branch = readBranch(call.input.branch);
  if (!branch) return undefined;
  const matching = (addressed.length > 0 ? addressed : candidates).filter((repo) =>
    repo.branches.has(branch),
  );
  return matching.length === 1 ? matching[0]?.latest : undefined;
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
