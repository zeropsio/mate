/**
 * The account's one writer: every input — a stream event, a baseline, a membership
 * delta, versioned rows, evidence of deletion or access — enters here and is dispatched to the one
 * reducer of its family. A reduction names the read keys it changed, for keyed publication, and
 * the work it asks of the runtime. No transport event deletes a fact: only proven deletion does.
 *
 * Pure: no clock (time arrives in the input), no I/O.
 *
 * @module data/reducer
 */
// This reducer reads restart intent fields even in clients without the restart executor.
import type { HqCommitCursor } from "@t3tools/shared/hqStream";
import type {} from "./operations/mateRestart.ts";
import type { MembershipVerification } from "./adapters/zerops.ts";
import {
  aheadTakerOf,
  FAMILIES,
  familySpec,
  ownScopeOf,
  forgottenOnRelease,
  listsAllOf,
  scopeListing,
  scopeSpec,
  streamMode,
  takesOverAhead,
} from "./families/index.ts";
import { heldPressFact } from "./heldPresses.ts";
import { sameValue } from "./projections/equal.ts";

import { scopeOf, type FamilyIndex, type RowSource } from "./families/spec.ts";
import {
  factKey,
  type Access,
  type AccountState,
  type Delivery,
  type Fact,
  type FactKey,
  type Family,
  type FamilyValues,
  type AccountPress,
  type HqDeliveryPosition,
  type Membership,
  type MemberState,
  type MembershipDelta,
  type ReadKey,
  type Revision,
  type ScopeKey,
  type StreamKey,
} from "./model.ts";
import {
  isOperationInput,
  projectOperationsKey,
  sentWordsKey,
  reduceOperation,
  requestIdOf,
  type OperationInput,
} from "./operations/receipts.ts";
import {
  initialStream,
  transition,
  type StreamDirective,
  type StreamEvent,
  type StreamState,
} from "./streamMachine.ts";

export type Row = {
  readonly [F in Family]: {
    readonly family: F;
    readonly id: string;
    readonly value: FamilyValues[F];
    readonly revision: Revision;
    readonly producer?: "up" | "down";
  };
}[Family];

export type AccountInput =
  | { readonly kind: "forget-hq-prices"; readonly orgId: string }
  | OperationInput
  | {
      readonly kind: "stream";
      readonly key: StreamKey;
      readonly event: StreamEvent;
      readonly now: number;
    }
  | { readonly kind: "baseline-begin"; readonly scope: ScopeKey; readonly generation: number }
  /** A scope's whole answer: its members and their rows, admitted together or not at all. */
  | {
      readonly kind: "baseline-commit";
      readonly scope: ScopeKey;
      readonly generation: number;
      readonly via: Delivery;
      readonly members: ReadonlyArray<string>;
      readonly rows: ReadonlyArray<Row>;
      /** Cut at its page limit, or holding a row it could not read: its absences say nothing. */
      readonly partial?: boolean;
      /** A set listing's owners this read did not list whole; its members of theirs are kept. */
      readonly unanswered?: ReadonlySet<string> | undefined;
      /** The family's `firstRead` answered, not its search. */
      readonly unsearched?: true;
    }
  /** The owner proved the entity gone: the one input that deletes a fact. */
  | {
      readonly kind: "proven-deletion";
      readonly scope?: ScopeKey;
      readonly family: Family;
      readonly id: string;
      readonly evidence: string;
    }
  /** The owner's word on the viewer's access; denial withholds and purges, never deletes. */
  | {
      readonly kind: "access";
      readonly scope?: ScopeKey;
      readonly family: Family;
      readonly id: string;
      readonly access: Access;
      /** A denial its source named this record for, not a refusal of its whole scope. */
      readonly removed?: true;
    }
  | {
      readonly kind: "membership";
      readonly scope: ScopeKey;
      readonly generation: number;
      readonly delta: MembershipDelta;
    }
  | MembershipVerification
  /**
   * One delivery of a source's scopes: its records of every family they hold and its explicit
   * removals, committed together or — from a superseded registration — not at all. A `reset`
   * starts the scopes' revisions afresh; the records it leaves out stay. `partial`: a window, whose
   * absences say nothing.
   */
  | {
      readonly kind: "delivery";
      readonly via: Delivery;
      readonly scopes: ReadonlyArray<DeliveryScope>;
      readonly reset: boolean;
      readonly partial?: boolean;
      readonly rows: ReadonlyArray<Row>;
      readonly removals: ReadonlyArray<RemovalInput>;
      readonly hq?: { readonly key: string; readonly cursor: HqCommitCursor };
    }
  /**
   * Released detail returns to unknown: every fact these scopes observed, their memberships,
   * coverage and index entries go. It never claims deletion; a later delivery brings them back.
   */
  | { readonly kind: "forget"; readonly scopes: ReadonlyArray<ScopeKey> }
  /**
   * The last holder of these scopes let them go: their streams lose demand, and a detail scope's
   * facts are forgotten unless its family keeps them (`scope.released`).
   */
  | { readonly kind: "release"; readonly scopes: ReadonlyArray<ScopeKey>; readonly now: number }
  /** A press whose answer was lost is held, or let go of (`null`). */
  | {
      readonly kind: "held-press";
      readonly requestId: string;
      readonly press: AccountPress | null;
    }
  /** HQ's catchup of these scopes ended: what they list is the whole. */
  | { readonly kind: "hq-ready"; readonly scopes: ReadonlyArray<DeliveryScope> }
  | {
      readonly kind: "rows";
      readonly scope: ScopeKey;
      readonly generation: number;
      readonly method: "baseline" | "push" | "read";
      readonly via: Delivery;
      readonly rows: ReadonlyArray<Row>;
    };

