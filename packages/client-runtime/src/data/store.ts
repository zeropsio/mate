/**
 * The account's store: its state behind the one reducer, and keyed publication.
 * Every read key — a fact, a scope's membership, a project's running work, a stream — has its own
 * atom, created on first read; a reduction sets only the atoms of the keys it changed, inside one
 * `Atom.batch`, and a burst of them (`gather`) the keys they changed together. A reader never gets a raw record or a writable atom: facts arrive as
 * {@link PublicRead}, withheld payloads never leave.
 *
 * `dispatch` is the adapters' door, never a component's. Its one clock of its own is a stream's
 * grace (`STREAM_POLICY.reconnectGraceMs`), held or first trying: run out, it tells that stream so.
 *
 * @module data/store
 */
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import { Atom, type AtomRegistry } from "effect/reactivity";

import type { DetailDemand } from "./demand.ts";
import { familySpec } from "./families/index.ts";
import { withHeldPresses } from "./heldPresses.ts";
import {
  emptyAccount,
  factKey,
  type AccountState,
  type Coverage,
  type Fact,
  type FactKey,
  type Family,
  type FamilyValues,
  type LinkKey,
  type OperationRecord,
  type PublicRead,
  type ReadKey,
  type ScopeKey,
  type StreamKey,
} from "./model.ts";
import { reduceAccount, streamOf, type AccountInput, type RuntimeDirective } from "./reducer.ts";
import { graceSince, STREAM_POLICY, streamTrouble, type StreamState } from "./streamMachine.ts";

/** A stream's fields a reader may follow alone, so that its other steps do not re-derive it. */
type StreamField = "phase" | "demanded" | "fault";

/** A scope's membership as a reader sees it: listed ids, unproven departures and owner-proven exclusions. */
interface MembershipRead {
  readonly coverage: Coverage;
  readonly ids: ReadonlyArray<string>;
  readonly unverified: ReadonlyArray<string>;
  /** Those of `ids` and `unverified` that no search has named yet. */
  readonly unsearched: ReadonlyArray<string>;
  readonly excluded: ReadonlyArray<string>;
  /** A whole read of the scope is under way: what it lists is not said yet. */
  readonly reading: boolean;
}

/** Everything a projection may read: keyed, filtered by access, never a whole table. */
export interface ProjectionReads {
  readonly fact: <F extends Family>(family: F, id: string) => PublicRead<FamilyValues[F]>;
  readonly members: (scope: ScopeKey) => MembershipRead;
  /** Whether a scope ever committed a baseline: what earns an empty answer. */
  readonly coverage: (scope: ScopeKey) => Coverage;
  /** The ids a family index counts under a key: `index("running", projectId)`. */
  readonly index: (name: string, key: string) => ReadonlySet<string>;
  /**
   * The whole stream: its reader derives again on every step of it (a hold, an attempt, a
   * handshake, a reconnect). When the answer needs one field, read that field alone below.
   */
  readonly stream: (key: StreamKey) => StreamState;
  /** The stream's phase alone: its other steps do not reach the reader. */
  readonly phase: (key: StreamKey) => StreamState["phase"];
  /**
   * Whether a reader holds the stream now. A hold or a release is not a change of data: a
   * projection reads this, never `stream(key).demanded`, so that a hold reaches it once.
   */
  readonly demanded: (key: StreamKey) => boolean;
  /** The stream's fault alone. */
  readonly fault: (key: StreamKey) => StreamState["fault"];
  readonly operation: (requestId: string) => OperationRecord | undefined;
  /** The commit cursor of HQ's last delivery of one scope (`hqDeliveryKey`), while one is held. */
  readonly delivery: (key: string) => string | undefined;
  /**
   * A complete scope of a set listing — `<prefix>:<owner>,<owner>…`, several owners read as one
   * listing — that names this owner, or `null`: what reads them together covers each of them.
   */
  readonly covering: (prefix: string, ownerId: string) => ScopeKey | null;
  /**
   * The link's scopes a reader holds whose reads failed at least twice in a row, past their grace
   * (`streamTrouble`), whichever they are: what says a source answers nothing it is asked.
   */
  readonly unanswered: (link: LinkKey) => ReadonlyArray<ScopeKey>;
  /**
   * Another projection's answer for a key, as the account holds it: derived once for every reader
   * of that key, and again only when what it reads changes. A projection built from others reads
   * them here, never through their `derive`, so that a change of one item re-derives that item's
   * answer and what reads it, not every item beside it.
   */
  readonly derived: <Key, Value>(projection: Projection<Key, Value>, key: Key) => Value;
}

