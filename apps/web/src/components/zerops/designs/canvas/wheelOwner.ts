/**
 * Whose the wheel is over a design. A pinch (on a Mac a wheel with ctrl; ⌘ with a mouse's) is
 * never left to the browser, which would zoom the whole app: it is the canvas's whatever control
 * stands under it, and does nothing over a view that covers the canvas or a list opened from it.
 * A turn is a control's own; but over what stands on the design itself (a note, a hand's name),
 * with nothing in it to scroll, it moves the canvas, as it does beside it.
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
