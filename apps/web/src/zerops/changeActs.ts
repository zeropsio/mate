/**
 * What is being done to each change now (`changeActOf`), for every door to it: the account's merge,
 * close and ask presses on changes, each by its operation's request id, and how each operation
 * stands as the data layer's progress projection says it — a subscribed read, so a settlement
 * redraws what shows it.
 *
 * A surface reads only the changes it draws (`useChangeActs`'s scope): a chip its change, a card
 * its application, so a press elsewhere redraws nothing of it.
 *
 * Kept in memory for the account's store. An ended merge's word goes when HQ's facts of the
 * change move since the press (`changeActStands`), or when its review is opened again.
 */
import { RegistryContext, useAtomValue } from "@effect/atom-react";
import {
  flowAnswer,
  operationProgress,
  type HqChangeMetadata,
  type OperationProgress,
} from "@t3tools/client-runtime/data";
import {
  changeActOf,
  changeActStands,
  changeReviewReceipt,
  type ChangeAct,
  type ChangeFacts,
  type ChangeVerbRead,
  type FlowVerb,
  type ReviewAction,
} from "@t3tools/client-runtime/zerops";
import { Atom, type AtomRegistry } from "effect/reactivity";
import { useContext, useEffect, useRef, useState } from "react";

import { useAccountDataOptional, useProjection } from "./accountData";
import { useAccountOperationsOptional } from "./accountOperations";

type ChangeVerb = "merge" | "close" | "ask-merge";

const UNPRESSED = Atom.make<OperationProgress>({ stage: "unknown" });
type ReviewWriteAction = Extract<ReviewAction, { readonly write: unknown }>;

/** A sheet follows the one request it submitted, then waits for HQ's next metadata answer. */
export function useChangeReviewPress(read: HqChangeMetadata, readAgain: () => void) {
  const operations = useAccountOperationsOptional();
  const orgId = useAccountDataOptional()?.orgId;
  const sending = useRef(false);
  const [request, setRequest] = useState<{
    readonly id: string;
    readonly action: ReviewWriteAction;
  } | null>(null);
  const [acknowledged, setAcknowledged] = useState<ReviewWriteAction>();
  const [refreshFrom, setRefreshFrom] = useState<number | null>(null);
  const [reason, setReason] = useState<string | undefined>();
  const [starting, setStarting] = useState(false);
  const progress = useProjection(operationProgress, request?.id ?? null, UNPRESSED);
  const receipt = request === null ? null : changeReviewReceipt(progress);
  const outcome = receipt?.kind;
  const refusal = receipt?.kind === "refused" ? receipt.reason : undefined;
  const generation = read.kind === "read" ? read.generation : null;
  const refreshed =
    refreshFrom !== null &&
    (read.kind === "gone" ||
      read.kind === "refused" ||
      (read.kind === "read" &&
        !read.refreshing &&
        !read.unavailable &&
        read.generation > refreshFrom));

  useEffect(() => {
    if (
      (outcome === "read" || outcome === "refused") &&
      refreshFrom === null &&
      generation !== null
    ) {
      setRefreshFrom(generation);
      setReason(refusal);
      readAgain();
    }
  }, [generation, outcome, readAgain, refusal, refreshFrom]);

  useEffect(() => {
    if (!refreshed) return;
    if (outcome === "read") setAcknowledged(request?.action);
    sending.current = false;
    setRefreshFrom(null);
    setRequest(null);
  }, [outcome, refreshed, request]);

  const press = async (action: ReviewWriteAction) => {
    if (operations === null || orgId == null || sending.current || request !== null) return;
    sending.current = true;
    setStarting(true);
    setAcknowledged(undefined);
    setReason(undefined);
    try {
      const result = await operations.submit({ ...action.write, orgId });
      setRequest({ id: result.requestId, action });
    } catch {
      setReason("HQ did not confirm the request. Read the change again.");
      if (generation !== null) {
        setRefreshFrom(generation);
        readAgain();
      }
    } finally {
      setStarting(false);
    }
  };

  const retrying = useRef(false);
  const retry = async () => {
    if (operations === null || request === null || outcome !== "retry" || retrying.current) return;
    retrying.current = true;
    setStarting(true);
    try {
      await operations.askAgain(request.id);
    } catch {
      setReason("HQ did not confirm the request.");
    } finally {
      setStarting(false);
      retrying.current = false;
    }
  };

  const reread = () => {
    if (read.kind !== "read" || read.refreshing) return;
    setRefreshFrom(read.generation);
    readAgain();
  };

  return {
    acknowledged,
    press,
    blocked:
      starting ||
      request !== null ||
      refreshFrom !== null ||
      read.kind !== "read" ||
      read.unavailable,
    changing: starting || request !== null,
    moved: outcome === "moved",
    movedPress: outcome === "moved" ? request?.action.press : undefined,
    reread:
      outcome === "moved" || outcome === "unanswered" || (read.kind === "read" && read.unavailable)
        ? reread
        : undefined,
    retry: outcome === "retry" && !starting ? retry : undefined,
    reason:
      read.kind === "read" && read.unavailable
        ? "HQ is not answering right now."
        : receipt?.kind === "retry" || receipt?.kind === "unanswered"
          ? (receipt.reason ?? "HQ did not confirm the request.")
          : reason,
  };
}

