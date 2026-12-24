import type { LiveBatch } from "@t3tools/shared/liveBatch";
import type { BatchEntry } from "./record.logic";
import type { RecordItem, MessagesTimelineRow } from "./row";

interface Remembered<T> {
  readonly reads: ReadonlyArray<unknown>;
  readonly value: T;
  used: number;
}

/**
 * What one conversation's derive keeps for the next: each run's batch and
 * each stretch's record, with everything it read to draw them. A streamed
 * update changes the live run's reads alone, so only the live run is read
 * again; every settled run keeps its lines, the same objects as before.
 */
export interface MessagesTimelineRowsCache {
  generation: number;
  readonly batches: Map<string, Remembered<LiveBatch<BatchEntry>>>;
  readonly records: Map<string, Remembered<{ items: RecordItem[]; rows: MessagesTimelineRow[] }>>;
}

export function createMessagesTimelineRowsCache(): MessagesTimelineRowsCache {
  return { generation: 0, batches: new Map(), records: new Map() };
}

function sameReads(left: ReadonlyArray<unknown>, right: ReadonlyArray<unknown>): boolean {
  if (left.length !== right.length) return false;
  for (let index = 0; index < left.length; index += 1) {
    if (!Object.is(left[index], right[index])) return false;
  }
  return true;
}

/** `compute()`, or what it gave last time for the same `key` from the same `reads`. */
export function remembered<T>(
  store: Map<string, Remembered<T>> | undefined,
  generation: number,
  key: string,
  readsOf: () => ReadonlyArray<unknown>,
  compute: () => T,
  equalReads = sameReads,
): T {
  if (store === undefined) return compute();
  const reads = readsOf();
  const known = store.get(key);
  if (known !== undefined && equalReads(known.reads, reads)) {
    known.used = generation;
    return known.value;
  }
  const value = compute();
  store.set(key, { reads, value, used: generation });
  return value;
}

/** What the last derive did not draw is not kept: the cache holds one conversation. */
export function forgetUnused(cache: MessagesTimelineRowsCache): void {
  for (const store of [cache.batches, cache.records] as const) {
    for (const [key, known] of store) if (known.used !== cache.generation) store.delete(key);
  }
}
