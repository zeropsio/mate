/**
 * The conversation following its end. While it follows, growth of what is already there — a
 * picture laying out, text reflowing at a new width, an estimate replaced by a row's real height,
 * the viewport changing size — is carried in the frame the end takes it: the view stays at the end
 * and nothing the person sees moves. Chased instead, a late picture or the first opening of the
 * right panel crawled thousands of pixels for seconds (the owner, 2026-11-19). Only an arrival —
 * new content at the end — glides, and a glide is bounded in time, not capped in speed: it ends
 * within its window however far it goes, and a way longer than the view starts a view short of
 * the end. Which is which the list's own rows say (`endReach`): a row new at the end arrived. What
 * grew wholly above the view is never an arrival, told or not: the list gives rows not yet drawn
 * the average height of those it measured, so opening a conversation grew it 269 px up there with
 * no row to tell it, and every word in view jumped down and glided back.
 *
 * Whether it follows is one judgement, ChatView's (`nextTimelineFollow`, read
 * through `follows()`): the follower keeps none of its own, so follow coming
 * back on — the person's return to the end band, the way back to the end, a
 * send — always finds it armed, and follow turning off — the person leaving,
 * a jump far up — always stops it where it stands.
 */
import { prefersReducedMotion } from "~/lib/reducedMotion";
import { travelProgress } from "./runMotion.logic";

/** Said on the conversation's scroll while it glides to its end: a run's fold waits for it. */
export const GLIDING_ATTRIBUTE = "data-timeline-gliding";

/** A step of the end this long or longer glides; a shorter one is already a glide's step. */
export const GLIDE_FROM_PX = 40;

/**
 * How the view takes its end, `gap` px under it. A row that came at the end since the view last
 * stood there — the conversation's last row (`tail`) is not the one it stood with (`stoodWith`) —
 * glides there however short its way: placed at once, the next run's card arriving under its
 * answer stepped the view 37 px in one frame. Otherwise what was already there grew: a way shorter
 * than a glide's step is taken at once.
 */
export function endReach({
  gap,
  tail,
  stoodWith,
}: {
  readonly gap: number;
  readonly tail: string | undefined;
  readonly stoodWith: string | undefined;
}): "glide" | "at-once" {
  const arrived = tail !== undefined && stoodWith !== undefined && tail !== stoodWith;
  return arrived || gap >= GLIDE_FROM_PX ? "glide" : "at-once";
}

/** How long a glide over `way` px takes: a few lines in 200 ms, anything longer in 260. */
function glideWindowMs(way: number): number {
  return way <= 60 ? 200 : 260;
}

/**
 * Where a glide stands at `now`, from `at` with `way` px left to the end, `since` being its last
 * frame: what is left eases out (`travelProgress`, a cubic ease-out) to stand at the end when its
 * window closes, however late the frames come. Growth carried mid-glide moves `at` and the end
 * together, so it never moves the glide's way.
 */
function glideTo({
  at,
  way,
  start,
  windowMs,
  since,
  now,
}: {
  readonly at: number;
  readonly way: number;
  readonly start: number;
  readonly windowMs: number;
  readonly since: number;
  readonly now: number;
}): number {
  const before = travelProgress((since - start) / windowMs, 3);
  const after = travelProgress((now - start) / windowMs, 3);
  if (after >= 1 || before >= 1) return at + way;
  return at + (way * (after - before)) / (1 - before);
}

/** Who of the page made a scroll: the page's own code (`scrollOwn`), or the list (`ownListScrolls`). */
export type OwnScroll = "page" | "list";

/** Where the page itself last put each scroll, and who put it there: a scroll heard there is the page's. */
const ownTops = new WeakMap<object, { readonly top: number; readonly by: OwnScroll }>();

/** The page puts `element`'s top at `top`: a scroll heard there is not the person's. */
export function scrollOwn(element: HTMLElement, top: number): void {
  element.scrollTop = top;
  ownTops.set(element, { top: element.scrollTop, by: "page" });
}

/**
 * Who of the page made `element`'s scroll heard now (`scrollOwn`, `ownListScrolls`), or
 * `undefined` for someone else's: once only — a later scroll to the same top is someone else's.
 */
export function takeOwnScroll(element: HTMLElement): OwnScroll | undefined {
  const own = ownTops.get(element);
  ownTops.delete(element);
  return own !== undefined && Math.abs(element.scrollTop - own.top) <= 1 ? own.by : undefined;
}

/**
 * The scrolls `element`'s list makes itself — its initial scroll to the end, re-applied as rows
 * measure, a correction while content is remeasured, keeping a row in place — are the page's own
 * moves too, never the person's: each is told as `scrollOwn`'s. Returns the undo.
 */
