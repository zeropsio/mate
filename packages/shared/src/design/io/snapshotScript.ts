/**
 * The script a browser runs in a page to snapshot it for `snapshotToHtml`: each drawn element with
 * the properties that make its look (those that differ from what the browser gives that element
 * by itself and, when they are inherited, from its parent), at the values the browser computed.
 * A size stays only where the page sets one (its own `style`, or a rule of a stylesheet it can
 * read) or on a picture; everything else sizes itself as it did. What draws nothing (scripts,
 * hidden or fixed layers such as a cookie bar) is left out, and the walk stops at a bound.
 *
 * `snapshotPage` is sent as its own source text (`SNAPSHOT_SCRIPT`): it must reference nothing
 * outside itself. Its answer is JSON text.
 */

function snapshotPage(selector: string | null, limit: number): string {
  type Snap =
    | { text: string }
    | {
        tag: string;
        styles: Record<string, string>;
        attributes: Record<string, string>;
        children: Snap[];
        svg?: string;
      };

  const SKIPPED = new Set([
    "script",
    "style",
    "noscript",
    "template",
    "iframe",
    "object",
    "embed",
    "link",
    "meta",
    "head",
    "title",
    "canvas",
  ]);
  const REPLACED = new Set(["img", "svg", "video", "input", "textarea", "select"]);
  const INHERITED = new Set([
    "color",
    "font-family",
    "font-size",
    "font-style",
    "font-weight",
    "line-height",
    "letter-spacing",
    "word-spacing",
    "text-align",
    "text-indent",
    "text-transform",
    "white-space",
    "visibility",
    "list-style-type",
    "list-style-position",
    "direction",
    "text-shadow",
    "hyphens",
  ]);
  const SIZES = new Set(["width", "height", "min-width", "min-height", "max-width", "max-height"]);
  const LOOK = `
    display position top right bottom left z-index float clear flex-direction flex-wrap
    justify-content align-items align-content align-self justify-self flex-grow
    flex-shrink flex-basis order row-gap column-gap grid-template-columns
    grid-template-rows grid-column-start grid-column-end grid-row-start grid-row-end
    width height min-width min-height max-width max-height aspect-ratio padding-top
    padding-right padding-bottom padding-left margin-top margin-right margin-bottom
    margin-left border-top-width border-right-width border-bottom-width
    border-left-width border-top-style border-right-style border-bottom-style
    border-left-style border-top-color border-right-color border-bottom-color
    border-left-color border-top-left-radius border-top-right-radius
    border-bottom-right-radius border-bottom-left-radius background-color
    background-image background-size background-position background-repeat box-shadow
    opacity overflow-x overflow-y object-fit object-position transform filter
    backdrop-filter mix-blend-mode text-decoration-line vertical-align
  `
    .trim()
    .split(/\s+/u);

  // What an element is by itself in a screen: drawn in a shadow root, where none of the page's
  // rules reach and nothing is inherited, under the base styles a screen's Tailwind gives every
  // element (its preflight, MIT, in short), so a margin the browser gives a paragraph is kept.
  const host = document.createElement("div");
  host.style.cssText =
    "all:initial;position:fixed;visibility:hidden;width:0;height:0;overflow:hidden";
  document.documentElement.append(host);
  const shadow = host.attachShadow({ mode: "open" });
  const base = document.createElement("style");
  base.textContent =
    "*,::before,::after{box-sizing:border-box;margin:0;padding:0;border:0 solid}" +
    "h1,h2,h3,h4,h5,h6{font-size:inherit;font-weight:inherit}a{color:inherit;text-decoration:inherit}" +
    "b,strong{font-weight:bolder}ol,ul,menu{list-style:none}" +
    "img,svg,video,canvas,audio,iframe,embed,object{display:block;vertical-align:middle}img,video{max-width:100%;height:auto}" +
    "button,input,select,optgroup,textarea{font:inherit;color:inherit;letter-spacing:inherit;background-color:transparent;border-radius:0}" +
    "table{text-indent:0;border-color:inherit;border-collapse:collapse}";
  shadow.append(base);
  const defaults = new Map<string, CSSStyleDeclaration>();
  const defaultOf = (tag: string) => {
    let known = defaults.get(tag);
    if (!known) {
      const element = document.createElement(tag);
      shadow.append(element);
      known = getComputedStyle(element);
      defaults.set(tag, known);
    }
    return known;
  };

  // Which elements a readable stylesheet sizes: a rule with a width or height whose selector matches.
  const sizing: Array<{ selector: string; names: string[] }> = [];
  const readRules = (rules: CSSRuleList) => {
    for (const rule of rules) {
      if (rule instanceof CSSStyleRule) {
        const names = [...rule.style].filter((name) => SIZES.has(name));
        if (names.length > 0) sizing.push({ selector: rule.selectorText, names });
      } else if (rule instanceof CSSMediaRule) {
        if (matchMedia(rule.conditionText).matches) readRules(rule.cssRules);
      } else if ("cssRules" in rule && rule.cssRules instanceof CSSRuleList) {
        readRules(rule.cssRules);
      }
    }
  };
  for (const sheet of document.styleSheets) {
    try {
      readRules(sheet.cssRules);
    } catch {
      // Another site's stylesheet hides its rules: its sizes go unread.
    }
  }
  const sizedBy = (element: Element): Set<string> => {
    const out = new Set<string>();
    if (element instanceof HTMLElement || element instanceof SVGElement) {
      for (const name of SIZES) if (element.style.getPropertyValue(name)) out.add(name);
    }
    for (const rule of sizing) {
      try {
        if (element.matches(rule.selector)) for (const name of rule.names) out.add(name);
      } catch {
        // A selector this browser cannot match.
      }
    }
    return out;
  };

  let count = 0;
  const walk = (element: Element, parentStyle: CSSStyleDeclaration | null): Snap | null => {
    const tag = element.localName;
    if (SKIPPED.has(tag) || count >= limit) return null;
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden" || style.position === "fixed")
      return null;
    count++;
    const attributes: Record<string, string> = {};
    if (element instanceof HTMLImageElement && element.currentSrc) {
      attributes.src = element.currentSrc;
      attributes.alt = element.alt;
    }
    if (element instanceof HTMLAnchorElement && element.href) attributes.href = element.href;
    const placeholder = element.getAttribute("placeholder");
    if (placeholder) attributes.placeholder = placeholder;
    if (element instanceof HTMLInputElement) attributes.type = element.type;
    const fallback = defaultOf(tag === "body" ? "div" : tag);
    const sized = sizedBy(element);
    const styles: Record<string, string> = {};
    for (const name of LOOK) {
      const value = style.getPropertyValue(name);
      if (INHERITED.has(name)) {
        if (
          parentStyle
            ? parentStyle.getPropertyValue(name) === value
            : fallback.getPropertyValue(name) === value
        )
          continue;
      } else if (fallback.getPropertyValue(name) === value) continue;
      if (SIZES.has(name) && !REPLACED.has(tag) && !sized.has(name)) continue;
      styles[name] = value;
    }
    if (tag === "svg") {
      const markup = new XMLSerializer().serializeToString(element);
      if (markup.length <= 60_000)
        return {
          tag,
          styles,
          attributes,
          children: [],
          svg: markup.replace(/\s+on\w+="[^"]*"/gu, ""),
        };
      return null;
    }
    const children: Snap[] = [];
    for (const child of element.childNodes) {
      if (child.nodeType === Node.TEXT_NODE) {
        const text = child.textContent ?? "";
        if (text.trim() !== "") children.push({ text: text.slice(0, 4000) });
      } else if (child instanceof Element) {
        const snap = walk(child, style);
        if (snap) children.push(snap);
      }
    }
    return { tag, styles, attributes, children };
  };

  try {
    const root = selector ? document.querySelector(selector) : document.body;
    if (!root) return JSON.stringify({ error: "That element is not on the page." });
    const snap = walk(
      root,
      root === document.body ? null : getComputedStyle(root.parentElement ?? root),
    );
    return JSON.stringify({
      title: document.title,
      width: document.documentElement.clientWidth,
      truncated: count >= limit,
      snapshot: snap,
    });
  } finally {
    host.remove();
  }
}

/** The script as an expression a browser evaluates; its value is JSON text. */
export const snapshotScript = (selector: string | null = null, limit = 4000) =>
  `(${snapshotPage.toString()})(${JSON.stringify(selector)}, ${limit})`;