/** A scope a delivery commits into, as the attempt registered it. */
export interface DeliveryScope {
  readonly scope: ScopeKey;
  readonly generation: number;
}

/** A record its source removed explicitly: the one way a delivered record leaves. */
export interface RemovalInput {
  readonly family: Family;
  readonly id: string;
}

export type RuntimeDirective =
  | (StreamDirective & { readonly key: StreamKey })
  /** Members whose rows this store does not hold: read them by id. */
  | { readonly kind: "resolve-rows"; readonly key: ScopeKey; readonly ids: ReadonlyArray<string> }
  /** Members gone from a scope whose leaving may be deletion or lost access: ask which. */
  | {
      readonly kind: "verify-absence";
      readonly key: ScopeKey;
      readonly ids: ReadonlyArray<string>;
    };

interface Reduction {
  readonly state: AccountState;
  readonly changed: ReadonlySet<ReadKey>;
  readonly directives: ReadonlyArray<RuntimeDirective>;
}

/** A scope's stream is the child of its link's: `zerops:org:projects` of `zerops:org`. */
function parentOf(key: StreamKey): string | null {
  const parts = key.split(":");
  return parts.length > 2 ? `${parts[0]}:${parts[1]}` : null;
}

export function streamOf(state: AccountState, key: StreamKey): StreamState {
  return state.streams.get(key) ?? initialStream({ parent: parentOf(key), mode: streamMode(key) });
}

/**
 * Whether `incoming` may replace `current` in its owner's ordering. Revisions compare only inside
 * their own domain: another incarnation of an HQ scope is not ordered, so only a baseline replaces
 * it; an engine conversation's records order by epoch, then sequence, and another environment's
 * only through a baseline; a value of another domain never replaces one. Time never decides.
 */
export function supersedes(
  current: Revision,
  incoming: Revision,
  method: "baseline" | "push" | "read",
): boolean {
  switch (incoming.kind) {
    case "mate-browser-frame":
      return (
        current.kind === "mate-browser-frame" &&
        current.callId === incoming.callId &&
        incoming.revision > current.revision
      );
    case "zerops":
      if (current.kind !== "zerops") return false;
      if (incoming.version === null) return current.version === null;
      return current.version === null || incoming.version > current.version;
    case "hq":
      if (current.kind !== "hq") return false;
      return current.incarnation === incoming.incarnation
        ? incoming.revision > current.revision
        : method === "baseline";
    case "mate-link":
      return current.kind === "mate-link" && incoming.sequence > current.sequence;
    case "mate-conversation":
      if (current.kind !== "mate-conversation") return false;
      if (current.environmentId !== incoming.environmentId) return method === "baseline";
      return incoming.epoch !== current.epoch
        ? incoming.epoch > current.epoch
        : incoming.seq > current.seq;
  }
}

/**
 * Whether a row replaces the fact held for it: a newer revision does. A denial is restored only
 * by an owner answer — a baseline, or a read of a member — never by a push, which says nothing
 * of the viewer's access having returned.
 */
function admits(
  state: AccountState,
  input: Pick<Extract<AccountInput, { readonly kind: "rows" }>, "scope" | "method">,
  current: Fact<unknown>,
  row: Row,
): boolean {
  if (isFinalDeletion(row.family, current)) return false;
  if (current.content.kind === "purged" && input.method === "push") return false;
  const ended = familySpec(row.family).ended as ((value: unknown) => boolean) | undefined;
  // An end is final: a push or a listing that trails the read that brought it says nothing new.
  if (
    ended !== undefined &&
    current.content.kind === "value" &&
    ended(current.content.value) &&
    !ended(row.value)
  )
    return false;
  const readIsNewer = familySpec(row.family).readIsNewer as
    | ((held: unknown, read: unknown) => boolean)
    | undefined;
  if (supersedes(current.revision, row.revision, input.method))
    // A listing's revisioned row over a value read without one that the owner's own clock says
    // is newer than it: a listing that trails that read, never news. A push is news, and so is a
    // row as current as the one its own scope's plain first read brought: it was asked after it.
    return !(
      readIsNewer !== undefined &&
      input.method !== "push" &&
      row.revision.kind === "zerops" &&
      row.revision.version !== null &&
      current.revision.kind === "zerops" &&
      current.revision.version === null &&
      current.content.kind === "value" &&
      readIsNewer(row.value, current.content.value) &&
      !(current.scope === input.scope && readIsNewer(current.content.value, row.value))
    );
  // A read with no revision — a by-id read, or a detail listing's baseline read — newer by the
  // owner's own word (`FamilySpec.readIsNewer`). A push always carries its revision.
  if (
    readIsNewer !== undefined &&
    input.method !== "push" &&
    row.revision.kind === "zerops" &&
    row.revision.version === null &&
    current.content.kind === "value" &&
    readIsNewer(current.content.value, row.value)
  )
    return true;
  // An end a read brings is the owner's last word, over a value that is no end (`FamilySpec.ended`).
  if (
    ended !== undefined &&
    input.method !== "push" &&
    current.content.kind === "value" &&
    ended(row.value) &&
    !ended(current.content.value)
  )
    return true;
  if (current.content.kind !== "purged") return false;
  if (supersedes(row.revision, current.revision, input.method)) return false;
  return (
    input.method === "baseline" ||
    (input.method === "read" &&
      state.memberships.get(input.scope)?.members.get(row.id) === "member")
  );
}