export interface Projection<Key, Value> {
  readonly name: string;
  readonly derive: (read: ProjectionReads, key: Key) => Value;
  readonly equals: (left: Value, right: Value) => boolean;
  /** The key's identity, for one atom per projection and key. */
  readonly keyOf: (key: Key) => string;
  /**
   * The details its answer reads that nothing reads until a reader holds them, named from what it
   * reads now (a version it awaits): a reader holds them for as long as it draws the answer
   * (`useProjection`), following them as they change. None for an answer on navigation.
   */
  readonly demand?: (read: ProjectionReads, key: Key) => ReadonlyArray<DetailDemand>;
}

const sameDemands = (left: ReadonlyArray<DetailDemand>, right: ReadonlyArray<DetailDemand>) =>
  left.length === right.length && JSON.stringify(left) === JSON.stringify(right);
const demandProjections = new WeakMap<object, Projection<never, ReadonlyArray<DetailDemand>>>();
const NO_DEMANDS: ReadonlyArray<DetailDemand> = [];

/**
 * A projection's demand as a projection of its own: what a holder holds now for a key,
 * recomputed only when a read it named it from changes.
 */
export function demandOf<Key, Value>(
  projection: Projection<Key, Value>,
): Projection<Key, ReadonlyArray<DetailDemand>> {
  const held = demandProjections.get(projection) as
    | Projection<Key, ReadonlyArray<DetailDemand>>
    | undefined;
  if (held !== undefined) return held;
  const { demand } = projection;
  const made: Projection<Key, ReadonlyArray<DetailDemand>> = {
    name: `${projection.name}:demand`,
    keyOf: projection.keyOf,
    derive: (read, key) => (demand === undefined ? NO_DEMANDS : demand(read, key)),
    equals: sameDemands,
  };
  demandProjections.set(projection, made as Projection<never, ReadonlyArray<DetailDemand>>);
  return made;
}

interface AccountData {
  readonly fact: <F extends Family>(
    family: F,
    id: string,
  ) => Atom.Atom<PublicRead<FamilyValues[F]>>;
  readonly stream: (key: StreamKey) => Atom.Atom<StreamState>;
  /** One atom per projection and key; it reads, and so recomputes on, only the keys it touched. */
  readonly project: <Key, Value>(projection: Projection<Key, Value>, key: Key) => Atom.Atom<Value>;
}

export interface AccountStore {
  readonly data: AccountData;
  /** The adapters' one entry: reduces, publishes the changed keys, returns the runtime's work. */
  readonly dispatch: (input: AccountInput) => ReadonlyArray<RuntimeDirective>;
  /**
   * Takes a burst of input in as one publication: from here to the returned settle (or the end of
   * this turn of the event loop, whichever comes first) every reduction still lands in `state` at
   * once, and the keys they changed are published together, with one call of each listener. A
   * source that delivers many frames in one turn (HQ answering every Mate's scope, a Mate
   * adapter's write per project) rebuilds each projection once, not once per frame. A burst
   * within a burst joins it; its settle ends both. A listener hears the burst as one change, its
   * end state: every listener reads the state as it stands when called and counts no step it
   * passed, so a stream left and held again inside a burst is, to it, held. Gather one drain of
   * one socket, one flush, the releases of one turn — never a stretch a source's answer to our own
   * ask could arrive in.
   */
  readonly gather: () => () => void;
  readonly state: () => AccountState;
  /**
   * Hears every publication, after its keys are published — a reduction's own, or a gathered
   * burst's (`gather`), once, at its end: for the runtime's own holds, not for UI.
   * A listener reacts to a change of what it follows, by that thing's own identity or value: a
   * read is a new object on every call, and a listener that dispatches on one calls itself.
   */
  readonly subscribe: (listener: () => void) => () => void;
  /**
   * Hears each delivery of a fact held already, also one that says again what is held, which no
   * publication carries: for a read whose owner announces its changes by delivering this fact.
   */
  readonly delivered: (family: Family, id: string, hear: () => void) => () => void;
  /** Hears a projection's value now and at each change of it: for the runtime, not for UI. */
  readonly follow: <Key, Value>(
    projection: Projection<Key, Value>,
    key: Key,
    hear: (value: Value) => void,
  ) => () => void;
  /** Releases resources owned by this account, independently of mounted readers. */
  readonly onClose: (listener: () => void) => () => void;
  /**
   * Ends the store with its account: from now on nothing is reduced or published, so the
   * account's registry may be disposed while late input (an interrupted link's last events, a
   * screen's release) still arrives.
   */
  readonly close: () => void;
}

