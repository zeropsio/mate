/**
 * A card that is a row of the conversation's list, whose height changes as what it says changes —
 * a fold opening, an answer box leaving, a line joining — takes each change as one eased step a
 * frame, by hand (`stepHeight`): each step waits for the list to have moved its rows for the last
 * one, and the rows the list is about to move ride that step. Left to the layout, the list heard a
 * shrinking card every other frame and its foot bounced (748 → 790 → 746 → 791 px after a plan's
 * Accept), and a card that lost 148 px at once stood over a gap for a frame.
 *
 * A change is heard as the page's code makes it (a MutationObserver), before the browser lays the
 * page out: the card shows the height it stood at, and steps from there to its new one. What
 * changes its height with no code of the page's (a font, the width) takes it at once. A first
 * paint, reduced motion or a page out of sight never ease.
 */
import { type RefObject, useLayoutEffect } from "react";

import { prefersReducedMotion } from "~/lib/reducedMotion";
import { cubicBezier, stepHeight, type CarriedRow } from "./stepHeight";

/** How long one change of the card's height takes: the strong ease-out's span for a few lines. */
const STEP_MS = 240;
const strongEaseOut = cubicBezier(0.23, 1, 0.32, 1);
/** Said on the card while it steps: what opens in place leaves its rows to it (`useOpensInPlace`). */
export const HEIGHT_STEPS_ATTRIBUTE = "data-height-steps";
/** The card keeps what stands over its edges (a ring, a press's focus) and clips only its foot. */
const CLIP_FOOT = "inset(-48px -96px 0 -96px)";

/** `drawn`: the box stands in the page, so its steps start from its first height there. */
export function useRowHeightSteps(boxRef: RefObject<HTMLElement | null>, drawn: boolean): void {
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
      box.removeAttribute(HEIGHT_STEPS_ATTRIBUTE);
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
      box.setAttribute(HEIGHT_STEPS_ATTRIBUTE, "");
      stepping = {
        card,
        to: holds,
        stop: stepHeight({
          element: card,
          from,
          to: holds,
          duration: STEP_MS,
          ease: strongEaseOut,
          carried: rowsCarried(box),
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
  }, [boxRef, drawn]);
}

/**
 * The rows the list moves as the card's row changes its height. Following its end, the list
 * re-pins to it: the card's row and every row over it in sight go with the step, and the rows
 * under it stand. Else the list keeps its place: the rows under the card go with its foot.
 */
function rowsCarried(box: HTMLElement): ReadonlyArray<CarriedRow> | null {
  const own = box.closest<HTMLElement>("[data-timeline-row-id]");
  const list = own?.closest<HTMLElement>(".timeline-legend-list") ?? null;
  if (own == null || list === null) return null;
  const follows =
    own.closest("[data-timeline-follows-end]") !== null &&
    !list.hasAttribute("data-timeline-holds-head");
  const ownTop = own.getBoundingClientRect().top;
  const sight = window.innerHeight;
  const carried: Array<CarriedRow> = [];
  for (const row of list.querySelectorAll<HTMLElement>("[data-timeline-row-id]")) {
    if (row !== own && (row.contains(own) || own.contains(row))) continue;
    const { top, bottom } = row.getBoundingClientRect();
    if (bottom < 0 || top > sight) continue;
    const over = row === own || top < ownTop;
    if (follows) carried.push({ row, direction: over ? 1 : 0 });
    else if (!over) carried.push({ row, direction: -1 });
  }
  return carried;
}
