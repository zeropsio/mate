/**
 * One visit to the archive: the archives of Mates that are not connected, read a few at a time. Each
 * Mate is held only until its archive answers, so eighty of them never mean eighty connections.
 */
import type { EnvironmentId } from "@t3tools/contracts";

/** How many Mates are held at once. */
export const ARCHIVES_AT_ONCE = 6;
/** The longest one Mate is waited for: its connection and its answer. */
const ARCHIVE_DEADLINE_MS = 10_000;
const NO_ANSWER = "The Mate did not answer in time.";

export interface ArchiveVisitState {
  /** Mates the visit is done with: their archive is in memory, or they are in `failed`. */
  readonly settled: ReadonlySet<EnvironmentId>;
  /** Mates that were asked and gave none, with what they said. */
  readonly failed: ReadonlyMap<EnvironmentId, string>;
}

export interface ArchiveAnswer {
  readonly environmentId: EnvironmentId;
  /** Null once its archive is in memory. */
  readonly failure: { readonly message: string; readonly final: boolean } | null;
}

export type ArchiveVisit = ReturnType<typeof makeArchiveVisit>;

export function makeArchiveVisit(options: {
  /** Whether a Mate's archive is not in memory, or no longer as it stood when read. */
  readonly due: (environmentId: EnvironmentId) => boolean;
  /** Connects a Mate until the returned release. */
  readonly hold: (environmentId: EnvironmentId) => () => void;
  readonly changed: (state: ArchiveVisitState) => void;
  /** Runs a callback once after a delay, until the returned cancel. */
  readonly after: (delayMs: number, run: () => void) => () => void;
}) {
  let waiting: ReadonlyArray<EnvironmentId> = [];
  const reading = new Map<EnvironmentId, { said: string; readonly end: () => void }>();
  const settled = new Set<EnvironmentId>();
  const failed = new Map<EnvironmentId, string>();
  let closed = false;

  const tell = () => options.changed({ settled: new Set(settled), failed: new Map(failed) });
  const next = () => {
    while (!closed && reading.size < ARCHIVES_AT_ONCE && waiting.length > 0) {
      const [id, ...rest] = waiting as readonly [EnvironmentId, ...EnvironmentId[]];
      waiting = rest;
      if (!options.due(id)) {
        settled.add(id);
        continue;
      }
      const cancelDeadline = options.after(ARCHIVE_DEADLINE_MS, () =>
        settle(id, reading.get(id)?.said ?? NO_ANSWER),
      );
      const release = options.hold(id);
      reading.set(id, {
        said: NO_ANSWER,
        end: () => {
          cancelDeadline();
          release();
        },
      });
    }
  };
  const settle = (id: EnvironmentId, failure: string | null) => {
    if (closed || (!reading.has(id) && !waiting.includes(id))) return;
    reading.get(id)?.end();
    reading.delete(id);
    // Another hold's read may answer for a Mate still waiting its turn.
    waiting = waiting.filter((other) => other !== id);
    settled.add(id);
    if (failure !== null) failed.set(id, failure);
    next();
    tell();
  };

  return {
    /** The Mates to read, first to last; one that left the list is let go, one read stays read. */
    see: (wanted: ReadonlyArray<EnvironmentId>) => {
      if (closed) return;
      for (const [id, entry] of reading)
        if (!wanted.includes(id)) {
          reading.delete(id);
          entry.end();
        }
      waiting = wanted.filter((id) => !reading.has(id) && !settled.has(id));
      next();
      tell();
    },
    answered: ({ environmentId, failure }: ArchiveAnswer) => {
      if (failure === null || failure.final) settle(environmentId, failure?.message ?? null);
      else {
        const entry = reading.get(environmentId);
        if (entry !== undefined) entry.said = failure.message;
      }
    },
    /** Reads one Mate again, before those still waiting: it refused, or its archive moved. */
    again: (environmentId: EnvironmentId) => {
      if (closed || !settled.delete(environmentId)) return;
      failed.delete(environmentId);
      waiting = [environmentId, ...waiting];
      next();
      tell();
    },
    close: () => {
      closed = true;
      for (const { end } of reading.values()) end();
      reading.clear();
    },
  };
}
