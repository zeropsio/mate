/**
 * A card that is a row of the conversation's list, whose height changes as what it says changes —
 * a fold opening, an answer box leaving, a line joining — takes each change as one eased step a
 * frame, by hand (`stepHeight`); the list places the rows under it, and the end it follows, in the
 * frame each step takes it. Left to the layout, a card that lost 148 px at once stood over a gap.
 *
 * A change is heard as the page's code makes it (a MutationObserver), before the browser lays the
 * page out: the card shows the height it stood at, and steps from there to its new one. What
 * changes its height with no code of the page's (a font, the width) takes it at once. A first
 * paint, reduced motion or a page out of sight never ease.
 */
import { createContext, type RefObject, useLayoutEffect } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cubicBezier, stepHeight } from "./stepHeight";

/** How long one change of the card's height takes: the strong ease-out's span for a few lines. */
const STEP_MS = 240;
const strongEaseOut = cubicBezier(0.23, 1, 0.32, 1);
/**
 * On the box while it steps its height: the list carries what the row grows by then in the frame it
 * grows (`useTimelineGrowth`), never as an arrival's glide, which left the card's foot under the
 * composer while a glide of the end was under way as it opened (1 open in 5, 2026-12-24).
 */
export const STEPS_ATTRIBUTE = "data-row-steps";
/** The card keeps what stands over its edges (a ring, a press's focus) and clips only its foot. */
const CLIP_FOOT = "inset(-48px -96px 0 -96px)";

/**
 * A box that steps its height stands around what is drawn here: what it holds moves no height of
 * its own (`ChangeCardBox`), or the two would step one card twice.
 */
export const RowHeightStepsCtx = createContext(false);

/**
 * `drawn`: the box stands in the page, so its steps start from its first height there. `duration`:
 * how long one change takes, the strong ease-out's span (`STEP_MS` unless the card has its own).
 */
export function useRowHeightSteps(
  boxRef: RefObject<HTMLElement | null>,
  drawn: boolean,
  duration: number = STEP_MS,
): void {
  useLayoutEffect(() => {
    const box = boxRef.current;
    if (!drawn || box === null || typeof MutationObserver === "undefined") return;
    if (typeof ResizeObserver === "undefined") return;
    // What steps is the card itself, the box's one child, so its own edge and ground go with the
    // step; a card that swaps for another (an ended run's row opening) steps the new one.
    const cardOf = () => (box.firstElementChild as HTMLElement | null) ?? box;
    let stood = box.getBoundingClientRect().height;
    let stepping: {
      readonly card: HTMLElement;
      readonly stop: () => void;
      readonly to: number;
    } | null = null;
    const natural = (card: HTMLElement) => {
      const shown = card.style.height;
      card.style.height = "";
      const height = box.getBoundingClientRect().height;
      card.style.height = shown;
      return height;
    };
    const release = (card: HTMLElement, height: number) => {
      card.style.height = "";
      card.style.clipPath = "";
      box.removeAttribute(STEPS_ATTRIBUTE);
      stepping = null;
      stood = height;
    };
    const heard = () => {
      const card = cardOf();
      if (stepping !== null && stepping.card !== card) {
        stepping.stop();
        release(stepping.card, stood);
      }
      const holds = natural(card);
      if (stepping !== null) {
        // Drawn again, stepping to where it goes already: it goes on.
        if (Math.abs(holds - stepping.to) < 0.5) return;
        stood = box.getBoundingClientRect().height;
        stepping.stop();
        stepping = null;
      }
      if (Math.abs(holds - stood) < 0.5) return;
      if (prefersReducedMotion() || document.visibilityState === "hidden") {
        release(card, holds);
        return;
      }
      const from = stood;
      card.style.clipPath = CLIP_FOOT;
      box.setAttribute(STEPS_ATTRIBUTE, "");
      stepping = {
        card,
        to: holds,
        stop: stepHeight({
          element: card,
          from,
          to: holds,
          duration,
          ease: strongEaseOut,
          done: () => release(card, holds),
        }),
      };
    };
    const changes = new MutationObserver(heard);
    // Its steps write the card's height, an attribute this does not hear.
    changes.observe(box, {
      childList: true,
      subtree: true,
      characterData: true,
      attributes: true,
      attributeFilter: ["class", "hidden", "open"],
    });
    // A height it takes with no code of the page's stands at once.
    const sizes = new ResizeObserver(() => {
      if (stepping === null) stood = box.getBoundingClientRect().height;
    });
    sizes.observe(box);
    return () => {
      changes.disconnect();
      sizes.disconnect();
      if (stepping !== null) {
        stepping.stop();
        release(stepping.card, stood);
      }
    };
  }, [boxRef, drawn, duration]);
}