/** A verb's last press on a change: on its way, its operation once recorded, the change as pressed. */
interface ChangePress {
  readonly pending: boolean;
  readonly requestId?: string | undefined;
  /** HQ's facts of the change at the press: its ended word holds only while they do. */
  readonly facts?: ChangeFacts | undefined;
}

type ChangePresses = Readonly<Partial<Record<ChangeVerb, ChangePress>>>;
type PressMap = ReadonlyMap<string, ChangePresses>;

/** A change's act, with the facts of the merge press it may be about. */
export interface ChangeActEntry {
  readonly act: ChangeAct;
  readonly facts?: ChangeFacts | undefined;
}

type ActMap = ReadonlyMap<string, ChangeActEntry>;

/** A change's key among the presses: its application, repository and number. */
export function changeActKey(groupId: string, repository: string, number: number): string {
  return `${groupId}/${repository}#${String(number)}`;
}

const isChangeVerb = (kind: FlowVerb["kind"]): kind is ChangeVerb =>
  kind === "merge" || kind === "close" || kind === "ask-merge";

type Data = NonNullable<ReturnType<typeof useAccountDataOptional>>["data"];

/** The presses of one account, by its store: a new account starts with none. */
const pressAtoms = new WeakMap<Data, Atom.Writable<PressMap>>();

function pressesOf(data: Data): Atom.Writable<PressMap> {
  let atom = pressAtoms.get(data);
  if (atom === undefined) {
    atom = Atom.make<PressMap>(new Map()).pipe(Atom.keepAlive);
    pressAtoms.set(data, atom);
  }
  return atom;
}

/**
 * Records a change verb's press, its operation or its end (`patch`), or forgets an ended one
 * (`null`); a verb that is no change's is left alone.
 */
export function recordChangePress(
  registry: AtomRegistry.AtomRegistry,
  data: Data,
  verb: FlowVerb,
  patch: Partial<ChangePress> | null,
): void {
  if (!isChangeVerb(verb.kind) || !("repository" in verb)) return;
  const kind = verb.kind;
  const atom = pressesOf(data);
  const presses = registry.get(atom);
  const key = changeActKey(verb.groupId, verb.repository, verb.number);
  const entry = presses.get(key) ?? {};
  const before = entry[kind];
  if (patch === null && (before === undefined || before.pending)) return;
  const next: ChangePresses =
    patch === null
      ? Object.fromEntries(Object.entries(entry).filter(([verbKind]) => verbKind !== kind))
      : { ...entry, [kind]: { pending: false, ...before, ...patch } };
  registry.set(atom, new Map(presses).set(key, next));
}

