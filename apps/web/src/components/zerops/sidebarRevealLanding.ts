import { isCommandPaletteOpen } from "~/commandPaletteBus";

/** The row of a revealed Mate, which takes the focus and flashes once. */
export function revealedMateRow(root: HTMLElement | null, projectId: string): HTMLElement | null {
  return (
    root?.querySelector<HTMLElement>(
      `[data-zerops-mate-row="${projectId}"] [data-zerops-surface="sidebar-mate"]`,
    ) ?? null
  );
}

/**
 * One flash of the row a reveal landed on (`zerops-reveal-flash` in
 * `index.css`): while it rings, the focus ring of the control in it waits,
 * and takes over once it is done — one mark at a time.
 */
export function flashOnce(element: HTMLElement): void {
  element.removeAttribute("data-zerops-flash");
  // A reveal of the same row twice flashes it twice: the animation restarts.
  void element.offsetWidth;
  element.setAttribute("data-zerops-flash", "");
  element.addEventListener(
    "animationend",
    () => {
      element.removeAttribute("data-zerops-flash");
    },
    { once: true },
  );
}

/**
 * Focus a revealed row once nothing modal holds the focus: the palette
 * closing hands the focus back as it goes, and a row focused before that
 * would lose it at once.
 */
export function focusOnceFree(element: HTMLElement, then: () => void, frames = 0): void {
  if (isCommandPaletteOpen() && frames < 30) {
    requestAnimationFrame(() => {
      focusOnceFree(element, then, frames + 1);
    });
    return;
  }
  if (!element.isConnected) return;
  element.focus({ preventScroll: true });
  element.scrollIntoView({ block: "nearest" });
  then();
}