function reduceRows(
  state: AccountState,
  input: Pick<
    Extract<AccountInput, { readonly kind: "rows" }>,
    "scope" | "via" | "method" | "rows"
  >,
  changed: Set<ReadKey>,
  directives?: RuntimeDirective[],
): AccountState {
  // One copy of the facts a reduction writes, never one per row.
  let draft: Map<FactKey, Fact<unknown>> | null = null;
  let memberships = state.memberships;
  for (const row of input.rows) {
    const key = factKey(row.family, row.id);
    const current = (draft ?? state.facts).get(key);
    if (current !== undefined && !admits(state, input, current, row)) continue;
    const spec = familySpec(row.family);
    const merge = spec.merge as ((held: unknown, pushed: unknown) => unknown) | undefined;
    const keepUnsaid = spec.keepUnsaid as
      | ((held: unknown, row: unknown, from: RowSource) => unknown)
      | undefined;
    const held = current?.content.kind === "value" ? current.content : null;
    const merged =
      merge !== undefined && input.method === "push" && held !== null
        ? merge(held.value, row.value)
        : row.value;
    const value =
      keepUnsaid === undefined
        ? merged
        : keepUnsaid(
            held?.value,
            merged,
            scopeListing(input.scope).detail?.member === true
              ? "own"
              : input.method === "push"
                ? "push"
                : "listing",
          );
    const label = (spec.labelOf as ((value: unknown) => string) | undefined)?.(value);
    const fact: Fact<unknown> = {
      ...(label === undefined ? {} : { label }),
      content: { kind: "value", value },
      revision: row.revision,
      // The family's owner, whichever path delivered it: HQ's relay of attention stays the Mate's.
      authority: spec.authority,
      via: input.via,
      method: input.method,
      scope: input.scope,
      // The owner delivering a value is its word that the viewer reads it; unverified stays so.
      access: current?.access === "unverified" ? "unverified" : "allowed",
      ...(row.producer === undefined ? {} : { producer: row.producer }),
    };
    // Zerops rows are plain DTOs. Other owners may hold runtime values such as Maps.
    if (
      spec.authority === "zerops" &&
      current !== undefined &&
      sameValue(current, { ...fact, method: current.method, via: current.via })
    )
      continue;
    draft ??= new Map(state.facts);
    // HQ or Zerops saying again what is held moves its revision alone: nobody reads the value
    // again, and an older answer arriving after it is still refused (`supersedes`).
    if (
      held !== null &&
      current !== undefined &&
      (spec.authority === "zerops" ||
        (current.revision.kind === "hq" && row.revision.kind === "hq")) &&
      sameValue(current, {
        ...fact,
        method: current.method,
        via: current.via,
        revision: current.revision,
      })
    ) {
      draft.set(key, { ...fact, content: held });
      continue;
    }
    draft.set(key, fact);
    const deletedMembers = spec.deletedMembers as
      | ((
          value: unknown,
        ) => { readonly family: Family; readonly ids: ReadonlyArray<string> } | undefined)
      | undefined;
    const deleted = deletedMembers?.(value);
    if (
      directives !== undefined &&
      deleted !== undefined &&
      (held === null || deletedMembers?.(held.value) === undefined)
    ) {
      const facts = draft;
      const standing = deleted.ids.filter(
        (id) => facts.get(factKey(deleted.family, id))?.content.kind === "value",
      );
      // The scope's first two parts name its link (`scopeOf`): the deleted family's scope there.
      const link = input.scope.split(":")[1];
      if (standing.length > 0 && link !== undefined)
        directives.push({
          kind: "verify-absence",
          key: scopeOf(familySpec(deleted.family), link),
          ids: standing,
        });
    }
    // Only a fresh owner answer restores an excluded entity, never a transport event or delta.
    if (current?.content.kind === "purged" || current?.content.kind === "deleted") {
      for (const [scope, membership] of memberships) {
        if (scopeSpec(scope).family !== row.family || !membership.excluded.has(row.id)) continue;
        const excluded = new Set(membership.excluded);
        excluded.delete(row.id);
        memberships = new Map(memberships).set(scope, { ...membership, excluded });
        changed.add(`members:${scope}`);
      }
    }
    changed.add(key);
  }
  return draft === null ? state : { ...state, facts: draft, memberships };
}

const EMPTY_MEMBERSHIP: Membership = {
  coverage: "unknown",
  members: new Map(),
  excluded: new Set(),
  baseline: null,
};

