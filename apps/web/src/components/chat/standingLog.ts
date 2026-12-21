/**
 * A run's log as its live card last painted it: what its settle's fold shuts over. The slot leaves
 * in the commit that ends the run, and the card gives the log its room at once: the browser clamps
 * the log's scroll to the taller box, its older lines come back into it and its newest go out at
 * its foot, all in one frame (81 px on a two-line reply, a scrollbar flashing beside them). Stood
 * where it was painted, no line of it moves: the head comes down over it, the newest lines the
 * last to go.
 */
import { noteScrollTop, scrollTopAsPainted } from "./runRoom";

export interface StandingLog {
  /** Its foot, from the top of its card. */
  readonly foot: number;
  readonly height: number;
  readonly scrollTop: number;
}

const logIn = (card: HTMLElement): HTMLElement | null =>
  card.querySelector<HTMLElement>(":scope > [data-run-above] > [data-run-scroll]");

/** The log over `card`'s line as it stands painted; null while it draws none. */
export function readStandingLog(card: HTMLElement): StandingLog | null {
  const log = logIn(card);
  if (log === null) return null;
  const box = log.getBoundingClientRect();
  if (box.height === 0) return null;
  return {
    foot: box.bottom - card.getBoundingClientRect().top,
    height: box.height,
    scrollTop: scrollTopAsPainted(log),
  };
}

/**
 * Stands `card`'s log at the height and on the lines it was painted with; `atFoot`, called once
 * its fold holds the room over the line, keeps its foot where that stood. Returns both and the undo.
 */
export function standLog(
  card: HTMLElement,
  stood: StandingLog,
): { readonly atFoot: () => void; readonly release: () => void } | null {
  const log = logIn(card);
  if (log === null) return null;
  log.style.flex = "none";
  log.style.height = `${stood.height}px`;
  return {
    atFoot: () => {
      const foot = log.getBoundingClientRect().bottom - card.getBoundingClientRect().top;
      log.style.marginBottom = `${foot - stood.foot}px`;
      log.scrollTop = stood.scrollTop;
      noteScrollTop(log);
    },
    release: () => {
      log.style.flex = "";
      log.style.height = "";
      log.style.marginBottom = "";
    },
  };
}
