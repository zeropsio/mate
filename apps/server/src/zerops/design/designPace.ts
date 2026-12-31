/**
 * When the project's designs are kept in step next: what is drawn here saved once it settles, what
 * other Mates saved looked for when HQ says it moved, and at an even pace while HQ says nothing. The
 * look keeps its own time: it never waits for the drawing here to pause, nor starts over with it.
 */

/**
 * How long a design holds still before it is saved, and the longest a busy one waits for it. One
 * act after the designs held still that long rests only shortly: the person waits on its save,
 * while one act after another rests the whole time, so a spell of them is still one save.
 */
const SETTLES_AFTER_MS = 3_000;
const ALONE_SETTLES_AFTER_MS = 1_000;
const SAVED_WITHIN_MS = 20_000;
/** How often HQ is asked what other Mates saved while somebody looks and HQ says nothing by itself. */
const LOOKS_EVERY_MS = 15_000;

/**
 * The writes since the last save looked at them. `alone`: they are one act (a step taken, a
 * person's or an agent's) after the designs held still, and whatever its own write stirred.
 */
export interface Writing {
  readonly from: number;
  readonly last: number;
  readonly alone: boolean;
  /**
   * When the last new picture or font came in among them: a colleague waits for its file, which
   * only a save brings, so it is saved shortly after it whatever is drawn after it; pictures put
   * one right after another still go in one save. Absent: none came.
   */
  readonly picture?: number;
}

/**
 * The writing with a write at `at` more; `act` for a step taken, with when the act before it was
 * (null: none since the start). A write that is no act (a folder's watch) keeps what the writing is.
 * An act that begins a design rests only shortly whatever came before it, its folder's watch
 * included: the others see a design first by its save; what follows it at once still joins it.
 */
export function withWrite(
  writing: Writing | null,
  at: number,
  act: { readonly before: number | null; readonly begins?: boolean } | null,
  /** When the oldest step of this Mate's own the save can take was taken: the busy wait counts from it. */
  since: number | null = null,
  /** The write brings a new picture or font into the design. */
  picture = false,
): Writing {
  const alone =
    act === null
      ? writing !== null && writing.alone
      : act.begins === true ||
        (writing === null && (act.before === null || at - act.before >= SETTLES_AFTER_MS));
  const came = picture ? at : writing?.picture;
  return {
    from: Math.min(writing?.from ?? at, since ?? at),
    last: at,
    alone,
    ...(came === undefined ? {} : { picture: came }),
  };
}

/**
 * Whether a design's oldest step of this Mate's own that its save can take, taken at `since`, has
 * waited the longest a busy design waits: its save is no longer put off for somebody drawing, nor
 * begun anew by a start, since the step's own time is what counts.
 */
export const overdue = (since: number | null, now: number): boolean =>
  since !== null && since + SAVED_WITHIN_MS <= now;

export interface Pace {
  /** The writes since the last save looked at them; null for none. */
  readonly writing: Writing | null;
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
      : Math.min(
          writing.last + (writing.alone ? ALONE_SETTLES_AFTER_MS : SETTLES_AFTER_MS),
          writing.from + SAVED_WITHIN_MS,
          (writing.picture ?? Infinity) + ALONE_SETTLES_AFTER_MS,
        );
  const watchedLook = pace.watched && !pace.hears ? pace.lookedAt + LOOKS_EVERY_MS : Infinity;
  const look = pace.lookWanted ? now : Math.min(watchedLook, pace.againAt ?? Infinity);
  const at = Math.max(now, Math.min(save, look));
  if (at === Infinity) return null;
  const looking = look <= at;
  return { at, looking, midway: looking && writing !== null && save > at };
}

/**
 * How a pass over a design ended: `saved`, its own steps went to HQ; `drawing`, somebody draws on
 * it (or a file of it is being written); `again`, every try lost a race (a push behind another's
 * save, a write in its folder meanwhile); `waiting`, HQ refused or did not answer; `saving`, its own
 * steps wait on another Mate's step not saved yet; `nothing`, nothing of its own to save.
 */
export type PassEnd = "saved" | "drawing" | "again" | "waiting" | "saving" | "nothing";

/**
 * What a pass over a design leaves due: its own time (`own`: due as its writes are, 1, 3 or 20
 * seconds), the retry (HQ refused or did not answer, or a pass before this one ran out of tries as
 * well), or nothing more (saved; nothing of its own; or its steps wait on another Mate's, which that
 * Mate's save, HQ's word or the others' bound ends, `OTHERS_SAVE_WITHIN_MS`). Never only the retry
 * for what is drawn here: a lost race is due again at once in its own time, once.
 */
export const dueAfterPass = (end: PassEnd, ranOutBefore: boolean): "own" | "retry" | "none" =>
  end === "drawing"
    ? "own"
    : end === "waiting"
      ? "retry"
      : end === "again"
        ? ranOutBefore
          ? "retry"
          : "own"
        : "none";

/** How long a save HQ did not take waits to be tried again, doubling while it does not. */
const RETRY_FIRST_MS = 30_000;
const RETRY_LONGEST_MS = 5 * 60_000;

/**
 * How long the save waits before it is tried again after a pass: `waiting`, what is drawn here is
 * still unsaved after it; `waited`, it was after the pass before too; `last`, the wait then. The
 * first wait is the first one, each later one twice the one before, at most the longest. A link
 * back from HQ asks for a look at once (`owe`), whatever the wait.
 */
export const retryWait = (waiting: boolean, waited: boolean, last: number): number =>
  waiting && waited ? Math.min(last * 2, RETRY_LONGEST_MS) : RETRY_FIRST_MS;

/** Who may wait for a design, each answering for the designs it waits for. */
export interface Waiting {
  /** Its first read here (a canvas opening a design this Mate never settled). */
  readonly firstRead: { readonly has: (name: string) => boolean };
  /** A press: a Draft, a release, bringing main in. */
  readonly pressed: { readonly has: (name: string) => boolean };
  /** Its page opened since it was last settled on what HQ holds. */
  readonly open: { readonly has: (name: string) => boolean };
  /** Another Mate's change of it heard before its first settle here. */
  readonly heard: { readonly has: (name: string) => boolean };
  /** Acted on: a step to save, an agent's write, another's step or save come in. */
  readonly acted: { readonly has: (name: string) => boolean };
}

/**
 * Whether somebody waits for a design: then its moved branch is brought in before the others' and
 * it is settled before them, one answer for both.
 */
export const waitedFor = (waiting: Waiting, name: string): boolean =>
  waiting.firstRead.has(name) ||
  waiting.pressed.has(name) ||
  waiting.open.has(name) ||
  waiting.heard.has(name) ||
  waiting.acted.has(name);

/**
 * The design a pass settles next, of those it took and has not settled (`left`, in order): one
 * somebody waits for, else the first of the rest; none once it took one of the rest and something
 * else is owed. So a pass gives way to whoever waits, and the rest still goes on, at least one a
 * pass, never starved.
 */
export function nextInPass(
  left: Iterable<string>,
  waitedFor: (name: string) => boolean,
  restTaken: boolean,
  owed: () => boolean,
): { readonly name: string; readonly rest: boolean } | null {
  let first: string | undefined;
  for (const name of left) {
    if (waitedFor(name)) return { name, rest: false };
    first ??= name;
  }
  if (first === undefined || (restTaken && owed())) return null;
  return { name: first, rest: true };
}