const EMPTY_IDS: ReadonlySet<string> = new Set();

function publicRead<T>(fact: Fact<T> | undefined, family?: Family): PublicRead<T> {
  if (fact === undefined) return { kind: "unknown" };
  switch (fact.content.kind) {
    case "deleted":
      return {
        kind: "deleted",
        evidence: fact.content.evidence,
        ...(fact.label === undefined ? {} : { label: fact.label }),
      };
    case "purged":
      return {
        kind: "withheld",
        reason: fact.content.removed === true ? "removed" : "denied",
        ...(fact.label === undefined ? {} : { label: fact.label }),
      };
    case "value":
      if (
        fact.access === "denied" ||
        (fact.access === "unverified" &&
          (family === undefined || familySpec(family).retainUnverified !== true))
      ) {
        return {
          kind: "withheld",
          reason: fact.access,
          ...(fact.label === undefined ? {} : { label: fact.label }),
        };
      }
      return {
        kind: "known",
        value: fact.content.value,
        revision: fact.revision,
        scope: fact.scope,
        ...(fact.producer === undefined ? {} : { producer: fact.producer }),
      };
  }
}

const told = new WeakMap<object, { readonly value: unknown; readonly fact: Fact<unknown> }>();

/** A fact as every reader gets it: the presses of this window whose answer was lost laid over it. */
function factAt(state: AccountState, key: FactKey): Fact<unknown> | undefined {
  const fact = state.facts.get(key);
  if (fact?.content.kind !== "value") return fact;
  const value = withHeldPresses(state, key, fact.content.value);
  if (value === fact.content.value) return fact;
  const kept = told.get(fact);
  if (kept !== undefined && kept.value === value) return kept.fact;
  const made = { ...fact, content: { ...fact.content, value } };
  told.set(fact, { value, fact: made });
  return made;
}

/** The value a read key holds in `state`. */
function valueOf(state: AccountState, key: ReadKey): unknown {
  const at = key.indexOf(":");
  const head = key.slice(0, at);
  const rest = key.slice(at + 1);
  switch (head) {
    case "stream":
      return streamOf(state, rest as StreamKey);
    case "members": {
      const membership = state.memberships.get(rest as ScopeKey);
      const ids: string[] = [];
      const unverified: string[] = [];
      for (const [id, member] of membership?.members ?? []) {
        if (member === "member") ids.push(id);
        if (member === "absent-unverified") unverified.push(id);
      }
      return {
        coverage: membership?.coverage ?? "unknown",
        ids,
        unverified,
        unsearched: [...(membership?.unsearched ?? [])],
        excluded: [...(membership?.excluded ?? [])],
        reading: membership?.baseline != null,
      } satisfies MembershipRead;
    }
    case "coverage":
      return state.memberships.get(rest as ScopeKey)?.coverage ?? "unknown";
    case "index":
      return state.indexes.get(rest) ?? EMPTY_IDS;
    case "operation":
      return state.operations.get(rest);
    case "hq-delivery":
      return state.hqDeliveries.get(rest)?.cursor;
    case "covering":
      return coveringScope(state, rest);
    case "unanswered":
      return unansweredScopes(state, rest as LinkKey);
    default:
      return publicRead(factAt(state, key as FactKey), head as Family);
  }
}

