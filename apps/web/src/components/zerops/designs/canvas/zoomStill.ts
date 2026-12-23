/**
 * The view written to the canvas's world, and the one thing that keeps a zoom smooth over many
 * pages. Every page is a frame of its own process, and the browser asks each to draw again at
 * every new scale its frame is shown at: on a busy machine they fall behind what is drawn around
 * them. So while a zoom goes in, the pages stand still at the scale they had and a picture of them,
 * taken once, is what grows (an element-scoped view transition on `scope`, the layer that holds
 * the world under the names and the canvas's chrome); the names, edges and marks around it move
 * with the same view in the same task. When the hand rests, or the zoom comes back out past where
 * the picture was taken (the picture would leave the stage's edges bare), the world takes the view
 * and the pages draw once at it, sharp: a picture and the pages at its own scale show the same.
 * A pan, a zoom out and a browser without scoped view transitions write the world directly.
 */
import type { CanvasView } from "../designSession";

/** How long after the last change of a held zoom the hand counts as resting. */
const RESTS_AFTER_MS = 140;

/** The browser's element-scoped view transition, where it has one. */
type ScopedTransition = (update: () => void) => ViewTransition;
const scopedTransitionOf = (element: HTMLElement): ScopedTransition | null => {
  const start = (element as HTMLElement & { startViewTransition?: ScopedTransition })
    .startViewTransition;
  return typeof start === "function" ? start.bind(element) : null;
};

const transformOf = (view: CanvasView) =>
  `translate3d(${String(view.x)}px, ${String(view.y)}px, 0) scale(${String(view.zoom)})`;

/**
 * Writes each view to `world`; returns how to let go. `name` marks `scope` for its own rules.
 * One state machine: live (the world shows the view), taking (a picture asked for: the world
 * still shows the view until it is taken), held (the picture shows the view; the world stands at
 * the view it was taken at).
 */
export function zoomStill(
  scope: HTMLElement,
  world: HTMLElement,
  name: string,
  /** Told as the picture starts and stops standing for the world. */
  onHeld: (held: boolean) => void,
) {
  const transition = scopedTransitionOf(scope);
  const rules = document.createElement("style");
  scope.setAttribute("data-zoom-still", name);
  scope.append(rules);
  const pseudo = (part: string) => `[data-zoom-still="${name}"]::view-transition-${part}`;
  let state: "live" | "taking" | "held" = "live";
  let shown: CanvasView | null = null;
  let taken: CanvasView | null = null;
  let running: ViewTransition | null = null;
  let rest: ReturnType<typeof setTimeout> | undefined;
  /** The view written last. */
  let latest: CanvasView | null = null;
  /** The view the world showed as the frame the picture is taken in began. */
  let atCapture: CanvasView | null = null;

  const live = (view: CanvasView) => {
    world.style.transform = transformOf(view);
    shown = view;
  };
  /** The picture where the view puts what it shows: moved and scaled from where it was taken. */
  const hold = (view: CanvasView) => {
    const from = taken ?? view;
    const k = view.zoom / from.zoom;
    rules.textContent =
      `${pseudo("group(root)")}{animation:none;transform-origin:0 0;transform:translate(${String(view.x - from.x * k)}px,${String(view.y - from.y * k)}px) scale(${String(k)})}` +
      `${pseudo("old(root)")}{animation:none}` +
      // The live world under it stays out of sight, and the transition lasts until let go.
      `${pseudo("new(root)")}{animation:zoom-still-hold 1000000s linear}` +
      "@keyframes zoom-still-hold{from{opacity:0}to{opacity:0}}";
  };
  const letGo = (view: CanvasView | null) => {
    clearTimeout(rest);
    if (state === "held") onHeld(false);
    const was = running;
    state = "live";
    running = null;
    taken = null;
    if (view) live(view);
    rules.textContent = "";
    was?.skipTransition();
  };

  const write = (view: CanvasView, mayHold: boolean) => {
    const before = shown;
    if (state === "held" && taken) {
      if (view.zoom < taken.zoom) {
        letGo(view);
        return;
      }
      hold(view);
      clearTimeout(rest);
      rest = setTimeout(() => letGo(latest), RESTS_AFTER_MS);
      return;
    }
    live(view);
    if (!mayHold || state !== "live" || !transition || before === null) return;
    if (view.zoom <= before.zoom) return;
    // A zoom going in: the pages as they are now become the picture that grows.
    state = "taking";
    // The picture is taken as the next frame is drawn, after its animation callbacks: what the
    // world shows then is what the picture shows.
    atCapture = null;
    requestAnimationFrame(() => {
      atCapture = shown;
    });
    const started = transition(() => {
      if (state !== "taking" || latest === null) return;
      state = "held";
      taken = atCapture ?? shown;
      hold(latest);
      onHeld(true);
    });
    running = started;
    // Let go before it is taken (the hand rested at once): skipped, not failed.
    started.ready.catch(() => undefined);
    started.finished.finally(() => {
      // Ended by anything else (another transition, the layer gone): the world takes the view.
      if (running === started) letGo(latest);
    });
    rest = setTimeout(() => letGo(latest), RESTS_AFTER_MS);
  };

  return {
    /** `mayHold`: a zoom going in now may be shown as the picture (the person's own zoom). */
    write: (view: CanvasView, mayHold: boolean) => {
      latest = view;
      write(view, mayHold);
    },
    stop: () => {
      letGo(null);
      rules.remove();
      scope.removeAttribute("data-zoom-still");
    },
  };
}
