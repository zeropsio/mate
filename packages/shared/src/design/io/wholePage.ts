/**
 * A page drawn wider than the window it is shown in (a 1440 page on a phone), as the page itself
 * decides it, in Play and in a folder or at a link alike: laid out for the window where its own
 * breakpoints carry it (it names some, and nothing stands beyond the window), as a phone shows a
 * site made for every width; else shown whole,
 * at the width it was drawn for, scaled down to the window (`zoom`) with its breakpoints scaled the
 * same, so it is laid out exactly as the canvas shows it. A window's own viewport does that by
 * itself at the top of a phone's browser; a frame (a link's, the player's) has none.
 *
 * Until it has decided the page stands unseen: it decides once its classes are built, and shown
 * whole, once they are built again for its width. A page drawn for a phone, or one as wide as its
 * window, is left alone. `designWhole` (a page global) names how much it is scaled: the folder's
 * presses size what they open over it by it.
 *
 * Shown whole it may stand shorter than the window: what it does not fill is its own ground. A
 * ground of a colour fills the window by itself; one of a picture (or a gradient) covers only
 * the page, and the rest takes the colour the folder read off the page's picture
 * (`DESIGN_GROUND`, the page global its pictures' ground gives), where there is one.
 */

/** A page drawn this wide or narrower is a phone's: it is never scaled. */
const PHONE_WIDEST = 600;
/** Tailwind's own breakpoints, in rem, which a design's theme may change. */
const BREAKPOINTS = { sm: 40, md: 48, lg: 64, xl: 80, "2xl": 96 };
/** How long a page waits for its classes before it is shown as it stands. */
const WAITS_MS = 2500;

export const WHOLE_PAGE_RUNTIME = `const designWhole = (() => {
  const root = document.documentElement;
  const said = /width\\s*=\\s*(\\d+)/.exec(document.querySelector('meta[name="viewport"]')?.content || "");
  const width = said ? Number(said[1]) : 0;
  const whole = { zoom: 1 };
  if (width <= ${String(PHONE_WIDEST)} || innerWidth >= width - 1) return whole;
  root.style.visibility = "hidden";
  const source = () => document.querySelector('style[type="text/tailwindcss"]');
  const built = () => [...document.querySelectorAll("style")].find((style) => style.type !== "text/tailwindcss" && /tailwindcss/.test(style.textContent));
  // The breakpoints the page's theme names, in rem: Tailwind's, which it may change or add to.
  const breakpoints = () => {
    const points = { ...${JSON.stringify(BREAKPOINTS)} };
    for (const found of (source()?.textContent || "").matchAll(/--breakpoint-([\\w-]+)\\s*:\\s*([\\d.]+)(rem|px)/g))
      points[found[1]] = Number(found[2]) / (found[3] === "px" ? 16 : 1);
    return points;
  };
  // A page made for every width names its breakpoints in its classes (md:grid-cols-12), and lays
  // itself out with nothing beyond the window. A display word its own box cuts on purpose is cut
  // so at every width: it never makes the page small.
  const holds = () => {
    if (root.scrollWidth > innerWidth + 1) return false;
    const names = Object.keys(breakpoints()).map((name) => name + ":");
    return [...document.querySelectorAll("[class]")].some((element) =>
      [...element.classList].some((each) => names.some((name) => each.startsWith(name) || each.startsWith("max-" + name))),
    );
  };
  let shown = false;
  const show = () => { if (shown) return; shown = true; requestAnimationFrame(() => { root.style.visibility = ""; dispatchEvent(new Event("resize")); }); };
  // Its breakpoints scaled as the page is: at 390 of a 1440 page, lg (1024) holds at 277.
  const scaleBreakpoints = (zoom) => {
    const sheet = source();
    if (!sheet) return false;
    const points = breakpoints();
    sheet.append("\\n@theme {" + Object.entries(points).map(([name, rem]) => " --breakpoint-" + name + ": " + (rem * zoom).toFixed(4) + "rem;").join("") + " }");
    return true;
  };
  const fit = () => {
    whole.zoom = innerWidth / width;
    root.style.zoom = String(whole.zoom);
    const body = document.body && getComputedStyle(document.body);
    if (typeof DESIGN_GROUND === "string" && body && body.backgroundImage !== "none" && ["transparent", "rgba(0, 0, 0, 0)"].includes(body.backgroundColor))
      root.style.backgroundColor = DESIGN_GROUND;
    // The design's way stands at its own size over the page.
    const way = document.getElementById("design-way");
    if (way) way.style.zoom = String(1 / whole.zoom);
  };
  let decided = false;
  const decide = () => {
    if (decided) return;
    decided = true;
    if (holds()) return show();
    const rules = built();
    if (scaleBreakpoints(innerWidth / width) && rules) {
      new MutationObserver(show).observe(rules, { childList: true, characterData: true, subtree: true });
      setTimeout(show, ${String(WAITS_MS)});
    } else show();
    fit();
    addEventListener("resize", () => { if (root.style.zoom) fit(); });
  };
  // Decided once its classes are built (Tailwind's sheet comes into the head) and its letters in.
  const ready = () => document.fonts.ready.then(() => {
    if (built() || !source()) return requestAnimationFrame(decide);
    const comes = new MutationObserver(() => { if (built()) { comes.disconnect(); requestAnimationFrame(decide); } });
    comes.observe(document.head, { childList: true, characterData: true, subtree: true });
    setTimeout(() => { comes.disconnect(); decide(); }, ${String(WAITS_MS)});
  });
  if (document.readyState === "complete") ready(); else addEventListener("load", ready, { once: true });
  return whole;
})();`;
