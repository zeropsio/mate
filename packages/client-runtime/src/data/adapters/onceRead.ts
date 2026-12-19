/**
 * One browser-side read per account store and id, taken once while something demands it and never
 * again (a family whose scope is `mode: "once"`, `released: "kept"`): its answer lands as one
 * baseline row, any failure as a transient fault with the caller's words. Holders share the read;
 * the last release aborts it.
 */
import type { Family, ScopeKey } from "../model.ts";
import { streamOf, type Row } from "../reducer.ts";
import { readsOfState, type AccountStore } from "../store.ts";
import { STREAM_POLICY } from "../streamMachine.ts";

const demands = new WeakMap<AccountStore, Map<string, { holders: number; release: () => void }>>();

export function demandOnceRead({
  store,
  family,
  id,
  scope,
  failure,
  read,
}: {
  readonly store: AccountStore;
  readonly family: Family;
  readonly id: string;
  readonly scope: ScopeKey;
  /** The fault's words when the read fails or answers nothing usable. */
  readonly failure: string;
  /** The row the read answers; it rejects when there is no answer. */
  readonly read: (signal: AbortSignal) => Promise<Row>;
}): () => void {
  let held = demands.get(store);
  if (held === undefined) {
    held = new Map();
    demands.set(store, held);
  }
  const key = JSON.stringify([family, id]);
  let entry = held.get(key);
  if (entry === undefined) {
    const controller = new AbortController();
    const signal = AbortSignal.any([
      controller.signal,
      AbortSignal.timeout(STREAM_POLICY.baselineTimeoutMs),
    ]);
    store.dispatch({
      kind: "stream",
      key: scope,
      now: 0,
      event: { kind: "demand", demanded: true },
    });
    const prior = streamOf(store.state(), scope);
    if (
      readsOfState(store.state()).fact(family, id).kind !== "known" &&
      prior.phase !== "refused" &&
      prior.fault === null
    ) {
      store.dispatch({ kind: "stream", key: scope, now: 0, event: { kind: "attempt" } });
      store.dispatch({ kind: "stream", key: scope, now: 0, event: { kind: "handshake" } });
      const generation = streamOf(store.state(), scope).generation;
      void read(signal)
        .then((row) => {
          if (signal.aborted || streamOf(store.state(), scope).generation !== generation) return;
          store.dispatch({ kind: "baseline-begin", scope, generation });
          store.dispatch({
            kind: "baseline-commit",
            scope,
            generation,
            via: "zerops-read",
            members: [id],
            rows: [row],
          });
          store.dispatch({
            kind: "stream",
            key: scope,
            now: 0,
            event: { kind: "baseline-committed" },
          });
        })
        .catch(() => {
          if (controller.signal.aborted || streamOf(store.state(), scope).generation !== generation)
            return;
          store.dispatch({
            kind: "stream",
            key: scope,
            now: 0,
            event: {
              kind: "fault",
              jitter: 0,
              fault: { outcome: "transient", message: failure },
            },
          });
        });
    }
    entry = {
      holders: 0,
      release: () => {
        controller.abort();
        store.dispatch({ kind: "release", scopes: [scope], now: 0 });
      },
    };
    held.set(key, entry);
  }
  entry.holders++;
  const captured = entry;
  let released = false;
  return () => {
    if (released) return;
    released = true;
    if (--captured.holders === 0) {
      captured.release();
      held.delete(key);
    }
  };
}
