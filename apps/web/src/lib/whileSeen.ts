import { watchIntersections } from "./restingIntersections";

/**
 * Tells whether a person can see an element, now and as it changes: it is in view, and neither it
 * nor anything around it is hidden or wholly transparent. What moves without end (a stand-in's
 * sweep, a working face, the ring of work) moves only while it is seen.
 *
 * The browser runs a `transform` animation off the main thread only for what it paints. One it
 * does not paint it works out itself, frame by frame, for as long as it runs: one skeleton left
 * sweeping behind a picture already shown took a fifth of the main thread on a page nobody
 * touched, and the working faces scrolled out of the menu, or in its narrow twin that stands
 * transparent beside it, most of the rest (33 % with them, 1 % without, 2026-12-25).
 */
interface Watched {
  readonly tell: (seen: boolean) => void;
  inView: boolean;
  told: boolean | undefined;
}

const watched = new Map<Element, Watched>();

function weigh(target: Element, watch: Watched) {
  const seen =
    watch.inView && target.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  if (watch.told === seen) return;
  watch.told = seen;
  watch.tell(seen);
}

const watching = watchIntersections((entries) => {
  for (const entry of entries) {
    const watch = watched.get(entry.target);
    if (watch === undefined) continue;
    watch.inView = entry.isIntersecting;
    weigh(entry.target, watch);
  }
});

/** A fade moves no box, so the observer is not asked again: what it covered or showed is. */
function faded({ propertyName, target: around }: TransitionEvent) {
  if ((propertyName !== "opacity" && propertyName !== "visibility") || !(around instanceof Node))
    return;
  for (const [target, watch] of watched)
    if (watch.inView && around.contains(target)) weigh(target, watch);
}

/** Calls `tell` as `element` comes to be seen and as it no longer is, until the returned undo. */
export function whileSeen(element: Element, tell: (seen: boolean) => void): () => void {
  // Nowhere to ask (a test's page): it moves as if it were seen.
  if (watching === undefined) {
    tell(true);
    return () => {};
  }
  if (watched.size === 0)
    window.addEventListener("transitionend", faded, { capture: true, passive: true });
  watched.set(element, { tell, inView: false, told: undefined });
  watching.observe(element);
  return () => {
    watching.unobserve(element);
    watched.delete(element);
    if (watched.size === 0) window.removeEventListener("transitionend", faded, { capture: true });
  };
}

/** Marks an element `data-seen` while a person can see it, for the styles that move it. */
export function markSeen(element: Element): () => void {
  return whileSeen(element, (seen) => element.toggleAttribute("data-seen", seen));
}
