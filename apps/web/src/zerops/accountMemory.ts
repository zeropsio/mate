import { onAccountLifetimeClose } from "./accountLifetime";

/**
 * The one place the page keeps what the server said beyond a component's life (census class 10):
 * a memory bounded to its newest `kept` keys and emptied when the account's lifetime closes, so a
 * fact read for one person never stands for the next, and none grows without end. A module-level
 * `Map` or `Set` holding a server's type is refused by the `account-memory-owner` lint; it is made
 * here instead.
 */
export interface AccountMemory<K, V> {
  get(key: K): V | undefined;
  /** Keeps the value as the newest; past `kept` the oldest goes. */
  set(key: K, value: V): void;
  delete(key: K): void;
}

/** A memory of at most `kept` keys, newest kept, emptied when the account's lifetime closes. */
export function accountMemory<K, V>(kept: number): AccountMemory<K, V> {
  const held = new Map<K, V>();
  onAccountLifetimeClose(() => held.clear());
  return {
    get: (key) => held.get(key),
    set(key, value) {
      held.delete(key);
      held.set(key, value);
      while (held.size > kept) {
        const oldest = held.keys().next();
        if (oldest.done === true) break;
        held.delete(oldest.value);
      }
    },
    delete: (key) => {
      held.delete(key);
    },
  };
}