function reduceMembership(
  state: AccountState,
  scope: ScopeKey,
  delta: MembershipDelta,
  changed: Set<ReadKey>,
  directives: RuntimeDirective[],
): AccountState {
  const {
    spec: { family },
    leaving,
  } = scopeListing(scope);
  const membership = state.memberships.get(scope) ?? EMPTY_MEMBERSHIP;
  // While a baseline is read, a delta may be older or newer than its answer: replay it after.
  if (membership.baseline !== null)
    return withMembership(state, scope, {
      ...membership,
      baseline: { ...membership.baseline, staged: [...membership.baseline.staged, delta] },
    });
  const unresolved: string[] = [];
  let members: Map<string, MemberState> | null = null;
  const unsearched = without(membership.unsearched, delta.add);
  for (const id of delta.add) {
    const fact = factOf(state, family, id);
    if (fact === undefined || fact.content.kind === "purged") unresolved.push(id);
    if ((members ?? membership.members).get(id) === "member" || isFinalDeletion(family, fact))
      continue;
    members ??= new Map(membership.members);
    members.set(id, "member");
  }
  const removed = delta.remove.filter(
    (id) => !membership.excluded.has(id) && !isFinalDeletion(family, factOf(state, family, id)),
  );
  for (const id of removed) {
    if ((members ?? membership.members).get(id) === leaving) continue;
    members ??= new Map(membership.members);
    members.set(id, leaving);
  }
  if (unresolved.length > 0) directives.push({ kind: "resolve-rows", key: scope, ids: unresolved });
  if (leaving === "absent-unverified" && removed.length > 0)
    directives.push({ kind: "verify-absence", key: scope, ids: removed });
  const next = members ?? membership.members;
  const membershipChanged = [...delta.add, ...removed].some(
    (id) => next.get(id) !== membership.members.get(id),
  );
  if (!membershipChanged && unsearched === membership.unsearched) return state;
  changed.add(`members:${scope}`);
  return withMembership(state, scope, { ...membership, members: next, unsearched });
}

/** `ids` without `listed`: the same set if it held none of them. */
function without(ids: ReadonlySet<string> | undefined, listed: ReadonlyArray<string>) {
  if (ids === undefined || !listed.some((id) => ids.has(id))) return ids;
  const left = new Set(ids);
  for (const id of listed) left.delete(id);
  return left;
}

const withMembership = (
  state: AccountState,
  scope: ScopeKey,
  membership: Membership,
): AccountState => ({ ...state, memberships: new Map(state.memberships).set(scope, membership) });

function beginBaseline(state: AccountState, scope: ScopeKey, changed: Set<ReadKey>): AccountState {
  const prefix = `${scopeSpec(scope).family}:`;
  const membership = state.memberships.get(scope) ?? EMPTY_MEMBERSHIP;
  // A reader sees the whole read under way (`MembershipRead.reading`).
  if (membership.baseline === null) changed.add(`members:${scope}`);
  const knownAtBegin = new Set<string>();
  for (const [id, member] of membership.members) if (member === "member") knownAtBegin.add(id);
  // A fact the owner proved gone or withheld is no longer listed: its absence asks nothing again.
  for (const [key, fact] of state.facts)
    if (fact.scope === scope && fact.content.kind === "value" && key.startsWith(prefix))
      knownAtBegin.add(key.slice(prefix.length));
  return withMembership(state, scope, { ...membership, baseline: { knownAtBegin, staged: [] } });
}

/**
 * The baseline's members replace the scope's; what was known when it began and is missing from it
 * left the scope — which says nothing yet of deletion. Then the deltas staged meanwhile replay.
 */
function commitBaseline(
  state: AccountState,
  input: Extract<AccountInput, { readonly kind: "baseline-commit" }>,
  changed: Set<ReadKey>,
  directives: RuntimeDirective[],
): AccountState {
  const { scope } = input;
  const membership = state.memberships.get(scope) ?? EMPTY_MEMBERSHIP;
  // The plain read answers no search under way: what one staged is its own answer's to use.
  const answered = input.unsearched === true ? null : membership.baseline;
  const staged = answered?.staged ?? [];
  const knownAtBegin = answered?.knownAtBegin ?? new Set<string>();
  let next = reduceRows(state, { ...input, method: "baseline" }, changed, directives);
  // A plain read after the search's whole answer only adds to it.
  const searched = input.unsearched === true && membership.coverage === "complete";
  const coverage = input.partial === true && !searched ? "partial" : "complete";
  if (answered !== null) changed.add(`members:${scope}`);
  if (membership.coverage !== coverage) {
    changed.add(`coverage:${scope}`);
    changed.add(`members:${scope}`);
  }
  if (input.unanswered !== undefined || membership.unanswered !== undefined)
    changed.add(`coverage:${scope}`);
  next = withMembership(next, scope, {
    coverage,
    members: membership.members,
    unsearched: membership.unsearched,
    ...(input.unanswered === undefined ? {} : { unanswered: input.unanswered }),
    excluded: next.memberships.get(scope)?.excluded ?? membership.excluded,
    baseline: null,
  });
  const admitted = new Set(input.members);
  const membershipChanges = new Set<ReadKey>();
  next = reduceMembership(
    next,
    scope,
    {
      add: input.members,
      // A partial answer's absences say nothing: what it lacks has not left the scope.
      remove: coverage === "partial" ? [] : [...knownAtBegin].filter((id) => !admitted.has(id)),
    },
    membershipChanges,
    directives,
  );
  for (const delta of staged)
    next = reduceMembership(next, scope, delta, membershipChanges, directives);
  if (input.unsearched === true)
    next = withMembership(next, scope, {
      ...next.memberships.get(scope)!,
      baseline: membership.baseline,
      unsearched: new Set(
        input.members.filter(
          (id) => !membership.members.has(id) || membership.unsearched?.has(id) === true,
        ),
      ),
    });
  const { members, unsearched } = next.memberships.get(scope)!;
  if (unsearched !== membership.unsearched) changed.add(`members:${scope}`);
  if (
    membershipChanges.size > 0 &&
    (members.size !== membership.members.size ||
      [...members].some(([id, member]) => membership.members.get(id) !== member))
  )
    changed.add(`members:${scope}`);
  // The whole read taking over its reads ahead now says what they previewed: they answer for
  // nothing more (`takeOver`).
  return coverage === "complete" ? takeOver(next, scope, readsAheadOf(next, scope), changed) : next;
}

