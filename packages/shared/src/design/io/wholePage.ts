/**
 * A page drawn wider than the window it is shown in (a 1440 page on a phone), as the page itself
 * decides it, in Play and in a folder or at a link alike: laid out for the window where it holds
 * there (its own breakpoints carry it: no words cut, nothing beyond the window), else shown whole,
 * at the width it was drawn for, scaled down to the window (`zoom`) with its breakpoints scaled the
 * same, so it is laid out exactly as the canvas shows it. A window's own viewport does that by
 * itself at the top of a phone's browser; a frame (a link's, the player's) has none.
 *
 * Until it has decided the page stands unseen: it decides once its classes are built, and shown
 * whole, once they are built again for its width. A page drawn for a phone, or one as wide as its
 * window, is left alone. `designWhole` (a page global) names how much it is scaled: the folder's
 * presses size what they open over it by it.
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
  // Words cut by the window or by a box that clips them, or a page wider than the window: it does
  // not hold. A row that scrolls holds its words on purpose; a box of a pixel is for a reader.
  const holds = () => {
    const room = innerWidth + 1;
    if (root.scrollWidth > room) return false;
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let text = walker.nextNode(); text; text = walker.nextNode()) {
      if (!text.data.trim() || !text.parentElement) continue;
      range.selectNodeContents(text);
      const rects = [...range.getClientRects()].filter((rect) => rect.width > 0);
      if (rects.length === 0) continue;
      const left = Math.min(...rects.map((rect) => rect.left));
      const right = Math.max(...rects.map((rect) => rect.right));
      if (left < -1 || right > room) return false;
      for (let at = text.parentElement; at && at !== document.body; at = at.parentElement) {
        const style = getComputedStyle(at);
        if (style.overflowX === "visible") continue;
        if (style.overflowX === "auto" || style.overflowX === "scroll") break;
        const box = at.getBoundingClientRect();
        if (box.width <= 2) break;
        if (left < box.left - 1 || right > box.right + 1) return false;
      }
    }
    return true;
  };
  let shown = false;
  const show = () => { if (shown) return; shown = true; requestAnimationFrame(() => { root.style.visibility = ""; dispatchEvent(new Event("resize")); }); };
  // Its breakpoints scaled as the page is: at 390 of a 1440 page, lg (1024) holds at 277.
  const scaleBreakpoints = (zoom) => {
    const sheet = source();
    if (!sheet) return false;
    const points = { ...${JSON.stringify(BREAKPOINTS)} };
    for (const found of sheet.textContent.matchAll(/--breakpoint-([\\w-]+)\\s*:\\s*([\\d.]+)(rem|px)/g))
      points[found[1]] = Number(found[2]) / (found[3] === "px" ? 16 : 1);
    sheet.append("\\n@theme {" + Object.entries(points).map(([name, rem]) => " --breakpoint-" + name + ": " + (rem * zoom).toFixed(4) + "rem;").join("") + " }");
    return true;
  };
  const fit = () => {
    whole.zoom = innerWidth / width;
    root.style.zoom = String(whole.zoom);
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