/**
 * The complete set scope under `<prefix>|<owner>`'s prefix whose owners name the owner and
 * whose read listed it; of several, one demanded now before one let go, which nothing keeps current, then the first by
 * key, so every reader reads the same one.
 */
function coveringScope(state: AccountState, key: string): ScopeKey | null {
  const bar = key.lastIndexOf("|");
  const prefix = `${key.slice(0, bar)}:`;
  const owner = key.slice(bar + 1);
  let found: ScopeKey | null = null;
  const demanded = (scope: ScopeKey) => state.streams.get(scope)?.demanded === true;
  for (const [scope, membership] of state.memberships) {
    if (membership.coverage !== "complete" || !scope.startsWith(prefix)) continue;
    if (!scope.slice(prefix.length).split(",").includes(owner)) continue;
    if (membership.unanswered?.has(owner)) continue;
    if (found === null || (demanded(scope) === demanded(found) ? scope < found : demanded(scope)))
      found = scope;
  }
  return found;
}

const NO_SCOPES: ReadonlyArray<ScopeKey> = [];

function unansweredScopes(state: AccountState, link: LinkKey): ReadonlyArray<ScopeKey> {
  let found: ScopeKey[] | null = null;
  for (const [key, stream] of state.streams)
    if (
      stream.failures >= 2 &&
      stream.demanded &&
      stream.parent === link &&
      streamTrouble(stream) === "retrying"
    )
      (found ??= []).push(key as ScopeKey);
  return found ?? NO_SCOPES;
}

/** Whether a changed scope's coverage or stream can change what a `covering:` read answers. */
function coveringChanged(changed: ReadonlySet<ReadKey>, coveringKey: string): boolean {
  const prefix = `${coveringKey.slice("covering:".length, coveringKey.lastIndexOf("|"))}:`;
  for (const key of changed)
    if (key.startsWith(`coverage:${prefix}`) || key.startsWith(`stream:${prefix}`)) return true;
  return false;
}

/** Whether a stream of an `unanswered:` read's link moved. */
function unansweredChanged(changed: ReadonlySet<ReadKey>, unansweredKey: string): boolean {
  const prefix = `stream:${unansweredKey.slice("unanswered:".length)}:`;
  for (const key of changed) if (key.startsWith(prefix)) return true;
  return false;
}

/** Reads straight from a state: what a projection gets in a test, and inside its atom. */
function readsOf(
  read: <T>(key: ReadKey) => T,
  field: <F extends StreamField>(key: StreamKey, name: F) => StreamState[F] = (key, name) =>
    read<StreamState>(`stream:${key}`)[name],
  derived?: <Key, Value>(projection: Projection<Key, Value>, key: Key) => Value,
): ProjectionReads {
  const reads: ProjectionReads = {
    fact: (family, id) => read(`${family}:${id}`),
    members: (scope) => read(`members:${scope}`),
    coverage: (scope) => read(`coverage:${scope}`),
    index: (name, key) => read(`index:${name}:${key}`),
    stream: (key) => read(`stream:${key}`),
    phase: (key) => field(key, "phase"),
    demanded: (key) => field(key, "demanded"),
    fault: (key) => field(key, "fault"),
    operation: (requestId) => read(`operation:${requestId}`),
    delivery: (key) => read(`hq-delivery:${key}`),
    covering: (prefix, ownerId) => read(`covering:${prefix}|${ownerId}`),
    unanswered: (link) => read(`unanswered:${link}`),
    derived: derived ?? ((projection, key) => projection.derive(reads, key)),
  };
  return reads;
}

export const readsOfState = (state: AccountState): ProjectionReads =>
  readsOf(<T>(key: ReadKey) => valueOf(state, key) as T);

/**
 * The state's own entry a read key answers from: the reducer replaces an entry it changes and
 * keeps every other, so the same entry is the same answer. A `covering:` read looks at every
 * scope, so its entry is the whole membership map; an `unanswered:` read's is every stream.
 */
