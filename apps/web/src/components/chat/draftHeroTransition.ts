import { prefersReducedMotion } from "~/lib/reducedMotion";

export const DRAFT_HERO_TRANSITION_ANIMATION_ID = "t3-draft-hero-transition";
export const DRAFT_HERO_TRANSITION_DURATION_MS = 180;
export const DRAFT_HERO_TRANSITION_EASING = "cubic-bezier(0.4, 0, 0.2, 1)";
/** The composer that goes from the draft's middle to its seat, as `foundation.css` captures it. */
const MOBILE_COMPOSER = "[data-mobile-composer]";

type ComposerViewTransition = {
  readonly finished: Promise<void>;
};

/** How far down the composer goes, as `foundation.css` moves both of its drawings. */
const TRAVEL = "--mobile-composer-travel";

let activeMobileComposerTransition: Promise<void> | null = null;

type ComposerViewTransitionDocument = Document & {
  startViewTransition?: (update: () => void | Promise<void>) => ComposerViewTransition;
};

export async function waitForDraftHeroTransition(): Promise<void> {
  const mobileComposerTransition = activeMobileComposerTransition;
  if (typeof document === "undefined" || typeof document.getAnimations !== "function") {
    await mobileComposerTransition;
    return;
  }

  const activeTransitions = document
    .getAnimations()
    .filter((animation) => animation.id === DRAFT_HERO_TRANSITION_ANIMATION_ID);

  await Promise.all([
    mobileComposerTransition,
    ...activeTransitions.map(async (animation) => {
      try {
        await animation.finished;
      } catch {
        // A cancelled transition is already safe to hand off.
      }
    }),
  ]);
}

/**
 * On a phone, the expanded composer goes to its seat as the first message is sent. Only the one
 * being left is a picture (`leaving`); the docked one takes presses at once (`arrived`) and starts
 * from where the other stood.
 */
export async function runMobileComposerTransition(
  update: () => void | Promise<void>,
): Promise<void> {
  if (typeof document === "undefined" || typeof window === "undefined") {
    await update();
    return;
  }

  const transitionDocument = document as ComposerViewTransitionDocument;
  const mobileViewport = window.matchMedia?.("(max-width: 639px)").matches ?? false;
  if (!mobileViewport || prefersReducedMotion() || !transitionDocument.startViewTransition) {
    await update();
    return;
  }

  let updateStarted = false;
  const root = transitionDocument.documentElement;
  const top = () => document.querySelector(MOBILE_COMPOSER)?.getBoundingClientRect().top;
  const runUpdate = async () => {
    if (updateStarted) return;
    updateStarted = true;
    const from = top();
    await update();
    const to = top();
    const travel = from === undefined || to === undefined ? 0 : to - from;
    root.style.setProperty(TRAVEL, `${String(travel)}px`);
    root.dataset.mobileComposerRouteTransition = "arrived";
  };
  let transitionFinished: Promise<void> | null = null;
  root.dataset.mobileComposerRouteTransition = "leaving";
  try {
    const transition = transitionDocument.startViewTransition(runUpdate);
    transitionFinished = transition.finished.catch(() => undefined);
    activeMobileComposerTransition = transitionFinished;
    try {
      await transition.finished;
    } catch {
      await runUpdate();
    }
  } catch {
    await runUpdate();
  } finally {
    if (activeMobileComposerTransition === transitionFinished) {
      activeMobileComposerTransition = null;
    }
    delete root.dataset.mobileComposerRouteTransition;
    root.style.removeProperty(TRAVEL);
  }
}
