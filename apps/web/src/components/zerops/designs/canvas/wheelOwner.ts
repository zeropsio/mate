/**
 * Whose the wheel is over a design. A pinch (on a Mac a wheel with ctrl; ⌘ with a mouse's) is
 * never left to the browser, which would zoom the whole app: it is the canvas's whatever control
 * stands under it, and does nothing over a view that covers the canvas or a list opened from it.
 * A turn is a control's own; but over what stands on the design itself (a note, a hand's name),
 * with nothing in it to scroll, it moves the canvas, as it does beside it.
 *
 * Two fingers on a screen are the same pinch: the canvas's on the stage, nobody's elsewhere in the
 * design's room (Play, the slides, the sheets, the bars, a menu opened from them), never the
 * browser's zoom of the app (`holdAppSize`, `keepGesture`).
 */

/**
 * What the wheel is over: the canvas (a page of the app only looked at too), a mark standing on
 * the design, a control of the canvas's, or a view that covers it (Play, the slides, Compare).
 * The last three say themselves by `data-canvas-chrome`: `design`, none and `cover`.
 */
type WheelOver = "canvas" | "design" | "control" | "cover";

/** The canvas's to move or zoom, the control's as the browser does it, or nobody's. */
export function wheelOwner(input: {
  readonly over: WheelOver;
  readonly pinch: boolean;
  /** Something between the pointer and the control's edge scrolls. */
  readonly scrolls: boolean;
}): "canvas" | "control" | "nobody" {
  const { over, pinch, scrolls } = input;
  if (over === "canvas") return "canvas";
  if (pinch) return over === "cover" ? "nobody" : "canvas";
  return over === "design" && !scrolls ? "canvas" : "control";
}

export const isPinch = (event: WheelEvent) => event.ctrlKey || event.metaKey;

const scrollsItself = (element: Element) =>
  element.scrollHeight > element.clientHeight &&
  /auto|scroll/u.test(getComputedStyle(element).overflowY);

/** Whose a wheel or a pinch is at the element it is over, on the canvas's stage. */
export function wheelOwnerAt(target: EventTarget | null, pinch: boolean) {
  const chrome = target instanceof Element ? target.closest("[data-canvas-chrome]") : null;
  if (chrome === null) return wheelOwner({ over: "canvas", pinch, scrolls: false });
  // A page of the app not in use is a look, the canvas's.
  if (
    chrome.hasAttribute("data-live-page") &&
    chrome.getAttribute("data-live-page-used") !== "true"
  )
    return wheelOwner({ over: "canvas", pinch, scrolls: false });
  const said = chrome.getAttribute("data-canvas-chrome");
  const over = said === "design" || said === "cover" ? said : "control";
  let scrolls = false;
  for (let at = target as Element | null; at !== null && !scrolls; at = at.parentElement) {
    scrolls = scrollsItself(at);
    if (at === chrome) break;
  }
  return wheelOwner({ over, pinch, scrolls });
}

/** Outside the stage, in the design's room or a list opened from it, a pinch does nothing. */
export const keepPinch = (event: WheelEvent) => {
  if (event.ctrlKey) event.preventDefault();
};

/** Safari says a pinch, of a trackpad or of two fingers, as gesture events: none is its zoom. */
export const keepGesture = (event: Event) => event.preventDefault();

const held = { count: 0, content: "" };

/**
 * While a design stands the app stays at its own size: the viewport allows no zoom, which Chrome
 * keeps to and which brings an app zoomed before back at once (nothing in the room could pinch it
 * back). Safari keeps no maximum against a pinch: `keepGesture` stops it there. Returns the letting
 * go; the last design gone, the viewport is as it was.
 */
export function holdAppSize(): () => void {
  const meta = document.querySelector<HTMLMetaElement>('meta[name="viewport"]');
  if (meta === null) return () => {};
  if (held.count++ === 0) {
    held.content = meta.content;
    meta.content = `${held.content}, maximum-scale=1`;
  }
  return () => {
    if (--held.count === 0) meta.content = held.content;
  };
}
