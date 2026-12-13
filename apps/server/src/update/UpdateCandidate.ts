/**
 * A candidate boot: the release loader (design section 21, C3a) started this process on an attempt
 * of kind `candidate`, to judge a new version; until its commit the process admits no work. The
 * fact belongs to the process, so it lives here once: every update fence (the engine's, the hold,
 * the clients') refuses from construction on while it stands, and only the loader's `commit` ends
 * it. An abandon ends the process instead. zcp's old updater's candidate (`ZCP_UPDATE_CANDIDATE`)
 * is cut (design section 16): a server no loader attempt started is never a candidate. Its database
 * snapshot is not: see `keepsDatabaseSnapshot`.
 *
 * @module update/UpdateCandidate
 */
import * as Effect from "effect/Effect";

let candidate = false;

/**
 * zcp's old updater started this process (`ZCP_UPDATE_CANDIDATE=1`, read once as the module loads,
 * before the handover gate strips it). Its candidate is cut, but its rollback still restarts the old
 * Mate, which opens only a database it can restore from a snapshot of its own tuple.
 */
const startedByZcpUpdater = process.env.ZCP_UPDATE_CANDIDATE === "1";

/** The release loader's attempt this server was started on (C3a), passed by the shim's env. */
export interface LoaderAttempt {
  /** Opaque to the server: `<seq>.<bootid8>.<slot>`. */
  readonly id: string;
  /** `candidate`: a new version on trial, dark until commit; `committed`: open at go. */
  readonly kind: "candidate" | "committed";
  readonly slot: string;
  /** The watchdog feeder's pipe (C3d). */
  readonly watchdogFd: number | undefined;
  /** The loader's `state.json` (C2); its key is gone from the environment once the gate passed. */
  readonly statePath: string | undefined;
}

let attempt: LoaderAttempt | undefined;

let opened: () => void = () => {};
let openedAt: Promise<void> = Promise.resolve();

/** The gate passed on a loader's attempt: a candidate attempt is a candidate boot until commit. */
export const beginLoaderAttempt = (passed: LoaderAttempt): void => {
  attempt = passed;
  candidate = passed.kind === "candidate";
  if (candidate)
    openedAt = new Promise<void>((resolve) => {
      opened = resolve;
    });
};

/**
 * A loader's candidate not yet committed (C3c): dark. No HQ link, delivery, outbox or setup runs
 * and every HTTP request but the loader's routes waits for the commit.
 */
export const isDarkCandidate = (): boolean => candidate && attempt?.kind === "candidate";

/** Waits until this server may open what a dark candidate keeps shut; at once when not dark. */
export const awaitUpdateCommitted: Effect.Effect<void> = Effect.suspend(() =>
  isDarkCandidate() ? Effect.promise(() => openedAt) : Effect.void,
);

/** The loader's attempt this server runs on; none outside the loader. */
export const loaderAttempt = (): LoaderAttempt | undefined => attempt;

let extending = 0;
let onExtend: () => void = () => {};

/**
 * The watchdog's long-work mark (C3d): while a snapshot or a migration runs, the feeder writes `E`
 * (systemd extends the start by 120 s) instead of `.`; the first `E` goes out as the work begins,
 * before a synchronous step can stall the event loop.
 */
export const whileWatchdogExtends = <A, E, R>(work: Effect.Effect<A, E, R>) =>
  Effect.acquireUseRelease(
    Effect.sync(() => {
      extending += 1;
      onExtend();
    }),
    () => work,
    () =>
      Effect.sync(() => {
        extending -= 1;
      }),
  );

/** Whether a snapshot or a migration runs now (C3d). */
export const isWatchdogExtending = (): boolean => extending > 0;

/** The feeder's hook: called as long work begins, to write its first `E` at once. */
export const onWatchdogExtend = (hook: () => void): void => {
  onExtend = hook;
};

/** What the loader's readiness waits on (C3, revision 7), each marked once it is done. */
export type LoaderReadyPart = "migrations" | "engine-migrations" | "listening";
const READY_PARTS = 3;

/** One readiness: the process keeps one (`loaderReadiness`); a test makes its own. */
export interface LoaderReadiness {
  /**
   * Marks one part of readiness done; once both migration chains ran and the socket accepts (all
   * after `go`), the hook (the feeder's `R`, gate-exec's READY=1) runs once.
   */
  readonly mark: (part: LoaderReadyPart) => Effect.Effect<void>;
  /** The feeder's hook for readiness; called at once when it already stands. */
  readonly on: (hook: () => void) => void;
}

export const makeLoaderReadiness = (): LoaderReadiness => {
  const readyParts = new Set<LoaderReadyPart>();
  let ready = false;
  let onReady: () => void = () => {};
  return {
    mark: (part) =>
      Effect.sync(() => {
        readyParts.add(part);
        if (ready || readyParts.size < READY_PARTS) return;
        ready = true;
        onReady();
      }),
    on: (hook) => {
      onReady = hook;
      if (ready) hook();
    },
  };
};

/** This process's readiness. A server not under the loader marks it too, for nobody. */
export const loaderReadiness = makeLoaderReadiness();
export const markLoaderReady = loaderReadiness.mark;

/**
 * Whether the database is snapshotted before migrating and its snapshots kept (never pruned): on a
 * loader candidate, and on a server zcp's old updater started, so its rollback to the old Mate
 * finds the old database (review 12-13, auditor #1). A later plain start drops them.
 */
export const keepsDatabaseSnapshot = (): boolean => candidate || startedByZcpUpdater;

/** Whether this process is a candidate nobody has committed yet. */
export const isUpdateCandidate = (): boolean => candidate;

/** The candidate was committed: from now on the fences answer only to their own drains. */
export const commitUpdateCandidate = (): void => {
  candidate = false;
  opened();
};