/** The scopes read ahead that a scope's whole read takes over (`aheadTakerOf`), holding anything. */
function readsAheadOf(state: AccountState, scope: ScopeKey): ReadonlyArray<ScopeKey> {
  if (!takesOverAhead(scope)) return [];
  // A set takes over what its owners' own listings would (`listsAllOf`).
  const ahead = (candidate: ScopeKey) => {
    const taker = candidate === scope ? null : aheadTakerOf(candidate);
    return taker !== null && (taker === scope || listsAllOf(scope, taker));
  };
  const scopes = new Set<ScopeKey>();
  for (const candidate of state.memberships.keys()) if (ahead(candidate)) scopes.add(candidate);
  for (const fact of state.facts.values()) if (ahead(fact.scope)) scopes.add(fact.scope);
  return [...scopes];
}

function verifyMembership(
  state: AccountState,
  { scope, id, word }: MembershipVerification,
  changed: Set<ReadKey>,
): AccountState {
  const membership = state.memberships.get(scope);
  if (word === "unknown" || membership?.members.get(id) !== "absent-unverified") return state;
  const members = new Map(membership.members);
  if (word === "member") members.set(id, "member");
  else members.delete(id);
  changed.add(`members:${scope}`);
  return withMembership(state, scope, { ...membership, members });
}

/** Keep the owner's exclusion in the family scope, while removing every listed membership. */
function unlist(state: AccountState, family: Family, id: string, changed: Set<ReadKey>) {
  const fact = state.facts.get(factKey(family, id));
  const ownScope = fact === undefined ? undefined : ownScopeOf(fact.scope);
  let memberships = state.memberships;
  const scopes = new Set(state.memberships.keys());
  if (ownScope !== undefined) scopes.add(ownScope);
  for (const scope of scopes) {
    const membership = state.memberships.get(scope) ?? EMPTY_MEMBERSHIP;
    if (scopeSpec(scope).family !== family || (scope !== ownScope && !membership.members.has(id)))
      continue;
    if (!membership.members.has(id) && membership.excluded.has(id)) continue;
    const members = new Map(membership.members);
    members.delete(id);
    const excluded = new Set(membership.excluded).add(id);
    memberships = new Map(memberships).set(scope, { ...membership, members, excluded });
    changed.add(`members:${scope}`);
  }
  return memberships;
}

function reduceEvidence(
  state: AccountState,
  input: Extract<AccountInput, { readonly kind: "proven-deletion" | "access" }>,
  changed: Set<ReadKey>,
): AccountState {
  const key = factKey(input.family, input.id);
  const current =
    state.facts.get(key) ??
    (input.scope === undefined || (input.kind === "access" && input.access !== "denied")
      ? undefined
      : ({
          content: { kind: "purged" },
          revision: { kind: "zerops", version: null },
          authority: familySpec(input.family).authority,
          via: "zerops-read",
          method: "read",
          scope: input.scope,
          access: "denied",
        } satisfies Fact<unknown>));
  if (current === undefined || isFinalDeletion(input.family, current)) return state;
  const fact: Fact<unknown> =
    input.kind === "proven-deletion"
      ? {
          ...current,
          content: { kind: "deleted", evidence: input.evidence },
          // A route preview can be forgotten when the catalogue answers. Its deletion cannot.
          scope:
            familySpec(input.family).zerops?.goneForGood === true
              ? ownScopeOf(current.scope)
              : current.scope,
        }
      : input.access === "denied"
        ? {
            ...current,
            content:
              input.removed === true ? { kind: "purged", removed: true } : { kind: "purged" },
            access: "denied",
          }
        : { ...current, access: input.access };
  changed.add(key);
  const unlisted = input.kind === "proven-deletion" || input.access === "denied";
  return {
    ...state,
    facts: new Map(state.facts).set(key, fact),
    memberships: unlisted ? unlist(state, input.family, input.id, changed) : state.memberships,
  };
}