function entryOf(state: AccountState, key: ReadKey): unknown {
  const at = key.indexOf(":");
  const head = key.slice(0, at);
  const rest = key.slice(at + 1);
  switch (head) {
    case "stream":
      return state.streams.get(rest as StreamKey);
    case "members":
    case "coverage":
      return state.memberships.get(rest as ScopeKey);
    case "index":
      return state.indexes.get(rest);
    case "operation":
      return state.operations.get(rest);
    case "hq-delivery":
      return state.hqDeliveries.get(rest);
    case "covering":
      return state.memberships;
    case "unanswered":
      return state.streams;
    default:
      return factAt(state, key as FactKey);
  }
}

/**
 * A derivation a store listener runs over the state as it stands, run again only when an entry it
 * read last time changed: a listener hears every publication, and most move nothing it reads. The
 * same answer comes back as the same object.
 */
export function derivedOverState<T>(
  derive: (read: ProjectionReads) => T,
): (state: AccountState) => T {
  let last: { readonly entries: ReadonlyMap<ReadKey, unknown>; readonly value: T } | null = null;
  return (state) => {
    if (last !== null) {
      let same = true;
      for (const [key, entry] of last.entries)
        if (entryOf(state, key) !== entry) {
          same = false;
          break;
        }
      if (same) return last.value;
    }
    const entries = new Map<ReadKey, unknown>();
    const value = derive(
      readsOf(<V>(key: ReadKey) => {
        if (!entries.has(key)) entries.set(key, entryOf(state, key));
        return valueOf(state, key) as V;
      }),
    );
    last = { entries, value };
    return value;
  };
}

