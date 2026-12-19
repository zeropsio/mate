import * as Effect from "effect/Effect";
import * as Semaphore from "effect/Semaphore";

export interface KeyedLock<Key> {
  /** Runs `effect` once no other holder of `key` is running. Queued waiters go first-in, first-out. */
  readonly withLock: <A, E, R>(key: Key, effect: Effect.Effect<A, E, R>) => Effect.Effect<A, E, R>;
  /** The keys someone holds or waits on right now. */
  readonly activeKeys: Effect.Effect<ReadonlyArray<Key>>;
}

interface LockEntry {
  readonly semaphore: Semaphore.Semaphore;
  readonly users: number;
}

/**
 * Mutual exclusion per key. A key's lock exists only while someone holds or
 * waits on it, so locks for keys that come and go never accumulate. Not
 * reentrant: taking a key while already holding it deadlocks.
 *
 * Keys compare like `Map` keys (by value for strings and numbers). The lock is
 * not tied to a scope, so it keeps working for as long as anyone references it.
 */
export const make = <Key>(): Effect.Effect<KeyedLock<Key>> =>
  Effect.sync(() => {
    // Each change runs in one synchronous step, so no other fiber sees it half done.
    const locks = new Map<Key, LockEntry>();

    const acquire = (key: Key) =>
      Effect.flatMap(Semaphore.make(1), (candidate) =>
        Effect.sync(() => {
          const existing = locks.get(key);
          const semaphore = existing?.semaphore ?? candidate;
          locks.set(key, { semaphore, users: (existing?.users ?? 0) + 1 });
          return semaphore;
        }),
      );

    const release = (key: Key) =>
      Effect.sync(() => {
        const existing = locks.get(key);
        if (existing === undefined) return;
        if (existing.users === 1) {
          locks.delete(key);
        } else {
          locks.set(key, { ...existing, users: existing.users - 1 });
        }
      });

    return {
      withLock: (key, effect) =>
        Effect.acquireUseRelease(
          acquire(key),
          (semaphore) => semaphore.withPermit(effect),
          () => release(key),
        ),
      activeKeys: Effect.sync(() => Array.from(locks.keys())),
    } satisfies KeyedLock<Key>;
  });