/** Where a fact counts in one of its family's indexes now: its value and how its scope lists it. */
function indexKey(
  state: AccountState,
  family: Family,
  index: FamilyIndex<unknown>,
  id: string,
): string | null {
  const fact = state.facts.get(factKey(family, id));
  if (fact?.content.kind !== "value") return null;
  const listed = state.memberships.get(ownScopeOf(fact.scope))?.members.get(id);
  return index.keyOf(fact.content.value, listed);
}

/**
 * Each indexed family's index for the ids a reduction touched: moved out of the key it counted
 * under, into the one it counts under now. A deleted or withheld fact counts under none.
 */
function reindex(before: AccountState, after: AccountState, changed: Set<ReadKey>): AccountState {
  // One copy of the index map and of each moved set, never one per id.
  const drafts = new Map<string, Set<string>>();
  const draftOf = (key: string) => {
    let draft = drafts.get(key);
    if (draft === undefined) {
      draft = new Set(after.indexes.get(key));
      drafts.set(key, draft);
    }
    changed.add(`index:${key}`);
    return draft;
  };
  for (const spec of FAMILIES) {
    const indexes = (spec.indexes ?? []) as ReadonlyArray<FamilyIndex<unknown>>;
    if (indexes.length === 0) continue;
    for (const id of touched(spec.family, before, after, changed))
      for (const index of indexes) {
        const was = indexKey(before, spec.family, index, id);
        const is = indexKey(after, spec.family, index, id);
        if (was === is) continue;
        if (was !== null) draftOf(`${index.name}:${was}`).delete(id);
        if (is !== null) draftOf(`${index.name}:${is}`).add(id);
      }
  }
  if (drafts.size === 0) return after;
  const indexes = new Map(after.indexes);
  // An index no fact counts in is no entry: what an account let go of leaves none behind.
  for (const [key, draft] of drafts)
    if (draft.size === 0) indexes.delete(key);
    else indexes.set(key, draft);
  return { ...after, indexes };
}

/** The ids of `family` a reduction touched: their facts, or their place in one of its scopes. */
function touched(
  family: Family,
  before: AccountState,
  after: AccountState,
  changed: ReadonlySet<ReadKey>,
): ReadonlySet<string> {
  const ids = new Set<string>();
  for (const key of changed) {
    if (key.startsWith(`${family}:`)) ids.add(key.slice(family.length + 1));
    if (!key.startsWith("members:")) continue;
    const scope = key.slice("members:".length) as ScopeKey;
    if (scopeSpec(scope).family !== family) continue;
    const old = before.memberships.get(scope)?.members;
    for (const [id, member] of after.memberships.get(scope)?.members ?? [])
      if (old?.get(id) !== member) ids.add(id);
  }
  return ids;
}

/** Whether every scope a delivery names is still in the registration that delivered it. */
const current = (state: AccountState, scopes: ReadonlyArray<DeliveryScope>) =>
  scopes.every(({ scope, generation }) => streamOf(state, scope).generation === generation);

function reduceDelivery(
  state: AccountState,
  input: Extract<AccountInput, { readonly kind: "delivery" }>,
  changed: Set<ReadKey>,
): AccountState {
  let next = state;
  for (const { scope } of input.scopes) {
    const family = scopeSpec(scope).family;
    const rows = input.rows.filter((row) => row.family === family);
    if (rows.length === 0) continue;
    const before = next;
    next = reduceRows(
      next,
      { scope, via: input.via, method: input.reset ? "baseline" : "push", rows },
      changed,
    );
    const membership = next.memberships.get(scope) ?? EMPTY_MEMBERSHIP;
    let members: Map<string, MemberState> | null = null;
    for (const row of rows) {
      const key = factKey(family, row.id);
      const fact = next.facts.get(key);
      // Only an admitted owner value lists a record; rejected rows say nothing about membership.
      if (fact === before.facts.get(key) || fact?.content.kind !== "value") continue;
      if ((members ?? membership.members).get(row.id) === "member") continue;
      members ??= new Map(membership.members);
      members.set(row.id, "member");
    }
    if (members !== null) {
      changed.add(`members:${scope}`);
      next = withMembership(next, scope, { ...membership, members });
    }
  }
  if (input.partial === true)
    for (const { scope } of input.scopes) {
      const membership = next.memberships.get(scope) ?? EMPTY_MEMBERSHIP;
      if (membership.coverage === "partial") continue;
      changed.add(`coverage:${scope}`);
      changed.add(`members:${scope}`);
      next = withMembership(next, scope, { ...membership, coverage: "partial" });
    }
  for (const removal of input.removals)
    next = reduceEvidence(
      next,
      { kind: "access", family: removal.family, id: removal.id, access: "denied", removed: true },
      changed,
    );
  const owner = input.scopes[0]?.scope;
  if (input.hq !== undefined && owner !== undefined) {
    const { key, cursor } = input.hq;
    const earlier = next.hqDeliveries.get(key)?.cursor;
    if (earlier === undefined || BigInt(earlier) < BigInt(cursor)) {
      changed.add(`hq-delivery:${key}`);
      next = { ...next, hqDeliveries: new Map(next.hqDeliveries).set(key, { owner, cursor }) };
    }
  }
  return next;
}

