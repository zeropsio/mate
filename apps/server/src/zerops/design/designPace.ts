/**
 * When the project's designs are kept in step next: what is drawn here saved once it settles, what
 * other Mates saved looked for at an even pace. The look keeps its own time: it never waits for the
 * drawing here to pause, nor starts over with it.
 */

/** How long a design holds still before it is saved, and the longest a busy one waits for it. */
const SETTLES_AFTER_MS = 3_000;
const SAVED_WITHIN_MS = 20_000;
/** How often HQ is asked what other Mates saved, while somebody looks. */
const LOOKS_EVERY_MS = 15_000;
/** And while HQ says by itself what moved: the look is only for a word that was lost. */
const LOOKS_BESIDE_LINK_MS = 60_000;

export interface Pace {
  /** The first and the last write since the last save looked at them; null for none. */
  readonly writing: { readonly from: number; readonly last: number } | null;
  /** Somebody asked for a look at once. */
  readonly lookWanted: boolean;
  /** Whether anybody has the designs open. */
  readonly watched: boolean;
  /** Whether HQ says by itself what moved. */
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
  const { writing, hears } = pace;
  const save =
    writing === null
      ? Infinity
      : Math.min(writing.last + SETTLES_AFTER_MS, writing.from + SAVED_WITHIN_MS);
  const look = pace.lookWanted
    ? now
    : Math.min(
        pace.watched ? pace.lookedAt + (hears ? LOOKS_BESIDE_LINK_MS : LOOKS_EVERY_MS) : Infinity,
        pace.againAt ?? Infinity,
      );
  const at = Math.max(now, Math.min(save, look));
  if (at === Infinity) return null;
  const looking = look <= at;
  return { at, looking, midway: looking && writing !== null && save > at };
}
