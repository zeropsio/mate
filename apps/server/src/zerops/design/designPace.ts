/**
 * When the project's designs are kept in step next: what is drawn here saved once it settles, what
 * other Mates saved looked for when HQ says it moved, and at an even pace while HQ says nothing. The
 * look keeps its own time: it never waits for the drawing here to pause, nor starts over with it.
 */

/** How long a design holds still before it is saved, and the longest a busy one waits for it. */
const SETTLES_AFTER_MS = 3_000;
const SAVED_WITHIN_MS = 20_000;
/** How often HQ is asked what other Mates saved while somebody looks and HQ says nothing by itself. */
const LOOKS_EVERY_MS = 15_000;

export interface Pace {
  /** The first and the last write since the last save looked at them; null for none. */
  readonly writing: { readonly from: number; readonly last: number } | null;
  /** Somebody asked for a look at once. */
  readonly lookWanted: boolean;
  /** Whether anybody has the designs open. */
  readonly watched: boolean;
  /** HQ says by itself what moved, so it is asked only then. */
  readonly hears: boolean;
  /** When HQ was last asked. */
  readonly lookedAt: number;
  /** When a save HQ did not take, or another Mate's unsaved change, is taken up again. */
  readonly againAt: number | null;
}

/** What is due, and when; null: nothing until something wakes it. */
export interface NextPass {
  readonly at: number;
  /** HQ is asked first. */
  readonly looking: boolean;
  /** Asked while somebody still draws: what others saved comes in, what is drawn here waits. */
  readonly midway: boolean;
}

export function nextPass(pace: Pace, now: number): NextPass | null {
  const { writing } = pace;
  const save =
    writing === null
      ? Infinity
      : Math.min(writing.last + SETTLES_AFTER_MS, writing.from + SAVED_WITHIN_MS);
  const watchedLook = pace.watched && !pace.hears ? pace.lookedAt + LOOKS_EVERY_MS : Infinity;
  const look = pace.lookWanted ? now : Math.min(watchedLook, pace.againAt ?? Infinity);
  const at = Math.max(now, Math.min(save, look));
  if (at === Infinity) return null;
  const looking = look <= at;
  return { at, looking, midway: looking && writing !== null && save > at };
}