function completeScopes(
  state: AccountState,
  scopes: ReadonlyArray<DeliveryScope>,
  changed: Set<ReadKey>,
): AccountState {
  let next = state;
  for (const { scope } of scopes) {
    const membership = next.memberships.get(scope) ?? EMPTY_MEMBERSHIP;
    if (membership.coverage === "complete") continue;
    changed.add(`coverage:${scope}`);
    changed.add(`members:${scope}`);
    next = withMembership(next, scope, { ...membership, coverage: "complete" });
  }
  return next;
}

/**
 * A whole read takes over its reads ahead: a fact it lists is its own, also where it kept the read
 * ahead's row as newer than its own; what it does not list is forgotten — unknown, never deleted.
 */
function takeOver(
  state: AccountState,
  scope: ScopeKey,
  aheads: ReadonlyArray<ScopeKey>,
  changed: Set<ReadKey>,
): AccountState {
  if (aheads.length === 0) return state;
  const taker = state.memberships.get(scope);
  const from = new Set(aheads);
  let facts: Map<FactKey, Fact<unknown>> | null = null;
  for (const [key, fact] of state.facts) {
    if (!from.has(fact.scope)) continue;
    const id = key.slice(key.indexOf(":") + 1);
    if (taker?.members.get(id) !== "member") continue;
    facts ??= new Map(state.facts);
    facts.set(key, { ...fact, scope });
    changed.add(key);
  }
  return forget(facts === null ? state : { ...state, facts }, aheads, changed);
}

function forget(
  state: AccountState,
  scopes: ReadonlyArray<ScopeKey>,
  changed: Set<ReadKey>,
): AccountState {
  const forgotten = new Set(scopes);
  let facts: Map<FactKey, Fact<unknown>> | null = null;
  for (const [key, fact] of state.facts) {
    if (!forgotten.has(fact.scope)) continue;
    facts ??= new Map(state.facts);
    facts.delete(key);
    changed.add(key);
  }
  let memberships: Map<ScopeKey, Membership> | null = null;
  for (const scope of scopes) {
    if (!state.memberships.has(scope)) continue;
    memberships ??= new Map(state.memberships);
    memberships.delete(scope);
    changed.add(`members:${scope}`);
    changed.add(`coverage:${scope}`);
  }
  let hqDeliveries: Map<string, HqDeliveryPosition> | null = null;
  for (const [key, { owner }] of state.hqDeliveries) {
    if (!forgotten.has(owner)) continue;
    hqDeliveries ??= new Map(state.hqDeliveries);
    hqDeliveries.delete(key);
    changed.add(`hq-delivery:${key}`);
  }
  if (facts === null && memberships === null && hqDeliveries === null) return state;
  return {
    ...state,
    facts: facts ?? state.facts,
    memberships: memberships ?? state.memberships,
    hqDeliveries: hqDeliveries ?? state.hqDeliveries,
  };
}

const withoutPrice = <T extends object>(task: T) => ({ ...task, spentUsd: null });

/** Navigation can outlive a membership. Keep the task and its duration on a return. */
export function withoutHqPrices(row: Row): Row | null {
  switch (row.family) {
    case "placement": {
      const mate = row.value.mate;
      if (mate?.task?.spentUsd === undefined) return row;
      const { spentUsd: _spent, ...task } = mate.task;
      return { ...row, value: { ...row.value, mate: { ...mate, task } } };
    }
    case "hqAppBoard": {
      const card = row.value.card;
      if (card === undefined) return row;
      return {
        ...row,
        value: {
          ...row.value,
          card: { ...card, tasks: card.tasks.map(withoutPrice) },
        },
      };
    }
    case "hqAppDetail":
      if (row.value.kind !== "repos") return row;
      return {
        ...row,
        value: {
          kind: "repos",
          value: row.value.value.map(
            ({ billedGiB: _quota, priceUsdPer30Days: _price, ...repo }) => repo,
          ),
        },
      };
    case "hqGitBrowse":
      return "priceUsdPer30Days" in row.value ? null : row;
    case "hqAppTasks":
      return { ...row, value: { ...row.value, tasks: row.value.tasks.map(withoutPrice) } };
    case "hqAppNamedTasks":
      return { ...row, value: { ...row.value, tasks: row.value.tasks.map(withoutPrice) } };
    case "hqTaskLimits":
    case "agentUsage":
    case "hqVoiceUsage":
      return null;
    default:
      return row;
  }
}

