/**
 * The release loader's loopback protocol 3 (design section 21, C3c), decided without IO: the attempt
 * a server was started on is judged by `selfcheck`, then either committed (its migration stands,
 * it opens) or abandoned (it restores the snapshot it took and exits). Protocols 1 and 2 stay beside
 * it for zcp's old updater until the cut. The routes (mateUpdateHttp) hold the state and run these.
 *
 * @module zerops/mateLoaderSwitch
 */

/** The loopback protocol the release loader speaks, reported as `loader` beside today's `protocol`. */
export const LOADER_PROTOCOL = 3;

/** The routes a dark candidate still answers: the loader's own. */
export const UPDATE_ROUTE_PREFIX = "/api/mate/update/";

/**
 * Whether a request meets a dark candidate: every HTTP answer but the loader's routes is 503
 * `{"starting":true}` with `Retry-After: 1` until the commit.
 */
export const answersStarting = (dark: boolean, url: string): boolean =>
  dark && !url.startsWith(UPDATE_ROUTE_PREFIX);

/**
 * The database's schema generation, one integer for both migration chains (main and engine), so a
 * manifest's `--schema` and the readiness `schema` compare as one number and rise with either.
 */
export const schemaGeneration = (tuple: { readonly main: number; readonly engine: number }) =>
  tuple.main * 1000 + tuple.engine;

/** What one attempt's server knows when the loader asks it to commit or abandon. */
export interface AttemptFacts {
  /** The attempt this server was started on; none outside the loader. */
  readonly own: string | undefined;
  /** The attempt the request names. */
  readonly asked: string;
  /** A candidate not committed and no commit under way. */
  readonly dark: boolean;
  /** An abandon was accepted: the process is ending. */
  readonly abandoned: boolean;
}

export type AttemptVerdict =
  | { readonly kind: "act" }
  | { readonly kind: "done" }
  | { readonly kind: "refuse"; readonly why: string };

const sameAttempt = (input: AttemptFacts): AttemptVerdict | undefined => {
  if (input.own === undefined)
    return { kind: "refuse", why: "this server was not started by the release loader" };
  if (input.asked !== input.own)
    return { kind: "refuse", why: `another attempt: this server runs ${input.own}` };
  return undefined;
};

/** `commit`: idempotent once committed; refused for another attempt or after an abandon. */
export function commitVerdict(input: AttemptFacts): AttemptVerdict {
  const other = sameAttempt(input);
  if (other !== undefined) return other;
  if (input.abandoned) return { kind: "refuse", why: "abandoned: this server is ending" };
  return input.dark ? { kind: "act" } : { kind: "done" };
}

/** `abandon`: refused once committed (or committing) and for another attempt; repeated, it answers again. */
export function abandonVerdict(input: AttemptFacts): AttemptVerdict {
  const other = sameAttempt(input);
  if (other !== undefined) return other;
  if (input.abandoned) return { kind: "done" };
  return input.dark ? { kind: "act" } : { kind: "refuse", why: "committed: its migration stands" };
}

/**
 * Protocol 3's fenced exit: protocol 2's rule (this boot, a drain holding admission) bound to the
 * switch's attempt. Once latched, only the same attempt hears `exiting` again.
 */
export function exitVerdict(input: {
  readonly ownBootId: string;
  readonly askedBootId: string;
  readonly drainHeld: boolean;
  /** The attempt the latched exit was for; `null`: latched by something else (protocol 2, an abandon). */
  readonly latched: string | null | undefined;
  readonly askedAttempt: string;
}): { readonly exiting: true } | { readonly exiting: false; readonly why: string } {
  if (input.latched !== undefined)
    return input.latched === input.askedAttempt
      ? { exiting: true }
      : {
          exiting: false,
          why: `already exiting${input.latched === null ? "" : ` for attempt ${input.latched}`}`,
        };
  if (input.askedBootId !== input.ownBootId)
    return { exiting: false, why: `another boot: this server is ${input.ownBootId}` };
  if (!input.drainHeld) return { exiting: false, why: "no drain holds admission closed" };
  return { exiting: true };
}

/** The fields protocol 3 adds to readiness, beside today's. */
export function loaderReadiness(input: {
  readonly attempt: string;
  readonly dark: boolean;
  readonly exitAttempt: string | null | undefined;
  readonly schema: number;
}) {
  return {
    loader: LOADER_PROTOCOL,
    phase: input.dark ? ("candidate" as const) : ("committed" as const),
    attempt: input.attempt,
    exit: typeof input.exitAttempt === "string" ? { attempt: input.exitAttempt } : null,
    schema: input.schema,
  };
}

/**
 * The snapshot an abandoned attempt puts back: none once its own commit mark stands (its migration
 * is the one that holds), else the oldest kept, the shape from before the attempt migrated.
 */
export function snapshotToRestore(input: {
  readonly snapshots: ReadonlyArray<string>;
  readonly markedAttempt: string | undefined;
  readonly attempt: string;
}): string | undefined {
  if (input.markedAttempt === input.attempt) return undefined;
  const tuples = input.snapshots
    .map((key) => ({ key, parts: key.split("-").map(Number) }))
    .filter(({ parts }) => parts.length === 2 && parts.every(Number.isInteger))
    .toSorted((a, b) => a.parts[0]! - b.parts[0]! || a.parts[1]! - b.parts[1]!);
  return tuples[0]?.key;
}