/** Two act maps saying the same: a press that changes no act redraws nothing. */
function sameActs(left: ActMap, right: ActMap): boolean {
  if (left.size !== right.size) return false;
  for (const [key, entry] of left) {
    const other = right.get(key);
    if (other === undefined || JSON.stringify(other) !== JSON.stringify(entry)) return false;
  }
  return true;
}

const families = new WeakMap<Data, (scope: string) => Atom.Atom<ActMap>>();

/**
 * Acts by change key within `scope`: every change (""), an application's (`<groupId>/`), or one
 * change (its key).
 */
function actsOf(data: Data): (scope: string) => Atom.Atom<ActMap> {
  const presses = pressesOf(data);
  let family = families.get(data);
  if (family === undefined) {
    family = Atom.family((scope: string) =>
      Atom.make((get): ActMap => {
        const acts = new Map<string, ChangeActEntry>();
        for (const [key, entry] of get(presses)) {
          if (scope !== "" && (scope.endsWith("/") ? !key.startsWith(scope) : key !== scope))
            continue;
          const read = (press: ChangePress | undefined): ChangeVerbRead | undefined =>
            press === undefined
              ? undefined
              : {
                  pending: press.pending,
                  state:
                    press.requestId === undefined
                      ? undefined
                      : (get(data.project(flowAnswer, press.requestId))?.state ?? undefined),
                  progress:
                    press.requestId === undefined
                      ? undefined
                      : get(data.project(operationProgress, press.requestId)),
                };
          const act = changeActOf({
            merge: read(entry.merge),
            close: read(entry.close),
            ask: read(entry["ask-merge"]),
          });
          if (act === undefined) continue;
          const facts = entry.merge?.facts;
          acts.set(key, facts === undefined ? { act } : { act, facts });
        }
        return acts;
      }).pipe(Atom.withEquality(sameActs)),
    );
    families.set(data, family);
  }
  return family;
}

const EMPTY_ACTS: ActMap = new Map();
const NO_ACTS: Atom.Atom<ActMap> = Atom.make<ActMap>(EMPTY_ACTS);

/** Which changes a surface draws: an application's, or one change of it. */
export interface ChangeActScope {
  readonly appId: string | undefined;
  readonly repository?: string | undefined;
  readonly number?: number | undefined;
}

/** The acts of the changes in `scope` (every change where none is given); none outside an account. */
export function useChangeActs(scope?: ChangeActScope): ActMap {
  const data = useAccountDataOptional()?.data;
  const key =
    scope === undefined
      ? ""
      : scope.appId === undefined
        ? null
        : scope.repository === undefined || scope.number === undefined
          ? `${scope.appId}/`
          : changeActKey(scope.appId, scope.repository, scope.number);
  const acts = useAtomValue(data === undefined || key === null ? NO_ACTS : actsOf(data)(key));
  // A surface drawn with a stand-in for the atoms (a markdown preview's) reads no acts.
  return acts instanceof Map ? acts : EMPTY_ACTS;
}

/** A change's act among `acts`, as it stands for the change as HQ gives it now. */
export function changeActIn(
  acts: ActMap,
  appId: string | undefined,
  pull: {
    readonly repository?: string | undefined;
    readonly number?: number | undefined;
    readonly headSha?: string | undefined;
    readonly updatedAt?: string | undefined;
  },
): ChangeAct | undefined {
  if (appId === undefined || pull.repository === undefined || pull.number === undefined)
    return undefined;
  const entry = acts.get(changeActKey(appId, pull.repository, pull.number));
  return changeActStands(entry?.act, entry?.facts, {
    head: pull.headSha,
    updatedAt: pull.updatedAt,
  });
}

/** Opening a change's review forgets how its last merge ended: the review says anew. */
export function useMergeEndForgottenOnOpen(
  groupId: string,
  repository: string,
  number: number,
): void {
  const data = useAccountDataOptional()?.data;
  const registry = useContext(RegistryContext);
  useEffect(() => {
    if (data === undefined) return;
    recordChangePress(registry, data, { kind: "merge", groupId, repository, number }, null);
  }, [data, groupId, number, registry, repository]);
}