export function makeAccountStore(registry: AtomRegistry.AtomRegistry): AccountStore {
  let state = emptyAccount;
  const listeners = new Set<() => void>();
  const finalizers = new Set<() => void>();
  const deliveries = new Set<{ readonly key: FactKey; readonly hear: () => void }>();
  const cells = new Map<ReadKey, Atom.Writable<unknown>>();
  /** The `covering:` cells, answered again when a scope under their prefix changes coverage. */
  const coveringCells = new Set<ReadKey>();
  /** The `unanswered:` cells, answered again when a stream of their link moves. */
  const unansweredCells = new Set<ReadKey>();
  const cell = <T>(key: ReadKey): Atom.Writable<T> => {
    let atom = cells.get(key);
    if (atom === undefined) {
      // Read from the state as it is, never seeded: a seed would hold the first payload for good.
      atom = Atom.keepAlive(
        Atom.writable(
          () => valueOf(state, key),
          (self, value: unknown) => self.setSelf(value),
        ),
      );
      cells.set(key, atom);
      if (key.startsWith("covering:")) coveringCells.add(key);
      if (key.startsWith("unanswered:")) unansweredCells.add(key);
    }
    return atom as Atom.Writable<T>;
  };
  /** One atom per stream field read alone: it passes on a change of that field only. */
  const fields = new Map<string, Atom.Atom<unknown>>();
  const fieldOf = <F extends StreamField>(key: StreamKey, name: F): Atom.Atom<StreamState[F]> => {
    const id = `${name}:${key}`;
    let atom = fields.get(id);
    if (atom === undefined) {
      atom = Atom.make((get) => get(cell<StreamState>(`stream:${key}`))[name]);
      fields.set(id, atom);
    }
    return atom as Atom.Atom<StreamState[F]>;
  };
  let closed = false;
  /** Each stream's grace, running: it ends the hold of the loss, or the patience of the first try, it was set for. */
  const graces = new Map<StreamKey, Fiber.Fiber<void>>();
  const endGrace = (key: StreamKey) => {
    const grace = graces.get(key);
    if (grace === undefined) return;
    graces.delete(key);
    Effect.runFork(Fiber.interrupt(grace));
  };
  const keepGrace = (key: StreamKey, before: StreamState, after: StreamState, now: number) => {
    const since = graceSince(after);
    if (since !== undefined && since === graceSince(before)) return;
    endGrace(key);
    if (since === undefined) return;
    graces.set(
      key,
      Effect.runFork(
        Effect.sleep(STREAM_POLICY.reconnectGraceMs).pipe(
          Effect.andThen(
            Effect.sync(() => {
              graces.delete(key);
              dispatch({
                kind: "stream",
                key,
                now: now + STREAM_POLICY.reconnectGraceMs,
                event: { kind: "grace-over", since },
              });
            }),
          ),
        ),
      ),
    );
  };
  const publish = (changed: ReadonlySet<ReadKey>) => {
    if (changed.size === 0) return;
    Atom.batch(() => {
      for (const key of changed) {
        const atom = cells.get(key);
        if (atom !== undefined) registry.set(atom, valueOf(state, key));
      }
      for (const key of coveringCells)
        if (coveringChanged(changed, key)) registry.set(cells.get(key)!, valueOf(state, key));
      for (const key of unansweredCells)
        if (unansweredChanged(changed, key)) registry.set(cells.get(key)!, valueOf(state, key));
    });
    for (const listener of [...listeners]) listener();
  };
  /** The keys a burst changed so far, while one is gathered. */
  let gathered: Set<ReadKey> | null = null;
  const settle = () => {
    const changed = gathered;
    if (changed === null) return;
    gathered = null;
    if (!closed) publish(changed);
  };
  const gather = () => {
    if (gathered === null && !closed) {
      gathered = new Set();
      // A burst never outlives its turn: a reader that runs later reads what was published.
      queueMicrotask(settle);
    }
    return settle;
  };
  const dispatch = (input: AccountInput): ReadonlyArray<RuntimeDirective> => {
    if (closed) return [];
    const before = input.kind === "stream" ? streamOf(state, input.key) : null;
    const { facts } = state;
    const reduction = reduceAccount(state, input);
    state = reduction.state;
    if (input.kind === "stream" && before !== null)
      keepGrace(input.key, before, streamOf(state, input.key), input.now);
    if (gathered === null) publish(reduction.changed);
    else for (const key of reduction.changed) gathered.add(key);
    const { facts: held } = reduction.state;
    if (held !== facts)
      for (const { key, hear } of [...deliveries]) {
        const last = facts.get(key);
        if (last !== undefined && held.get(key)?.revision !== last.revision) hear();
      }
    return reduction.directives;
  };
  const projected = new WeakMap<Projection<never, unknown>, Map<string, Atom.Atom<unknown>>>();
  const project = <Key, Value>(projection: Projection<Key, Value>, key: Key): Atom.Atom<Value> => {
    let byKey = projected.get(projection as Projection<never, unknown>);
    if (byKey === undefined) {
      byKey = new Map();
      projected.set(projection as Projection<never, unknown>, byKey);
    }
    const id = projection.keyOf(key);
    let atom = byKey.get(id);
    if (atom === undefined) {
      atom = Atom.make((get) =>
        projection.derive(
          readsOf(
            <T>(readKey: ReadKey) => get(cell<T>(readKey)),
            (stream, name) => get(fieldOf(stream, name)),
            (inner, innerKey) => get(project(inner, innerKey)),
          ),
          key,
        ),
      ).pipe(Atom.withEquality(projection.equals)) as Atom.Atom<unknown>;
      byKey.set(id, atom);
    }
    return atom as Atom.Atom<Value>;
  };
  return {
    state: () => state,
    data: {
      fact: (family, id) => cell(`${family}:${id}`),
      stream: (key) => cell(`stream:${key}`),
      project,
    },
    dispatch,
    gather,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => void listeners.delete(listener);
    },
    delivered: (family, id, hear) => {
      const delivery = { key: factKey(family, id), hear };
      deliveries.add(delivery);
      return () => void deliveries.delete(delivery);
    },
    follow: (projection, key, hear) =>
      registry.subscribe(project(projection, key), hear, { immediate: true }),
    onClose: (listener) => {
      if (closed) {
        listener();
        return () => {};
      }
      finalizers.add(listener);
      return () => void finalizers.delete(listener);
    },
    close: () => {
      if (closed) return;
      closed = true;
      for (const key of graces.keys()) endGrace(key);
      for (const finalizer of finalizers) finalizer();
      finalizers.clear();
      listeners.clear();
      deliveries.clear();
    },
  };
}