export function reduceAccount(state: AccountState, input: AccountInput): Reduction {
  const changed = new Set<ReadKey>();
  if (input.kind === "forget-hq-prices") {
    const facts = new Map(state.facts);
    const scopes = new Set<ScopeKey>();
    for (const [key, fact] of facts) {
      if (!fact.scope.startsWith(`hq:${input.orgId}:`) || fact.content.kind !== "value") continue;
      const family = scopeSpec(fact.scope).family;
      const row = withoutHqPrices({
        family,
        id: key.slice(family.length + 1),
        value: fact.content.value,
        revision: fact.revision,
      } as Row);
      if (row === null) scopes.add(fact.scope);
      else if (row.value !== fact.content.value) {
        facts.set(key, { ...fact, content: { kind: "value", value: row.value } });
        changed.add(key);
      }
    }
    const next = forget({ ...state, facts }, [...scopes], changed);
    return { state: reindex(state, next, changed), changed, directives: [] };
  }
  if (input.kind === "forget") {
    const next = forget(state, input.scopes, changed);
    return { state: reindex(state, next, changed), changed, directives: [] };
  }
  if (input.kind === "release") {
    const streams = new Map(state.streams);
    for (const scope of input.scopes) {
      const released = transition(
        streamOf(state, scope),
        { kind: "demand", demanded: false },
        input.now,
      );
      streams.set(scope, released.state);
      changed.add(`stream:${scope}`);
    }
    const paused = { ...state, streams };
    const next = forget(paused, input.scopes.filter(forgottenOnRelease), changed);
    return { state: reindex(paused, next, changed), changed, directives: [] };
  }
  if (input.kind === "stream") {
    const { state: stream, directives } = transition(
      streamOf(state, input.key),
      input.event,
      input.now,
    );
    changed.add(`stream:${input.key}`);
    return {
      state: { ...state, streams: new Map(state.streams).set(input.key, stream) },
      changed,
      directives: directives.map((directive) => ({ ...directive, key: input.key })),
    };
  }
  if (isOperationInput(input)) {
    const requestId = requestIdOf(input);
    const current = state.operations.get(requestId);
    const next = reduceOperation(current, input);
    if (next === current || next === undefined) return { state, changed, directives: [] };
    changed.add(`operation:${requestId}`);
    let indexes = state.indexes;
    // Each project's operations by kind, in the order recorded (`projectOperationsKey`).
    if (current === undefined && "projectId" in next.intent && "orgId" in next.intent) {
      const { kind, orgId, projectId } = next.intent;
      if (typeof projectId === "string" && typeof orgId === "string") {
        const key = `operations:${projectOperationsKey(kind, orgId, projectId)}`;
        indexes = new Map(indexes).set(key, new Set([...(indexes.get(key) ?? []), requestId]));
        changed.add(`index:${key}`);
      }
    }
    // A conversation's words sent from here, so its turns are known as this window's own.
    if (
      current === undefined &&
      (next.intent.kind === "mate-engine-send" || next.intent.kind === "mate-engine-steer")
    ) {
      const key = `operations:${sentWordsKey(next.intent.environmentId, next.intent.conversationId)}`;
      indexes = new Map(indexes).set(key, new Set([...(indexes.get(key) ?? []), requestId]));
      changed.add(`index:${key}`);
    }
    return {
      state: { ...state, operations: new Map(state.operations).set(requestId, next), indexes },
      changed,
      directives: [],
    };
  }
  if (input.kind === "held-press") {
    const { requestId, press } = input;
    const before = state.heldPresses.get(requestId);
    if (sameValue(before ?? null, press)) return { state, changed, directives: [] };
    const heldPresses = new Map(state.heldPresses);
    if (press === null) heldPresses.delete(requestId);
    else heldPresses.set(requestId, press);
    for (const held of [before, press]) {
      const key = held == null ? null : heldPressFact(held);
      if (key !== null) changed.add(key);
    }
    return { state: { ...state, heldPresses }, changed, directives: [] };
  }
  if (input.kind === "delivery" || input.kind === "hq-ready") {
    if (!current(state, input.scopes)) return { state, changed, directives: [] };
    const next =
      input.kind === "delivery"
        ? reduceDelivery(state, input, changed)
        : completeScopes(state, input.scopes, changed);
    return { state: reindex(state, next, changed), changed, directives: [] };
  }
  // A superseded attempt's input is late: its scope already re-registered.
  if ("generation" in input && input.generation !== streamOf(state, input.scope).generation)
    return { state, changed, directives: [] };
  const directives: RuntimeDirective[] = [];
  const next =
    input.kind === "proven-deletion" || input.kind === "access"
      ? reduceEvidence(state, input, changed)
      : input.kind === "baseline-begin"
        ? beginBaseline(state, input.scope, changed)
        : input.kind === "baseline-commit"
          ? commitBaseline(state, input, changed, directives)
          : input.kind === "membership"
            ? reduceMembership(state, input.scope, input.delta, changed, directives)
            : input.kind === "membership-checked"
              ? verifyMembership(state, input, changed)
              : reduceRows(state, input, changed, directives);
  return { state: reindex(state, next, changed), changed, directives };
}

/** A fact as the store holds it: for the store's reads and for tests, never for components. */
export const factOf = (state: AccountState, family: Family, id: string) =>
  state.facts.get(factKey(family, id));

/** An owner's final deletion ends this id for the lifetime of the account store. */
export const isFinalDeletion = (family: Family, fact: Fact<unknown> | undefined): boolean =>
  fact?.content.kind === "deleted" && familySpec(family).zerops?.goneForGood === true;

/** The ids an index counts under a key; empty when none does. */
export const indexOf = (state: AccountState, name: string, key: string): ReadonlySet<string> =>
  state.indexes.get(`${name}:${key}`) ?? EMPTY_IDS;

const EMPTY_IDS: ReadonlySet<string> = new Set();
