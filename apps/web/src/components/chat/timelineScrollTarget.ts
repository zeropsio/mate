import { prefersReducedMotion } from "~/lib/reducedMotion";

// A gesture inside the timeline may belong to a nested tool result or code
// block. Only treat it as timeline navigation if it can chain to the outer list.
export function isTimelineScrollTarget(
  target: EventTarget | null,
  timeline: HTMLElement,
  deltaY: number,
): boolean {
  if (!(target instanceof Element) || !timeline.contains(target) || deltaY === 0) return false;

  for (
    let element: Element | null = target;
    element && element !== timeline;
    element = element.parentElement
  ) {
    const style = getComputedStyle(element);
    if (style.overflowY !== "auto" && style.overflowY !== "scroll") continue;

    // A scroller pinned to its foot at a fractional pixel ratio stands a
    // fraction short of it (the live card counts itself there within 1 px).
    const canScroll =
      deltaY < 0
        ? element.scrollTop > 0
        : element.scrollTop < element.scrollHeight - element.clientHeight - 1;
    if (
      canScroll ||
      style.overscrollBehaviorY === "contain" ||
      style.overscrollBehaviorY === "none"
    ) {
      return false;
    }
  }
  return true;
}

/**
 * Where a key lands, for the list: on the page itself (after a click on
 * message text the focus is the body, yet the browser scrolls the list), in
 * the list's content, on a control that takes Space, in editable text, or
 * somewhere else that scrolls on its own.
 */
type TimelineKeyTarget = "page" | "content" | "control" | "editable" | "elsewhere";

function resolveTimelineKeyTarget(
  target: EventTarget | null,
  timeline: HTMLElement,
): TimelineKeyTarget {
  if (!(target instanceof Element)) return "page";
  if (target.closest("input, textarea, select, [contenteditable]:not([contenteditable=false])"))
    return "editable";
  const document = timeline.ownerDocument;
  if (target === document.body || target === document.documentElement) return "page";
  if (!timeline.contains(target)) return "elsewhere";
  return target.closest("button, a[href], summary, [role=button]") ? "control" : "content";
}

const TIMELINE_UP_KEYS = new Set(["ArrowUp", "PageUp", "Home"]);
const TIMELINE_DOWN_KEYS = new Set(["ArrowDown", "PageDown", "End"]);

/** Which way a key scrolls the list, or null when it does not scroll it. */
function timelineScrollKeyDirection(input: {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly target: TimelineKeyTarget;
}): "up" | "down" | null {
  if (input.target === "editable" || input.target === "elsewhere") return null;
  if (input.key === " ") {
    if (input.target === "control") return null;
    return input.shiftKey ? "up" : "down";
  }
  if (TIMELINE_UP_KEYS.has(input.key)) return "up";
  if (TIMELINE_DOWN_KEYS.has(input.key)) return "down";
  return null;
}

/**
 * Which way a key scrolls the list, or null when it scrolls something else or
 * nothing. A key scrolls the nearest scroller around where it starts — the
 * focused element, or with the focus on the page, what was last clicked — so
 * a key that starts in a nested scroller (the live card, a tool's output)
 * moves the list only past that scroller's edge.
 */
export function timelineScrollKeyInput(input: {
  readonly key: string;
  readonly shiftKey: boolean;
  readonly target: EventTarget | null;
  readonly timeline: HTMLElement;
  /** What the person last pressed a pointer on inside the list, or null. */
  readonly lastPointerTarget: Element | null;
}): "up" | "down" | null {
  const target = resolveTimelineKeyTarget(input.target, input.timeline);
  const startsAt = target === "page" ? input.lastPointerTarget : input.target;
  if (startsAt === null) return null;
  const direction = timelineScrollKeyDirection({
    key: input.key,
    shiftKey: input.shiftKey,
    target,
  });
  if (direction === null) return null;
  return isTimelineScrollTarget(startsAt, input.timeline, direction === "up" ? -1 : 1)
    ? direction
    : null;
}

/**
 * Whether a wheel turn scrolls up or down at all: a sideways swipe over a wide
 * code block carries a pixel or two of vertical travel, and a Shift-held mouse
 * wheel scrolls a wide table sideways, neither a move of the list's.
 */
export function isVerticalWheel(
  wheel: Pick<WheelEvent, "deltaX" | "deltaY" | "shiftKey">,
): boolean {
  if (wheel.shiftKey) return false;
  return wheel.deltaY !== 0 && Math.abs(wheel.deltaY) > Math.abs(wheel.deltaX);
}

/** How long a mouse wheel's notch glides, as the browser glides it over the list itself. */
const MOUSE_WHEEL_GLIDE_MS = 150;
/** A trackpad's pixel deltas against the legacy `wheelDeltaY`: equal, or a third of it. */
const PRECISE_WHEEL_DELTA_RATIOS = [1, 3];

/**
 * Whether a wheel reports fine, continuous movement (a trackpad, a free-spinning wheel) that the
 * browser applies as it comes, rather than a mouse wheel's notches, which it glides.
 */
function isPreciseWheel(event: WheelEvent): boolean {
  if (event.deltaMode !== WheelEvent.DOM_DELTA_PIXEL) return false;
  const { wheelDeltaY } = event as WheelEvent & { wheelDeltaY?: number };
  return (
    wheelDeltaY === undefined ||
    PRECISE_WHEEL_DELTA_RATIOS.some((ratio) => Math.abs(wheelDeltaY + ratio * event.deltaY) < 1)
  );
}

