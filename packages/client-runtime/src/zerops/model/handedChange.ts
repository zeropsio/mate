/**
 * The change a call handed the person: the Draft zcp's handover names, which a turn's finishing
 * message can link to.
 */
import { changeOfZcpAnswer, MATE_OPEN_CHANGES_MAX } from "@t3tools/shared/hqChanges";

import { readRecord, readString, readStringArray } from "../cards/decode.ts";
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

/** Only HQ's ready standing retires an earlier refusal. Opening a Draft can leave it working. */
export function readyDraftOfCall(call: ChangeCall & { readonly completed: boolean }): boolean {
  const handover = readHandoverAnswer(call, call.completed);
  if (handover === null) return false;
  const description =
    call.input?.action === "open-change"
      ? readRecord(handover.answer.description)
      : handover.answer;
  return readStringArray(description?.labels).some(
    (label) => label === "draft ready" || label.startsWith("draft ready ("),
  );
}

/**
 * A failed handover's evidence for the notice. Null when the call has no error to report,
 * undefined when the call is not a failed handover.
 */
export function refusedChangeOfCall(
  call: ChangeCall & Pick<ZeropsCall, "status">,
): ChangeRefusal | null | undefined {
  if (call.status !== "failed" || !isHandoverCall(call)) return undefined;
  const answer = readChangeAnswer(call.resultText);
  const error = readString(answer?.error)?.trim();
  if (!error) return null;
  // zcp refuses description until the required build passes. That call names a prerequisite;
  // the build's own result tells the person whether it failed.
  if (
    call.input?.action === "describe-change" &&
    answer?.code === "PREREQUISITE_MISSING" &&
    /^a Preview build is required: (first_version|setup_files|parts_changed|pair_missing)$/u.test(
      error,
    )
  )
    return undefined;
  const work = answer === null ? null : changeOfZcpAnswer(answer);
  return {
    class: readString(answer?.class),
    apiCode: readString(answer?.apiCode),
    error: readString(answer?.diagnostic)?.trim() || error,
    ...(work === null ? {} : { work }),
  };
}

/** HQ's reason for refusing an open past its limit, in its own word. */
const OPEN_LIMIT_REASON = "too_many_open";

/** What a change refusal's notice says; no press where nothing the Mate does lifts the refusal. */
interface ChangeRefusalNotice {
  readonly title: string;
  readonly cause: string;
  readonly press: string | null;
}

/**
 * HQ's open limit has its own notice, whatever the failure class: the person lifts it, so it offers
 * no fix. Any other HQ reason reads as its failure class, which has one phrase.
 */
export function changeRefusalNotice(
  { class: failureClass, apiCode }: Pick<ChangeRefusal, "class" | "apiCode">,
  mateName = "This Mate",
): ChangeRefusalNotice {
  if (apiCode === OPEN_LIMIT_REASON) {
    return {
      title: "Open limit reached",
      cause: `${mateName} has ${String(MATE_OPEN_CHANGES_MAX)} open drafts and changes in this repository. Accept, merge or drop one before new work starts.`,
      press: null,
    };
  }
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
interface DraftHandovers {
  readonly turns: TurnHandovers;
  readonly services: ReadonlyMap<string, ReadonlyMap<string, string>>;
}

/** zcp gives each lease an alias of the form `<pool>-<number>`. */
function leasePool(service: string): string | undefined {
  return /^([a-z][a-z0-9]{0,39})-[0-9]+$/u.exec(service)?.[1];
}

/** Index completed handovers in call order, using the repository named by each reply. */
export function draftHandoversByTurn(calls: ReadonlyArray<ZeropsCall>): DraftHandovers {
  const turns = new Map<string, Map<string, RepositoryHandovers>>();
  const services = new Map<string, Map<string, string>>();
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
    // A describe reply names the change but omits the branch it was asked to describe.
    const branch = readBranch(answer.branch ?? call.input.branch);
    if (branch) repository.branches.add(branch);
    for (const name of [answer.service, ...readStringArray(answer.parts)]) {
      const service = readString(name)?.trim();
      if (!service) continue;
      const pool = leasePool(service);
      for (const selector of pool === undefined ? [service] : [service, pool]) {
        repository.services.add(selector);
        const named = services.get(selector) ?? new Map<string, string>();
        services.set(selector, named);
        const returnedAt = call.settledAt ?? call.startedAt;
        const first = named.get(key);
        if (first === undefined || returnedAt < first) named.set(key, returnedAt);
      }
    }
  }
  return { turns, services };
}

/** A handover can establish a service's repository before this turn or anywhere in it. */
function repositoriesOfService(
  service: string,
  repositories: ReadonlyMap<string, RepositoryHandovers>,
  earlierThan: string,
  handovers: DraftHandovers,
): Set<string> {
  const matches = new Set<string>();
  for (const [key, returnedAt] of handovers.services.get(service) ?? []) {
    if (returnedAt < earlierThan || repositories.get(key)?.services.has(service)) matches.add(key);
  }
  return matches;
}

/** Match by service or branch. Without a selector, only a turn with one repository can settle it. */
export function handoverForRefusal(
  call: ZeropsCall,
  handovers: DraftHandovers,
): ZeropsCall | undefined {
  const repositories = call.turnId === null ? undefined : handovers.turns.get(call.turnId);
  if (repositories === undefined) return undefined;
  const service = readString(call.input.service)?.trim();
  if (service) {
    const addressed = repositoriesOfService(service, repositories, call.startedAt, handovers);
    const pool = leasePool(service);
    const matching =
      addressed.size === 0 && pool !== undefined
        ? repositoriesOfService(pool, repositories, call.startedAt, handovers)
        : addressed;
    const [key] = matching;
    return matching.size === 1 && key !== undefined ? repositories.get(key)?.latest : undefined;
  }

  const branch = readBranch(call.input.branch);
  if (!branch)
    return repositories.size === 1 ? repositories.values().next().value?.latest : undefined;
  const matching = [...repositories.values()].filter((repo) => repo.branches.has(branch));
  return matching.length === 1 ? matching[0]?.latest : undefined;
}

const NO_CHANGES: ReadonlySet<string> = new Set();

/**
 * The changes a conversation's own runs left for the person, as `repo#number`: each one a push
 * carried, and each Draft zcp's handover named (`handedChangeOfCall`). A conversation places their
 * landings, whether or not a message of it names them.
 */
export function changesLeftIn(
  entries: ReadonlyArray<ZeropsTimelineEntry>,
  acquiredAt?: string,
): ReadonlySet<string> {
  const since = acquiredAt === undefined ? undefined : Date.parse(acquiredAt);
  const left = entries.flatMap((entry) => {
    if (since !== undefined && Date.parse(entry.anchorAt) < since) return [];
    if (entry.kind === "operation" && entry.operation.changeRefused?.work !== undefined) {
      const { repo, number } = entry.operation.changeRefused.work;
      return [`${repo}#${number}`];
    }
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