export function ownListScrolls(element: HTMLElement): () => void {
  const scrollTo = element.scrollTo;
  const scrollBy = element.scrollBy;
  element.scrollTo = function (...args: Parameters<HTMLElement["scrollTo"]>) {
    scrollTo.apply(element, args as never);
    ownTops.set(element, { top: element.scrollTop, by: "list" });
  } as HTMLElement["scrollTo"];
  element.scrollBy = function (...args: Parameters<HTMLElement["scrollBy"]>) {
    scrollBy.apply(element, args as never);
    ownTops.set(element, { top: element.scrollTop, by: "list" });
  } as HTMLElement["scrollBy"];
  return () => {
    element.scrollTo = scrollTo;
    element.scrollBy = scrollBy;
  };
}

export interface EndFollow {
  /**
   * Follow the end. `grew` is growth of what was already there: carried in the frame the end takes
   * it, never glided; negative, its shrink, carried at once. Whatever way to the end is left is an
   * arrival's, and glides.
   */
  readonly follow: (grew?: number) => void;
  /** It glides to its end now: a row that came at the end still grows as part of its arrival. */
  readonly gliding: () => boolean;
  /** A measurement may have clamped the native viewport before the next layout. */
  readonly observe: () => void;
  /**
   * The composer's inset changed by `grew` px: its line keeps its place at once; the end moving
   * further — a message arriving with it — glides there.
   */
  readonly place: (grew?: number) => void;
  /**
   * The person's own scroll reached the end's band and turned following on: the way left to the
   * end is theirs, so the view moves with their scroll alone. Once the end grows, the rest glides.
   */
  readonly keep: () => void;
  /**
   * The list moved the view itself — its initial scroll re-applied as rows measure: it stands at
   * the end again at once, before the frame paints. Glided back, a long history showed the
   * conversation mid-way for a second (1,471 px, still 5 px off the end after 60 frames).
   * Mid-glide the glide goes on from where the list put it.
   */
  readonly undo: () => void;
  readonly stop: () => void;
}