interface WheelGlide {
  from: number;
  to: number;
  start: number;
  /** The `scrollTop` it last wrote: a move by anyone else since shifts the whole glide. */
  written: number;
  frame: number;
}

const glides = new WeakMap<HTMLElement, WheelGlide>();

function stopGlide(timeline: HTMLElement): WheelGlide | undefined {
  const glide = glides.get(timeline);
  if (!glide) return undefined;
  cancelAnimationFrame(glide.frame);
  glides.delete(timeline);
  return glide;
}

/** Glides `distance` px from where a glide under way is headed: the next notch retargets it. */
function glideBy(timeline: HTMLElement, distance: number): void {
  const current = stopGlide(timeline);
  const top = timeline.scrollTop;
  const base = current ? current.to + top - current.written : top;
  const glide: WheelGlide = {
    from: top,
    to: Math.max(0, Math.min(timeline.scrollHeight - timeline.clientHeight, base + distance)),
    start: performance.now(),
    written: top,
    frame: 0,
  };
  const step = (time: number) => {
    if (!timeline.isConnected) {
      stopGlide(timeline);
      return;
    }
    const drift = timeline.scrollTop - glide.written;
    glide.from += drift;
    glide.to += drift;
    const progress = Math.min(1, Math.max(0, (time - glide.start) / MOUSE_WHEEL_GLIDE_MS));
    timeline.scrollTop = glide.from + (glide.to - glide.from) * (1 - (1 - progress) ** 3);
    glide.written = timeline.scrollTop;
    if (progress < 1) glide.frame = requestAnimationFrame(step);
    else glides.delete(timeline);
  };
  glide.frame = requestAnimationFrame(step);
  glides.set(timeline, glide);
}

/**
 * A wheel over a control laid over the list (the turn strip beside it) scrolls the list, as it
 * would over the list itself: the browser scrolls only an ancestor of what the wheel is over. A
 * wheel another listener took (an open menu holding the page still) is left alone. The wheel is
 * handed to the list first, so every reader of the list's wheel (following the end, the placing
 * take-over) reads it as the person's; the move is written to `scrollTop`, not through the list's
 * own `scrollBy`, which marks a move as the list's. A trackpad's movement applies as it comes; a
 * mouse wheel's notch glides, as the list beside it does.
 */
export function forwardWheelToTimeline(event: WheelEvent, timeline: HTMLElement): void {
  if (event.defaultPrevented || event.ctrlKey || !isVerticalWheel(event)) return;
  event.preventDefault();
  event.stopPropagation();
  const handed = timeline.dispatchEvent(
    new WheelEvent("wheel", {
      bubbles: true,
      cancelable: true,
      deltaX: event.deltaX,
      deltaY: event.deltaY,
      deltaMode: event.deltaMode,
      clientX: event.clientX,
      clientY: event.clientY,
    }),
  );
  if (!handed) return;
  const pixelsPerUnit =
    event.deltaMode === WheelEvent.DOM_DELTA_LINE
      ? 16
      : event.deltaMode === WheelEvent.DOM_DELTA_PAGE
        ? timeline.clientHeight
        : 1;
  const distance = event.deltaY * pixelsPerUnit;
  if (isPreciseWheel(event) || prefersReducedMotion()) {
    stopGlide(timeline);
    timeline.scrollTop += distance;
    return;
  }
  glideBy(timeline, distance);
}

/** How long the wheel rests before its next event starts a new gesture. */
const WHEEL_GESTURE_IDLE_MS = 100;

export interface WheelGestureLatch {
  readonly at: number;
  readonly direction: "up" | "down";
  readonly targetsList: boolean;
}

/**
 * A wheel gesture's target is decided once, on its first event — and again
 * when the wheel turns the other way, which starts a new gesture: a card that
 * reaches its edge mid-gesture keeps the wheel's events. Whether the browser
 * hands the rest on to the list is told by the list moving (`wheelHandedToList`).
 */
export function latchWheelGesture(
  latch: WheelGestureLatch | null,
  { at, direction }: { readonly at: number; readonly direction: "up" | "down" },
  targetsList: () => boolean,
): WheelGestureLatch {
  if (latch !== null && latch.direction === direction && at - latch.at <= WHEEL_GESTURE_IDLE_MS) {
    return { at, direction, targetsList: latch.targetsList };
  }
  return { at, direction, targetsList: targetsList() };
}

/**
 * The list moved the wheel's way while a gesture latched to a nested scroller
 * ran: the browser carried it on past that scroller's edge (a trackpad's
 * momentum past the live card's top). From then the gesture is the list's —
 * the reader took the list, and the end gives them it. Null when nothing is
 * handed: no gesture, one the list already has, a rested wheel, a move the
 * other way or one the content's own change explains.
 */
export function wheelHandedToList(
  latch: WheelGestureLatch | null,
  move: {
    readonly at: number;
    readonly byPerson: boolean;
    readonly direction: "away" | "toward-end" | null;
  },
): WheelGestureLatch | null {
  if (latch === null || latch.targetsList || !move.byPerson || move.direction === null) return null;
  if (move.at - latch.at > WHEEL_GESTURE_IDLE_MS) return null;
  if ((move.direction === "away" ? "up" : "down") !== latch.direction) return null;
  return { at: move.at, direction: latch.direction, targetsList: true };
}
