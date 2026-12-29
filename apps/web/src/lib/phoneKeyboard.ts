/**
 * How far a phone's on-screen keyboard covers the page. Android shrinks the page for its keyboard
 * (`interactive-widget` in `index.html`); an iPhone lays its keyboard over the page and slides the
 * page up under it. What it covers is told to the styles as `--keyboard-inset`, and `data-keyboard`
 * on the document says one is up either way: the app ends where the keys begin (`--app-height`).
 */

/** Less than this is a browser's bar coming or going, not a keyboard. */
const KEYBOARD_MIN_PX = 120;

/** What the keys cover of a page `page` high, seen `seen` high at `scale`; 0 with no keyboard. */
export function keyboardInset(page: number, seen: number, scale: number): number {
  // Zoomed in, less of the page is seen with no keyboard up.
  if (Math.abs(scale - 1) > 0.01) return 0;
  const covered = Math.round(page - seen);
  return covered < KEYBOARD_MIN_PX ? 0 : covered;
}

const typesIn = (element: Element | null) =>
  element instanceof HTMLElement &&
  (element.isContentEditable || element.matches("input, textarea"));

/** Follows the keyboard from here on; only where a finger types. */
export function followPhoneKeyboard(): void {
  const view = window.visualViewport;
  if (!view || !window.matchMedia("(pointer: coarse)").matches) return;
  const root = document.documentElement;
  /** The page's height with no keyboard, for each way the phone is held. */
  const whole = new Map<number, number>();
  let told = 0;
  /** How much of the page the keys took, whichever way they took it. */
  let taken = 0;
  const read = () => {
    const inset = keyboardInset(window.innerHeight, view.height, view.scale);
    const width = window.innerWidth;
    whole.set(width, Math.max(whole.get(width) ?? 0, window.innerHeight));
    const lost = (whole.get(width) ?? 0) - window.innerHeight;
    const shrunk = lost >= KEYBOARD_MIN_PX;
    const typing = typesIn(document.activeElement);
    root.toggleAttribute("data-keyboard", typing && (inset > 0 || shrunk));
    if (inset !== told) {
      told = inset;
      if (inset === 0) root.style.removeProperty("--keyboard-inset");
      else root.style.setProperty("--keyboard-inset", `${String(inset)}px`);
    }
    const before = taken;
    taken = inset + (shrunk ? lost : 0);
    // What holds the field has just ended over the keys and may have left it under its edge.
    if (taken > before && typing) document.activeElement?.scrollIntoView({ block: "nearest" });
    // The app already ends over the keys: slid up as well, its head would leave the screen, and an
    // iPhone can leave it there after the keyboard is gone.
    if (view.scale === 1 && (view.offsetTop > 0 || window.scrollY > 0)) window.scrollTo(0, 0);
  };
  view.addEventListener("resize", read);
  view.addEventListener("scroll", read);
  document.addEventListener("focusin", read);
  document.addEventListener("focusout", () => requestAnimationFrame(read));
}