export function createEndFollow({
  viewport,
  follows,
  room = () => 0,
  until = () => undefined,
  unseen = () => false,
  tail,
  rows,
  placeEnd,
}: {
  readonly viewport: () => HTMLElement | null;
  /** Whether the conversation follows its end: ChatView's one judgement of it. */
  readonly follows: () => boolean;
  /**
   * Room under the end the person may scroll into and the follower never goes into, nor out of:
   * what an answered ask over the composer covered, while the view eases out of it.
   */
  readonly room?: () => number;
  /**
   * The furthest the end is followed to now, where an open pressed at the end may take the view
   * no further (`useOpensInPlace`); none: the end itself.
   */
  readonly until?: () => number | undefined;
  /**
   * Its conversation is not shown yet (placed out of sight): nobody watches it glide, so it stands
   * at the end at once, and the conversation is shown standing still.
   */
  readonly unseen?: () => boolean;
  /** The list's last row of the conversation itself, by its id: a new one arrived at the end. */
  readonly tail: () => string | undefined;
  /** Where the list's rows stand in it: the row at `top`, and a row's own top. */
  readonly rows?: {
    readonly at: (top: number) => string | undefined;
    readonly topOf: (id: string) => number | undefined;
  };
  /** The list commits this measured alignment after pending virtualizer layout. */
  readonly placeEnd: () => void;
}): EndFollow {
  const unwatched = () => outOfSight() || unseen();
  const page = typeof document === "undefined" ? undefined : document;
  let frame = 0;
  let last = 0;
  // The glide's window: when it started, how long it takes, and what was left after its last frame.
  let glideWindow = { start: 0, ms: 0, left: 0 };
  // Growth told before the list grew the end by it: carried once the end takes it, this frame or
  // the next. Never glided, and never kept past that frame (`settleOwed`).
  let owed = 0;
  let owedFrame = 0;
  // Where the glide stands: the browser rounds what it is given.
  let at = 0;
  // What the rows measured in this frame shrank by so far, and where the view stood before the first.
  let shrinking: { readonly from: number; by: number } | undefined;
  // How far the browser itself has pulled the view up to a shorter end in this frame, before the
  // rows that shrank are told.
  let pulled = 0;
  // The viewport whose position `at` describes, including after a glide stops.
  let observedViewport: HTMLElement | null = null;
  // The conversation's last row when the view last stood at its end: another one since arrived.
  let stoodWith: string | undefined;
  const stood = () => {
    stoodWith = tail();
    wayLeft = false;
  };
  // The row at the view's top when the end was last followed, and where it stood in the list.
  let atTop: { readonly id: string; readonly top: number } | undefined;
  const readTop = (element: HTMLElement) => {
    const id = rows?.at(element.scrollTop);
    const top = id === undefined ? undefined : rows?.topOf(id);
    atTop = id === undefined || top === undefined ? undefined : { id, top };
  };
  const grewAbove = () => {
    const top = atTop === undefined ? undefined : rows?.topOf(atTop.id);
    return atTop === undefined || top === undefined ? 0 : Math.max(0, top - atTop.top);
  };
  // The list it glides, and said so on: a kept list swapped in since is not it.
  let gliding: HTMLElement | null = null;
  // The list whose last way to the end is the person's (`keep`), and its height while it has not grown.
  let kept: { readonly element: HTMLElement; readonly height: number } | null = null;
  // The end grew under a way that was the person's: what is left of it glides, however short.
  let wayLeft = false;
  const listEnd = (element: HTMLElement) => {
    const whole = Math.max(0, element.scrollHeight - element.clientHeight - room());
    const limit = until();
    return limit === undefined ? whole : Math.min(whole, limit);
  };
  const endOf = (element: HTMLElement) => {
    const end = listEnd(element);
    if (kept !== null && (kept.element !== element || element.scrollHeight > kept.height + 0.5)) {
      wayLeft = kept.element === element;
      kept = null;
    }
    // Where the person's scroll stands is the end, wherever in the band they take it.
    return kept === null ? end : Math.min(end, element.scrollTop);
  };
  const stopGlide = () => {
    cancelAnimationFrame(frame);
    page?.removeEventListener?.("visibilitychange", visibilityChanged);
    frame = 0;
    last = 0;
    if (gliding !== null) said(gliding, false);
    gliding = null;
  };
  const step = (now: number) => {
    frame = 0;
    const element = viewport();
    if (element === null || element !== gliding || !follows()) {
      stopGlide();
      return;
    }
    // Moved since by something else — growth carried, the list's own scroll: it glides on from there.
    if (Math.abs(element.scrollTop - at) > 2) at = element.scrollTop;
    const end = endOf(element);
    // The person went on into the room under the end: theirs to stand in.
    if (at > end && room() > 0) {
      stopGlide();
      return;
    }
    const since = last === 0 ? now - 1000 / 60 : last;
    if (last === 0) glideWindow = { start: since, ms: glideWindowMs(end - at), left: end - at };
    let way = end - at;
    // More arrived while it glides: its window starts again from here, so it too lands in time.
    if (way - glideWindow.left >= GLIDE_FROM_PX)
      glideWindow = { start: since, ms: glideWindowMs(way), left: way };
    // A way longer than the view starts a view short of the end: no glide is long.
    if (way > element.clientHeight) {
      at = end - element.clientHeight;
      way = element.clientHeight;
    }
    at = unwatched()
      ? end
      : glideTo({ at, way, start: glideWindow.start, windowMs: glideWindow.ms, since, now });
    if (Math.abs(end - at) < 0.5) at = end;
    last = now;
    glideWindow = { ...glideWindow, left: end - at };
    scrollOwn(element, at);
    readTop(element);
    if (at !== end) frame = requestAnimationFrame(step);
    else {
      stood();
      stopGlide();
    }
  };
  // Growth told is carried as far as the end has taken it; the rest waits a frame for the list.
  const carryOwed = (element: HTMLElement) => {
    const carried = Math.min(owed, endOf(element) - element.scrollTop);
    if (carried > 0) {
      scrollOwn(element, element.scrollTop + carried);
      at = element.scrollTop;
      owed -= carried;
    }
    if (owed > 0 && owedFrame === 0) owedFrame = requestAnimationFrame(settleOwed);
  };
  const settleOwed = () => {
    owedFrame = 0;
    const element = viewport();
    if (element !== null && follows()) carryOwed(element);
    cancelAnimationFrame(owedFrame);
    owedFrame = 0;
    owed = 0;
  };
  // Finish while unseen, before a returning tab can paint its paused glide.
  const visibilityChanged = () => {
    if (!outOfSight()) return;
    cancelAnimationFrame(frame);
    step(last);
  };
  const observe = (element: HTMLElement) => {
    const end = listEnd(element);
    // A measured range below our last position clamps the browser at its
    // new end. Attribute that observed correction before later measurements
    // grow the range and before its coalesced scroll event arrives. Dimensions
    // round to integers while scrollTop stays fractional, so allow 1 px.
    if (element === observedViewport && at > end && Math.abs(end - element.scrollTop) <= 1) {
      ownTops.set(element, { top: element.scrollTop, by: "page" });
      if (pulled === 0) {
        setTimeout(() => {
          pulled = 0;
        }, 0);
      }
      pulled += at - element.scrollTop;
    }
    observedViewport = element;
    at = element.scrollTop;
  };
  const follower: EndFollow = {
    place: (grew = 0) => {
      const element = viewport();
      // The composer's inset moved the end: what was kept short of it was kept for the old one.
      kept = null;
      if (element === null || !follows()) return;
      // Mid-glide the glide goes on to the moved end: standing there at once was a step of all
      // that was left (Milo's stress run 4: 77 px in one frame as the composer shrank on a send).
      if (gliding === element) return;
      // The end moved further than the composer did: a message arrived with it, and standing at
      // the end at once moved the conversation by all of it (Milo's stress run 6: a six-line
      // draft's send, 223 px in one frame). The composer's own growth keeps its line in place at
      // once; the rest glides.
      if (endOf(element) - element.scrollTop - Math.max(0, grew) >= GLIDE_FROM_PX) {
        if (grew > 0) {
          scrollOwn(element, element.scrollTop + grew);
          at = element.scrollTop;
        }
        follower.follow();
        return;
      }
      stopGlide();
      placeEnd();
      stood();
    },
    observe: () => {
      const element = viewport();
      if (element !== null && follows()) observe(element);
    },
    keep: () => {
      const element = viewport();
      kept = null;
      if (element === null) return;
      const way = endOf(element) - element.scrollTop;
      // Farther than the band, it was a press or a send that turned following on: it glides.
      if (frame === 0 && way > 0.5 && way <= GLIDE_FROM_PX)
        kept = { element, height: element.scrollHeight };
    },
    gliding: () => frame !== 0,
    follow: (grew = 0) => {
      const element = viewport();
      if (element === null || !follows()) {
        owed = 0;
        return;
      }
      // What was already there shrank: the list has moved what stands under it up, and its end
      // comes after it, clamping the view or not where there is room under it. The view goes up
      // by as much from where it stood when the list measured (`observe`), so what is read stands
      // where it stood either way; nothing glides toward the old end. Rows measured in one frame
      // are counted together from where the first found the view: the list may take them all before
      // the second is told, and its shrink came off a view already moved (two pictures settling at
      // once threw a reply 54 px down, and it glided back). What the browser already took of it is
      // counted in where the view stood, never taken again.
      if (grew < 0) {
        if (shrinking === undefined) {
          shrinking = { from: at + pulled, by: 0 };
          setTimeout(() => {
            shrinking = undefined;
          }, 0);
        }
        shrinking.by += grew;
        const top = Math.max(0, shrinking.from + shrinking.by);
        const end = endOf(element);
        // The end's height is a whole number: a fraction short of it is the end.
        scrollOwn(element, Math.abs(end - top) <= 1 ? end : top);
        observe(element);
        readTop(element);
        return;
      }
      const end = endOf(element);
      observe(element);
      // What was already there grew: carried whole, however much, in the frame the end takes it.
      if (grew > 0) shrinking = undefined;
      owed += Math.max(0, grew) + grewAbove();
      if (owed > 0) carryOwed(element);
      readTop(element);
      const gap = end - element.scrollTop;
      if (frame === 0 && Math.abs(gap) < 0.5) stood();
      // Standing in the room under the end is the person's: it is not taken back.
      if (frame !== 0 || Math.abs(gap) < 0.5 || (gap < 0 && room() > 0)) return;
      // Growth a glide's step short, or out of sight where nobody watches it glide: it stands
      // there at once.
      if (
        (!wayLeft && endReach({ gap, tail: tail(), stoodWith }) === "at-once") ||
        prefersReducedMotion() ||
        unwatched()
      ) {
        scrollOwn(element, end);
        at = element.scrollTop;
        readTop(element);
        stood();
        return;
      }
      gliding = element;
      // Said on it while it glides: a run's fold waits for it (`foldWork`).
      said(element, true);
      page?.addEventListener?.("visibilitychange", visibilityChanged);
      frame = requestAnimationFrame(step);
    },
    undo: () => {
      const element = viewport();
      if (element === null || !follows() || frame !== 0) return;
      scrollOwn(element, endOf(element));
      at = element.scrollTop;
      stood();
    },
    stop: () => {
      stopGlide();
      cancelAnimationFrame(owedFrame);
      owedFrame = 0;
      owed = 0;
    },
  };
  return follower;
}

/** Says on the list's scroll whether it glides; a stand-in for one (a test's) says nothing. */
function said(element: HTMLElement, gliding: boolean): void {
  if (typeof element.toggleAttribute === "function") {
    element.toggleAttribute(GLIDING_ATTRIBUTE, gliding);
  }
}

function outOfSight(): boolean {
  return typeof document !== "undefined" && document.visibilityState === "hidden";
}
