/**
 * The change a call handed the person: the Draft or setup change zcp's handover names, which a
 * turn's finishing message can link to.
 */
import { isDraftHandoverCall, isHandoverCall } from "@t3tools/shared/changeHandover";
import {
  type ChangeLink,
  changeOfZcpAnswer,
  MATE_OPEN_CHANGES_MAX,
} from "@t3tools/shared/hqChanges";

import { readRecord, readString, readStringArray } from "../cards/decode.ts";
import { pushedDraftOfCall } from "./builders/gitPush.ts";
import type {
  ChangeRefusal,
  ZeropsCall,
  ZeropsOperationPullRequest,
  ZeropsTimelineEntry,
} from "./types.ts";

interface ChangeCall {
  readonly toolName: string;
  readonly input: Readonly<Record<string, unknown>> | undefined;
  readonly resultText?: string | undefined;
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

function readHandoverAnswer(
  call: ChangeCall,
  completed: boolean,
  handsOver: typeof isHandoverCall,
) {
  if (!completed || !handsOver(call.toolName, call.input)) return null;
  const answer = readChangeAnswer(call.resultText);
  if (answer === null) return null;
  const change = changeOfZcpAnswer(answer);
  return change === null ? null : { answer, change };
}

/**
 * The change a finished `zerops_workflow` open-change, describe-change or group-recipe call names
 * in its answer; none for its close-change, a group-recipe answer naming none, a call that did not
 * complete, or any other tool. `toolName` is normalized, as `ZeropsCall.toolName`.
 */
export function handedChangeOfCall(
  call: ChangeCall & { readonly completed: boolean },
): ZeropsOperationPullRequest | null {
  const handover = readHandoverAnswer(call, call.completed, isHandoverCall);
  if (handover === null) return null;
  // open-change with words nests describe-change's answer under `description`.
  const described =
    call.input?.action === "open-change"
      ? (readRecord(handover.answer.description) ?? handover.answer)
      : handover.answer;
  // zcp names a single repository's save in revision.heads only: that one head is the saved commit.
  const head =
    readString(described.head) ??
    readString(handover.answer.head) ??
    soleHead(described.revision) ??
    soleHead(handover.answer.revision);
  const revision = readRevision(described.revision) ?? readRevision(handover.answer.revision);
  return {
    number: handover.change.number,
    appId: handover.change.appId,
    ...(head === undefined || !/^[0-9a-f]{7,64}$/u.test(head) ? {} : { head }),
    ...(revision === undefined ? {} : { revision }),
  };
}

/**
 * One string for HQ's whole revision of a Draft, its heads by repository and its words: equal only
 * where both are (a reply's saved revision against the revision HQ's Accept would take).
 */
export function revisionKey(heads: Readonly<Record<string, string>>, text: string): string {
  const sorted = Object.keys(heads)
    .sort()
    .map((repo) => [repo, heads[repo]]);
  return JSON.stringify([sorted, text]);
}

function soleHead(value: unknown): string | undefined {
  const heads = Object.values(readRecord(readRecord(value)?.heads) ?? {});
  return heads.length === 1 ? readString(heads[0]) : undefined;
}

function readRevision(value: unknown): string | undefined {
  const revision = readRecord(value);
  const heads = readRecord(revision?.heads);
  const text = readString(revision?.text);
  if (heads === undefined || text === undefined) return undefined;
  const named: Record<string, string> = {};
  for (const [repo, head] of Object.entries(heads)) {
    if (typeof head !== "string") return undefined;
    named[repo] = head;
  }
  return revisionKey(named, text);
}

/**
 * HQ's standings of a Draft it took from a hand-over: ready for the person, or under the stage check
 * HQ runs before that (its outcome is the Draft's card's to say).
 */
const TAKEN_DRAFT_LABELS = ["draft ready", "draft checking"] as const;

/**
 * Only a Draft HQ took retires an earlier refusal. Opening a Draft can leave it working. The
 * answer's labels say it: which change it names is not needed to know that HQ took a Draft.
 */
export function takenDraftOfCall(call: ChangeCall & { readonly completed: boolean }): boolean {
  if (!call.completed || !isDraftHandoverCall(call.toolName, call.input)) return false;
  const answer = readChangeAnswer(call.resultText);
  if (answer === null) return false;
  const description =
    call.input?.action === "open-change" ? readRecord(answer.description) : answer;
  return readStringArray(description?.labels).some((label) =>
    TAKEN_DRAFT_LABELS.some((taken) => label === taken || label.startsWith(`${taken} (`)),
  );
}

/**
 * A failed handover's evidence for the notice. Null when the call has no error to report,
 * undefined when the call is not a failed handover.
 */
export function refusedChangeOfCall(
  call: ChangeCall & Pick<ZeropsCall, "status">,
): ChangeRefusal | null | undefined {
  if (call.status !== "failed" || !isDraftHandoverCall(call.toolName, call.input)) return undefined;
  const answer = readChangeAnswer(call.resultText);
  const error = readString(answer?.error)?.trim();
  if (!error) return null;
  const work = answer === null ? null : changeOfZcpAnswer(answer);
  return {
    class: readString(answer?.class),
    apiCode: readString(answer?.apiCode),
    error: readString(answer?.diagnostic)?.trim() || error,
    ...(work === null ? {} : { work: { number: work.number, appId: work.appId } }),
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
      cause: `${mateName} has ${String(MATE_OPEN_CHANGES_MAX)} open drafts and changes in this project. Accept, merge or drop one before new work starts.`,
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

interface ChangeHandovers {
  latest: ZeropsCall;
  /** The Draft the handovers name. */
  readonly change: ChangeLink;
  readonly services: Set<string>;
  readonly branches: Set<string>;
}

type TurnHandovers = ReadonlyMap<string, ReadonlyMap<string, ChangeHandovers>>;
interface DraftHandovers {
  readonly turns: TurnHandovers;
  readonly services: ReadonlyMap<string, ReadonlyMap<string, string>>;
}

/** zcp gives each lease an alias of the form `<pool>-<number>`. */
function leasePool(service: string): string | undefined {
  return /^([a-z][a-z0-9]{0,39})-[0-9]+$/u.exec(service)?.[1];
}

/**
 * Index completed Draft handovers in call order, by the Draft each reply names: a setup change
 * settles no Draft's refusal.
 */
export function draftHandoversByTurn(calls: ReadonlyArray<ZeropsCall>): DraftHandovers {
  const turns = new Map<string, Map<string, ChangeHandovers>>();
  const services = new Map<string, Map<string, string>>();
  for (const call of calls) {
    if (call.turnId === null) continue;
    const handover = readHandoverAnswer(call, call.status === "completed", isDraftHandoverCall);
    if (handover === null) continue;
    const { answer, change } = handover;
    const changes = turns.get(call.turnId) ?? new Map<string, ChangeHandovers>();
    turns.set(call.turnId, changes);
    const key = JSON.stringify([change.appId, change.number]);
    const handed = changes.get(key) ?? {
      latest: call,
      change,
      services: new Set<string>(),
      branches: new Set<string>(),
    };
    handed.latest = call;
    changes.set(key, handed);
    // A describe reply names the change but omits the branch it was asked to describe.
    const branch = readBranch(answer.branch ?? call.input.branch);
    if (branch) handed.branches.add(branch);
    for (const name of [answer.service, ...readStringArray(answer.parts)]) {
      const service = readString(name)?.trim();
      if (!service) continue;
      const pool = leasePool(service);
      for (const selector of pool === undefined ? [service] : [service, pool]) {
        handed.services.add(selector);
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

/** A handover can establish a service's change before this turn or anywhere in it. */
function changesOfService(
  service: string,
  changes: ReadonlyMap<string, ChangeHandovers>,
  earlierThan: string,
  handovers: DraftHandovers,
): Set<string> {
  const matches = new Set<string>();
  for (const [key, returnedAt] of handovers.services.get(service) ?? []) {
    if (returnedAt < earlierThan || changes.get(key)?.services.has(service)) matches.add(key);
  }
  return matches;
}

/**
 * The Draft a refusal is about, by its service or branch, with its turn's latest handover of it.
 * Without a selector, only a turn with one change names it.
 */
export function handoverForRefusal(
  call: ZeropsCall,
  handovers: DraftHandovers,
): Pick<ChangeHandovers, "latest" | "change"> | undefined {
  const changes = call.turnId === null ? undefined : handovers.turns.get(call.turnId);
  if (changes === undefined) return undefined;
  const service = readString(call.input.service)?.trim();
  if (service) {
    const addressed = changesOfService(service, changes, call.startedAt, handovers);
    const pool = leasePool(service);
    const matching =
      addressed.size === 0 && pool !== undefined
        ? changesOfService(pool, changes, call.startedAt, handovers)
        : addressed;
    const [key] = matching;
    return matching.size === 1 && key !== undefined ? changes.get(key) : undefined;
  }

  const branch = readBranch(call.input.branch);
  if (!branch) return changes.size === 1 ? changes.values().next().value : undefined;
  const matching = [...changes.values()].filter((handed) => handed.branches.has(branch));
  return matching.length === 1 ? matching[0] : undefined;
}

const NO_CHANGES: ReadonlySet<number> = new Set();

/**
 * The change one entry of a run left for the person: a push's, a handover's (of the calls
 * `handsOver` counts), a refused one's.
 */
function changeLeftBy(entry: ZeropsTimelineEntry, handsOver: typeof isHandoverCall): number | null {
  if (entry.kind === "operation" && entry.operation.changeRefused?.work !== undefined) {
    return entry.operation.changeRefused.work.number;
  }
  const change =
    entry.kind === "operation"
      ? entry.operation.pullRequest
      : handsOver(entry.call.toolName, entry.call.input)
        ? handedChangeOfCall({
            toolName: entry.call.toolName,
            input: entry.call.input,
            completed: entry.call.status === "completed",
            resultText: entry.call.resultText,
          })
        : null;
  return change === undefined || change === null ? null : change.number;
}

/**
 * The changes a conversation's own runs left for the person, by number: each one a push
 * carried, and each Draft or setup change zcp's handover named (`handedChangeOfCall`). A conversation places their
 * landings, whether or not a message of it names them.
 */
export function changesLeftIn(
  entries: ReadonlyArray<ZeropsTimelineEntry>,
  acquiredAt?: string,
): ReadonlySet<number> {
  const since = acquiredAt === undefined ? undefined : Date.parse(acquiredAt);
  const left = entries.flatMap((entry) => {
    if (since !== undefined && Date.parse(entry.anchorAt) < since) return [];
    const number = changeLeftBy(entry, isHandoverCall);
    return number === null ? [] : [number];
  });
  return left.length === 0 ? NO_CHANGES : new Set(left);
}

/** A Draft a call left: its number, with its application where the call named one (a push, none). */
export interface LeftDraft {
  readonly number: number;
  readonly appId?: string;
}

/**
 * The Draft a call left, read off the call alone: the one it pushed to, handed over or was refused
 * on, as `changesLeftIn` reads the cards it draws, with its application where zcp named one (a push
 * names none). A helper's calls draw no card, so this is how what a helper did to a Draft is still
 * its turn's.
 */
export function draftLeftByCall(call: ZeropsCall): LeftDraft | undefined {
  const handed = handedChangeOfCall({ ...call, completed: call.status === "completed" });
  if (handed !== null)
    return handed.appId === undefined
      ? { number: handed.number }
      : { number: handed.number, appId: handed.appId };
  const refused = refusedChangeOfCall(call)?.work;
  if (refused !== undefined) return refused;
  const pushed = pushedDraftOfCall(call);
  return pushed === undefined ? undefined : { number: pushed };
}

/**
 * The changes each of a conversation's turns left for the person, by its turn (`changesLeftIn`'s
 * rule, turn by turn): what a turn a crew's end report woke opened is that report's work's Draft
 * (`crewTaskDraft`).
 */
export function changesLeftByTurn(
  entries: ReadonlyArray<ZeropsTimelineEntry>,
): ReadonlyMap<string, ReadonlySet<number>> {
  return leftByTurn(entries, isHandoverCall);
}

/**
 * The Drafts each of a conversation's turns left (`changesLeftByTurn` without the setup changes
 * its group-recipe calls named): what a Draft's refusal naming none can be about.
 */
export function draftsLeftByTurn(
  entries: ReadonlyArray<ZeropsTimelineEntry>,
): ReadonlyMap<string, ReadonlySet<number>> {
  return leftByTurn(entries, isDraftHandoverCall);
}

function leftByTurn(
  entries: ReadonlyArray<ZeropsTimelineEntry>,
  handsOver: typeof isHandoverCall,
): ReadonlyMap<string, ReadonlySet<number>> {
  const byTurn = new Map<string, Set<number>>();
  for (const entry of entries) {
    const turn = entry.kind === "operation" ? entry.operation.turnId : entry.call.turnId;
    const number = changeLeftBy(entry, handsOver);
    if (turn === null || number === null) continue;
    const left = byTurn.get(turn) ?? new Set<number>();
    left.add(number);
    byTurn.set(turn, left);
  }
  return byTurn;
}
