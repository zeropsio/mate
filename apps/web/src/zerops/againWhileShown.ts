/**
 * A setting's read that nothing announces when another person changes it: read again when the tab
 * is shown again, and every few seconds while the setting stands on the screen.
 */
import { subscribeSecond } from "~/lib/secondTicker";

import { isTabShown, subscribeTabShown } from "./browserSignals";

/** How long another person's change of a setting may stay unseen on a screen that shows it. */
const AGAIN_AFTER_SECONDS = 15;

const PAGE = {
  isShown: isTabShown,
  subscribeShown: subscribeTabShown,
  subscribeSecond,
};

/** Asks `again` until the answer is called; a hidden tab asks nothing. */
export function againWhileShown(again: () => void, page: typeof PAGE = PAGE): () => void {
  let seconds = 0;
  const ask = () => {
    seconds = 0;
    if (page.isShown()) again();
  };
  const stops = [
    page.subscribeShown(ask),
    page.subscribeSecond(() => {
      if (++seconds >= AGAIN_AFTER_SECONDS) ask();
    }),
  ];
  return () => {
    for (const stop of stops) stop();
  };
}
