/**
 * The script a browser runs in a page to snapshot it for `snapshotToHtml`: each drawn element with
 * the properties that make its look (those that differ from what the browser gives that element
 * by itself and, when they are inherited, from its parent), at the values the browser computed.
 * A size stays only where the page sets one (its own `style`, or a rule of a stylesheet it can
 * read) or on a picture; everything else sizes itself as it did. What draws nothing (scripts,
 * hidden or see-through layers) is left out, and the walk stops at a bound.
 *
 * A layer fixed to the window (a site's top bar) comes where it stands with the page at its top,
 * a drawing canvas as its picture, an inline drawing with the paint its page's rules gave each
 * shape, and the page's own fonts as the faces it loaded: their rules for the screen, their files
 * to be copied, or the Google Fonts sheet that names them.
 *
 * `snapshotPage` is sent as its own source text (`SNAPSHOT_SCRIPT`): it must reference nothing
 * outside itself. Its answer is JSON text.
 */

/**
 * The few pieces of a page the walk touches, typed by their shape: the script runs in a browser,
 * but this module is also read where no DOM is (the Mate's server sends it).
 */
interface Styles {
  readonly length: number;
  readonly display: string;
  readonly visibility: string;
  readonly position: string;
  readonly opacity: string;
  [index: number]: string;
  getPropertyValue(name: string): string;
}
interface Rule {
  readonly type: number;
  readonly selectorText?: string;
  readonly style?: Styles;
  readonly conditionText?: string;
  readonly cssRules?: ArrayLike<Rule>;
  readonly cssText: string;
  readonly href?: string;
  readonly parentStyleSheet?: Sheet | null;
}
interface Sheet {
  readonly href: string | null;
  readonly cssRules: ArrayLike<Rule>;
}
interface Item {
  readonly nodeType: number;
  readonly textContent: string | null;
}
interface Box {
  readonly top: number;
  readonly left: number;
  readonly width: number;
  readonly height: number;
}
interface El extends Item {
  readonly localName: string;
  readonly id: string;
  readonly childNodes: ArrayLike<Item>;
  readonly parentElement: El | null;
  readonly style: Styles & { cssText: string };
  readonly attributes: ArrayLike<{ readonly name: string }>;
  readonly currentSrc?: string;
  readonly alt?: string;
  readonly href?: string;
  readonly type?: string;
  /** A field's state as it stands: a choice chosen, an option picked. */
  readonly checked?: boolean;
  readonly selected?: boolean;
  readonly width?: number;
  readonly height?: number;
  getAttribute(name: string): string | null;
  /** The values as the page wrote them (`auto`, `15%`), where computed ones are pixels. */
  computedStyleMap?(): { get(name: string): { toString(): string } | null | undefined };
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  getBoundingClientRect(): Box;
  querySelectorAll(selector: string): ArrayLike<El>;
  querySelector(selector: string): El | null;
  closest?(selector: string): El | null;
  getBBox?(): { readonly x: number; readonly y: number };
  cloneNode(deep: boolean): El;
  matches(selector: string): boolean;
  append(child: unknown): void;
  prepend(child: unknown): void;
  remove(): void;
  attachShadow(init: { mode: "open" }): { append(child: unknown): void };
  toDataURL?(type: string, quality?: number): string;
  getContext?(kind: "2d"): {
    drawImage(image: El, x: number, y: number, w: number, h: number): void;
    getImageData(x: number, y: number, w: number, h: number): { data: ArrayLike<number> };
  } | null;
  textContent: string | null;
}
interface Face {
  readonly family: string;
  readonly weight: string;
  readonly style: string;
  readonly unicodeRange: string;
  readonly status: string;
}
interface Page {
  readonly document: {
    readonly body: El;
    readonly documentElement: El & { readonly clientWidth: number };
    readonly title: string;
    readonly compatMode: string;
    readonly baseURI: string;
    readonly styleSheets: ArrayLike<Sheet>;
    readonly fonts: Iterable<Face>;
    getAnimations?(): ReadonlyArray<{
      finish(): void;
      currentTime: number | null;
      readonly effect: { getTiming(): { readonly iterations: number } } | null;
    }>;
    createElement(tag: string): El;
    createElementNS(namespace: string, tag: string): El;
    getElementById(id: string): El | null;
    querySelector(selector: string): El | null;
    querySelectorAll(selector: string): ArrayLike<El>;
  };
  readonly innerHeight: number;
  readonly scrollX: number;
  readonly scrollY: number;
  getComputedStyle(element: El, pseudo?: string): Styles;
  requestAnimationFrame(run: () => void): number;
  __designCanvases?: Map<El, string>;
  matchMedia(query: string): { readonly matches: boolean };
  readonly XMLSerializer: new () => { serializeToString(node: El): string };
  readonly URL: new (address: string, base?: string) => { readonly href: string };
}

/**
 * The properties that make an element's look as a page draws it: those it inherits (said on a
 * child only where they differ from its parent's), then its own. The walker reads these, and a
 * copy as plain HTML writes these: one list of what a look is.
 */
export const INHERITED_LOOK: ReadonlyArray<string> = [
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
  // Small capitals: a heading set in them stays so (4.9).
  "font-variant-caps",
  "white-space",
  "list-style-type",
  "list-style-position",
  "direction",
  "text-shadow",
  "hyphens",
  "text-wrap-style",
  "caption-side",
  "border-collapse",
  "border-spacing",
  // How a page draws its letters' edges: thin light words on a dark ground (antialiased).
  "-webkit-font-smoothing",
  "visibility",
];
export const OWN_LOOK: ReadonlyArray<string> =
  "display position top right bottom left z-index float clear flex-direction flex-wrap justify-content align-items align-content align-self justify-self flex-grow flex-shrink flex-basis order row-gap column-gap grid-template-columns grid-template-rows grid-template-areas grid-column-start grid-column-end grid-row-start grid-row-end width height min-width min-height max-width max-height aspect-ratio padding-top padding-right padding-bottom padding-left margin-top margin-right margin-bottom margin-left border-top-width border-right-width border-bottom-width border-left-width border-top-style border-right-style border-bottom-style border-left-style border-top-color border-right-color border-bottom-color border-left-color border-top-left-radius border-top-right-radius border-bottom-right-radius border-bottom-left-radius border-image-source border-image-slice border-image-width border-image-outset border-image-repeat background-color background-image background-size background-position background-repeat background-clip mask-image mask-size mask-position mask-repeat mask-composite mask-clip mask-origin mask-mode box-shadow outline-width outline-style outline-color outline-offset opacity isolation overflow-x overflow-y object-fit object-position transform translate rotate scale filter backdrop-filter mix-blend-mode text-decoration-line vertical-align".split(
    " ",
  );

/** Elements written as themselves; any other becomes a `div`, or a `span` when it sits in words. */
export const KEPT = new Set<string>([
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "p",
  "a",
  "button",
  "ul",
  "ol",
  "li",
  "img",
  "section",
  "header",
  "footer",
  "nav",
  "main",
  "article",
  "aside",
  "span",
  "strong",
  "em",
  "b",
  "i",
  "u",
  "small",
  "br",
  "hr",
  "input",
  "textarea",
  "label",
  "select",
  "option",
  "blockquote",
  "figure",
  "figcaption",
  "table",
  "thead",
  "tbody",
  "tr",
  "td",
  "th",
  "code",
  "pre",
  "sup",
  "sub",
  "svg",
  "video",
]);

function snapshotPage(
  selector: string | null,
  limit: number,
  keptTags: ReadonlyArray<string>,
  inheritedLook: ReadonlyArray<string>,
  ownLook: ReadonlyArray<string>,
): string {
  const drawnAsItself = new Set(keptTags);
  const page = globalThis as unknown as Page;
  const document = page.document;
  const getComputedStyle = (element: El) => page.getComputedStyle(element);
  const TEXT = 3;
  const ELEMENT = 1;
  const STYLE_RULE = 1;
  const IMPORT_RULE = 3;
  const MEDIA_RULE = 4;
  const FONT_FACE_RULE = 5;
  const SVG_NS = "http://www.w3.org/2000/svg";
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
  ]);
  const REPLACED = new Set(["img", "svg", "video", "canvas", "input", "textarea", "select"]);
  const INHERITED = new Set(inheritedLook);
  const SIZES = new Set(["width", "height", "min-width", "min-height", "max-width", "max-height"]);
  const LOOK = [...inheritedLook, ...ownLook];
  // An inline drawing's paint, which a page's rules often set (`fill: currentColor`), as each
  // shape's own attributes: inherited, so said only where it differs from the shape's parent.
  const PAINT = [
    "fill",
    "fill-opacity",
    "fill-rule",
    "stroke",
    "stroke-width",
    "stroke-opacity",
    "stroke-linecap",
    "stroke-linejoin",
    "stroke-dasharray",
    "stroke-miterlimit",
    "clip-rule",
    "stop-color",
    "stop-opacity",
    "font-family",
    "font-size",
    "font-weight",
    "text-anchor",
    "clip-path",
    "mask",
    "filter",
  ];
  const PAINT_START: Record<string, string> = {
    "clip-path": "none",
    mask: "none",
    filter: "none",
    fill: "rgb(0, 0, 0)",
    "fill-opacity": "1",
    "fill-rule": "nonzero",
    stroke: "none",
    "stroke-width": "1px",
    "stroke-opacity": "1",
    "stroke-linecap": "butt",
    "stroke-linejoin": "miter",
    "stroke-dasharray": "none",
    "stroke-miterlimit": "4",
    "clip-rule": "nonzero",
    "stop-color": "rgb(0, 0, 0)",
    "stop-opacity": "1",
    "text-anchor": "start",
  };
  /** A page's own attributes on a drawing (its classes, a framework's marks): the paint says it now. */
  const FOREIGN =
    /^(class|style|role|tabindex|focusable|fit|on.*|data-.*|aria-.*|_.*|ng-.*|ng:.*)$/u;
  /** Not inherited: said on every element where it is not the start. */
  const OWN_PAINT = new Set(["stop-color", "stop-opacity", "clip-path", "mask", "filter"]);

  // Lengths at whole pixels, those of words as they are: a page's 395.047px is 395px here, its
  // 13.3333px type stays 13.3333px.
  const FINE = new Set(["font-size", "line-height", "letter-spacing", "word-spacing"]);
  const rounded = (name: string, value: string) =>
    value.replace(/(-?\d*\.\d+)px/gu, (_whole, number: string) => {
      const n = Number(number);
      const kept = FINE.has(name) ? n : Math.abs(n) < 2 ? Math.round(n * 2) / 2 : Math.round(n);
      return `${kept}px`;
    });
  const refOf = (value: string) =>
    value.replace(/url\(\s*["']?[^"')#]*(#[^"')]+)["']?\s*\)/gu, "url($1)");

  // Each motion that ends stands at its end (a heading fading in, a mark drawing itself): the
  // page as a person sees it once it settles. One that never ends stands at its start, not
  // caught halfway (a mark's blink).
  for (const animation of document.getAnimations?.() ?? []) {
    try {
      if (animation.effect?.getTiming().iterations === Infinity) animation.currentTime = 0;
      else animation.finish();
    } catch {
      // A motion that cannot be moved stays where it is.
    }
  }

  // What an element is by itself in a screen: drawn in a shadow root, where none of the page's
  // rules reach and nothing is inherited, under the base styles a screen's Tailwind gives every
  // element (its preflight, MIT, in short), so a margin the browser gives a paragraph is kept.
  const host = document.createElement("div");
  host.style.cssText = "all:initial;position:fixed;width:0;height:0;overflow:hidden";
  document.documentElement.append(host);
  const shadow = host.attachShadow({ mode: "open" });
  const base = document.createElement("style");
  base.textContent =
    "*,::before,::after{box-sizing:border-box;margin:0;padding:0;border:0 solid}" +
    "h1,h2,h3,h4,h5,h6{font-size:inherit;font-weight:inherit}a{color:inherit;text-decoration:inherit}" +
    "b,strong{font-weight:bolder}ol,ul,menu{list-style:none}" +
    "img,svg,video,canvas,audio,iframe,embed,object{display:block;vertical-align:middle}img,video{max-width:100%;height:auto}" +
    "button,input,select,optgroup,textarea{font:inherit;color:inherit;letter-spacing:inherit;background-color:transparent;border-radius:0}" +
    "table{text-indent:0;border-color:inherit;border-collapse:collapse}" +
    'code,kbd,samp,pre{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,"Liberation Mono","Courier New",monospace;font-size:1em}' +
    "small{font-size:80%}sub,sup{font-size:75%;line-height:0;position:relative;vertical-align:baseline}";
  shadow.append(base);
  const defaults = new Map<string, Styles>();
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

  // Which elements a readable stylesheet sizes: a rule with a width or height whose selector
  // matches. Its font faces and the font sheets it imports, for the fonts the page shows.
  const sizing: Array<{ selector: string; names: string[] }> = [];
  const faceRules: Array<{ rule: Rule; base: string }> = [];
  const fontSheets = new Set<string>();
  const FONT_SHEET = /^https:\/\/fonts\.googleapis\.com\/css2?\?/u;
  const readRules = (rules: ArrayLike<Rule>, sheetBase: string) => {
    for (const rule of Array.from(rules)) {
      if (rule.type === STYLE_RULE && rule.style && rule.selectorText) {
        const names = Array.from(rule.style).filter((name) => SIZES.has(name));
        if (names.length > 0) sizing.push({ selector: rule.selectorText, names });
      } else if (rule.type === FONT_FACE_RULE) {
        faceRules.push({ rule, base: sheetBase });
      } else if (rule.type === IMPORT_RULE && rule.href) {
        const address = new page.URL(rule.href, sheetBase).href;
        if (FONT_SHEET.test(address)) fontSheets.add(address);
      } else if (rule.type === MEDIA_RULE && rule.cssRules) {
        if (page.matchMedia(rule.conditionText ?? "all").matches)
          readRules(rule.cssRules, sheetBase);
      } else if (rule.cssRules) {
        readRules(rule.cssRules, sheetBase);
      }
    }
  };
  const foreignSheets = new Set<string>();
  for (const sheet of Array.from(document.styleSheets)) {
    const sheetBase = sheet.href ?? document.baseURI;
    if (FONT_SHEET.test(sheetBase)) fontSheets.add(sheetBase);
    try {
      readRules(sheet.cssRules, sheetBase);
    } catch {
      // Another site's stylesheet hides its rules: its sizes go unread, and the faces it names
      // are read from its address instead.
      if (sheet.href && !FONT_SHEET.test(sheet.href)) foreignSheets.add(sheet.href);
    }
  }
  for (const link of Array.from(document.querySelectorAll('link[rel~="stylesheet"][href]'))) {
    const address = link.href ?? "";
    if (FONT_SHEET.test(address)) fontSheets.add(address);
  }
  const sizedBy = (element: El): Set<string> => {
    const out = new Set<string>();
    if (element.style) {
      for (const name of SIZES) if (element.style.getPropertyValue(name)) out.add(name);
    }
    // An old page's own attributes (`<table width="85%">`) size it too.
    for (const name of ["width", "height"]) if (element.getAttribute(name)) out.add(name);
    for (const rule of sizing) {
      try {
        if (element.matches(rule.selector)) for (const name of rule.names) out.add(name);
      } catch {
        // A selector this browser cannot match.
      }
    }
    return out;
  };

  const families = new Set<string>();
  const familiesOf = (stack: string) =>
    stack
      .split(",")
      .map((name) => name.trim().replace(/^["']|["']$/gu, ""))
      .filter(Boolean);

  /** An inline drawing as its markup, each shape carrying the paint it was drawn in. */
  const drawing = (element: El, box: Box): string | null => {
    const copy = element.cloneNode(true);
    const shapes = [element, ...Array.from(element.querySelectorAll("*"))];
    const copies = [copy, ...Array.from(copy.querySelectorAll("*"))];
    // A shape used from elsewhere on the page (a sprite's symbol) comes along.
    const own = new Set(shapes.map((shape) => shape.id).filter(Boolean));
    const borrowed: El[] = [];
    for (const use of Array.from(element.querySelectorAll("use"))) {
      const reference = use.getAttribute("href") ?? use.getAttribute("xlink:href") ?? "";
      const id = reference.startsWith("#") ? reference.slice(1) : "";
      if (!id || own.has(id)) continue;
      const found = document.getElementById(id);
      if (found) {
        own.add(id);
        borrowed.push(found);
      }
    }
    if (borrowed.length > 0) {
      const defs = document.createElementNS(SVG_NS, "defs");
      for (const found of borrowed) {
        const taken = found.cloneNode(true);
        defs.append(taken);
        shapes.push(found, ...Array.from(found.querySelectorAll("*")));
        copies.push(taken, ...Array.from(taken.querySelectorAll("*")));
      }
      copy.prepend(defs);
    }
    const parentOf = new Map<El, Styles>();
    const hidden: El[] = [];
    shapes.forEach((shape, index) => {
      const target = copies[index]!;
      const style = getComputedStyle(shape);
      const parent = shape === element ? null : (parentOf.get(shape.parentElement!) ?? null);
      for (const name of PAINT) {
        const value = rounded(name, refOf(style.getPropertyValue(name)));
        if (!value) continue;
        const start = PAINT_START[name];
        const same = OWN_PAINT.has(name)
          ? value === start
          : parent
            ? parent.getPropertyValue(name) === style.getPropertyValue(name)
            : start === undefined
              ? !element.querySelector("text")
              : value === start;
        if (same) target.removeAttribute(name);
        else target.setAttribute(name, value);
      }
      // A transform a rule or the shape's own style gives it, about its origin, as its attribute.
      const transform = style.getPropertyValue("transform");
      if (
        shape !== element &&
        transform &&
        transform !== "none" &&
        (shape.getAttribute("style") !== null || shape.getAttribute("class") !== null)
      ) {
        const [x, y] = style
          .getPropertyValue("transform-origin")
          .split(" ")
          .map((part) => Number.parseFloat(part) || 0);
        const fill = /^(fill-box|border-box|content-box)$/u.test(
          style.getPropertyValue("transform-box"),
        );
        const box = fill && shape.getBBox ? shape.getBBox() : { x: 0, y: 0 };
        const ox = Math.round(((x ?? 0) + box.x) * 100) / 100;
        const oy = Math.round(((y ?? 0) + box.y) * 100) / 100;
        target.setAttribute(
          "transform",
          ox === 0 && oy === 0
            ? transform
            : `translate(${ox} ${oy}) ${transform} translate(${-ox} ${-oy})`,
        );
      }
      const opacity = style.opacity;
      if (opacity !== "1" && shape !== element) target.setAttribute("opacity", opacity);
      // A frame of a drawing's motion that shows nothing now draws nothing.
      if (
        shape !== element &&
        (opacity === "0" || style.display === "none") &&
        !shape.closest?.(
          "defs, clipPath, mask, pattern, symbol, marker, linearGradient, radialGradient",
        )
      )
        hidden.push(target);
      for (const attribute of Array.from(target.attributes).map((entry) => entry.name)) {
        if (FOREIGN.test(attribute)) target.removeAttribute(attribute);
      }
      parentOf.set(shape, style);
    });
    for (const target of hidden) target.remove();
    for (const target of Array.from(copy.querySelectorAll("style, script, title, desc, metadata")))
      target.remove();
    copy.setAttribute("width", String(Math.round(box.width)));
    copy.setAttribute("height", String(Math.round(box.height)));
    // Its numbers to a thousandth of its width: a drawing 24 wide keeps two places.
    const span =
      Number((copy.getAttribute("viewBox") ?? "").split(/[\s,]+/u)[2]) || box.width || 100;
    const places = Math.min(5, Math.max(1, Math.ceil(Math.log10(1000 / span))));
    const markup = new page.XMLSerializer()
      .serializeToString(copy)
      .replace(/<!--[\s\S]*?-->/gu, "")
      .replace(/>\s+(?=[<])/gu, ">")
      // Path data runs numbers together (`-.121.64` is two): a rounded one after a digit is
      // set apart, or it would join the number before it.
      .replace(/\d*\.\d+/gu, (number, at: number, whole: string) => {
        const kept = String(Number(Number(number).toFixed(places)));
        return number.startsWith(".") && /[\d.]/u.test(whole[at - 1] ?? "") ? ` ${kept}` : kept;
      });
    return markup.length <= 60_000 ? markup : null;
  };

  /** A drawing canvas as its picture; a blank one (a WebGL canvas that keeps nothing) is none. */
  const canvasPicture = (element: El): string | null => {
    const captured = page.__designCanvases?.get(element);
    if (captured) return captured;
    try {
      const probe = document.createElement("canvas");
      const context = probe.getContext?.("2d");
      if (!context) return null;
      context.drawImage(element, 0, 0, 8, 8);
      const pixels = context.getImageData(0, 0, 8, 8).data;
      let drawn = false;
      for (let at = 3; at < pixels.length; at += 4) if (pixels[at]! > 0) drawn = true;
      if (!drawn) return null;
      const picture = element.toDataURL?.("image/png") ?? "";
      return picture.length > 0 && picture.length <= 3_000_000 ? picture : null;
    } catch {
      // Another site's pictures drawn into it keep it unreadable.
      return null;
    }
  };

  // A layer fixed to the window comes where it stands with the page at its top; one at the
  // window's foot (a cookie bar, a chat button) is the site's own business, not its look.
  const lifted: Snap[] = [];
  const top = page.innerHeight / 2;

  /**
   * The properties that make an element's look: those not what it is by itself (`fallback`) and,
   * when inherited, not its parent's, unless it is `own` (the screen's root, a lifted layer);
   * sizes only those the page sets (`sized`; null: every one, as a picture's).
   */
  const lookOf = (
    style: Styles,
    fallback: Styles,
    parentStyle: Styles | null,
    own: boolean,
    sized: Set<string> | null,
  ) => {
    const styles: Record<string, string> = {};
    const plain = defaultOf("div");
    for (const name of LOOK) {
      const value = style.getPropertyValue(name);
      if (INHERITED.has(name)) {
        // A tag that sets it by itself (`code`'s face, `small`'s size) does not take its parent's.
        const setsItself = fallback.getPropertyValue(name) !== plain.getPropertyValue(name);
        if (setsItself) {
          if (fallback.getPropertyValue(name) === value) continue;
        } else {
          if (!own && parentStyle && parentStyle.getPropertyValue(name) === value) continue;
          if (!own && !parentStyle && fallback.getPropertyValue(name) === value) continue;
        }
      } else if (fallback.getPropertyValue(name) === value) continue;
      // A width or height is computed for every box: kept only where the page sets one. A
      // bound (`max-width`, `min-height`) not at its start is always somebody's, read or not.
      if ((name === "width" || name === "height") && sized !== null && !sized.has(name)) continue;
      styles[name] = rounded(name, value);
    }
    return styles;
  };

  /**
   * What a rule draws before or after an element's own content (a chip's words, a spacer, a
   * ground) as an element of its own; one that only widens where a press lands draws nothing.
   */
  const pseudoOf = (element: El, style: Styles, which: "::before" | "::after"): Snap | null => {
    const own = page.getComputedStyle(element, which);
    const content = own.getPropertyValue("content");
    if (!content || content === "none" || content === "normal" || own.display === "none")
      return null;
    // Its words: the strings it names (`"[" / ""` says "[", the rest is for a reader), the
    // quote marks its `quotes` give (none, or a language's own where it says auto) and the
    // attributes it reads, joined.
    const unescaped = (text: string) => text.replace(/\\(.)/gsu, "$1");
    const quotes = own.getPropertyValue("quotes");
    const marks =
      quotes === "none"
        ? []
        : [...quotes.matchAll(/"((?:[^"\\]|\\.)*)"/gu)].map((found) => unescaped(found[1]!));
    const [open, close] =
      quotes === "none" ? ["", ""] : [marks[0] ?? "\u201c", marks[1] ?? "\u201d"];
    const text = [
      ...(content.split(/\s\/\s/u)[0] ?? "").matchAll(
        /"((?:[^"\\]|\\.)*)"|\b(open-quote|close-quote)\b|attr\(\s*([\w-]+)\s*\)/gu,
      ),
    ]
      .map(([, words, mark, name]) =>
        words !== undefined
          ? unescaped(words)
          : mark === "open-quote"
            ? open
            : mark
              ? close
              : (element.getAttribute(name!) ?? ""),
      )
      .join("");
    const styles = lookOf(own, defaultOf("span"), style, false, null);
    for (const name of SIZES) if (styles[name] === "auto") delete styles[name];
    const drawn =
      text.trim() !== "" ||
      !/^(rgba\(0, 0, 0, 0\)|transparent)$/u.test(own.getPropertyValue("background-color")) ||
      own.getPropertyValue("background-image") !== "none" ||
      own.getPropertyValue("box-shadow") !== "none" ||
      ["top", "right", "bottom", "left"].some(
        (side) => own.getPropertyValue(`border-${side}-width`) !== "0px",
      );
    if (!drawn && /^(absolute|fixed)$/u.test(own.position)) return null;
    if (styles["font-family"])
      for (const name of familiesOf(styles["font-family"])) families.add(name);
    count++;
    return { tag: "span", styles, attributes: {}, children: text ? [{ text }] : [] };
  };

  let count = 0;
  // A page with no doctype lays out in quirks mode, where a line holding only a picture is as
  // tall as the picture. A screen never is: such a picture stands as a block, which is as tall.
  const quirks = document.compatMode === "BackCompat";
  const aloneOnItsLine = (element: El) => {
    const parent = element.parentElement;
    if (!parent || getComputedStyle(parent).display.startsWith("inline")) return false;
    const siblings = Array.from(parent.childNodes);
    const at = siblings.indexOf(element);
    const clear = (step: number) => {
      for (let index = at + step; index >= 0 && index < siblings.length; index += step) {
        const node = siblings[index]!;
        if (node.nodeType === TEXT) {
          if ((node.textContent ?? "").trim() !== "") return false;
        } else if (node.nodeType === ELEMENT) {
          const sibling = node as El;
          return (
            sibling.localName === "br" || !getComputedStyle(sibling).display.startsWith("inline")
          );
        }
      }
      return true;
    };
    return clear(-1) && clear(1);
  };
  const walk = (element: El, parentStyle: Styles | null, root = false): Snap | null => {
    const tag = element.localName;
    if (SKIPPED.has(tag) || count >= limit) return null;
    const style = getComputedStyle(element);
    if (style.display === "none" || style.visibility === "hidden" || style.opacity === "0")
      return null;
    const fixed = style.position === "fixed" && !root;
    let box: Box | null = null;
    if (fixed) {
      box = element.getBoundingClientRect();
      if (box.top >= top || box.width < 1 || box.height < 1) return null;
    }
    // A box of a pixel that hides what it holds is a reader's words only (`sr-only`): no look.
    if (style.getPropertyValue("overflow-x") !== "visible" && !REPLACED.has(tag)) {
      const own = element.getBoundingClientRect();
      if (own.width <= 1 && own.height <= 1) return null;
    }
    count++;
    const attributes: Record<string, string> = {};
    if (tag === "img" && element.currentSrc) {
      attributes.src = element.currentSrc;
      attributes.alt = element.alt ?? "";
    }
    // A link within the page itself (`#`, `#prices`) stays one: resolved, it would lead to wherever
    // the page was read from (a pasted page's is the canvas).
    if (tag === "a" && element.href) {
      const written = element.getAttribute("href") ?? "";
      attributes.href = written.startsWith("#") ? written : element.href;
    }
    const placeholder = element.getAttribute("placeholder");
    if (placeholder) attributes.placeholder = placeholder;
    if (tag === "input" && element.type) attributes.type = element.type;
    // A field keeps what makes it one: its group (`name`), what it answers (`value`), and
    // whether it is chosen as the page stands, typed in or not.
    if (tag === "input" || tag === "select" || tag === "textarea") {
      const name = element.getAttribute("name");
      if (name) attributes.name = name;
    }
    if (tag === "input" || tag === "option") {
      const value = element.getAttribute("value");
      if (value !== null) attributes.value = value;
    }
    if (tag === "input" && /^(radio|checkbox)$/u.test(element.type ?? "") && element.checked)
      attributes.checked = "";
    if (tag === "option" && element.selected) attributes.selected = "";
    if (tag === "td" || tag === "th") {
      for (const name of ["colspan", "rowspan"]) {
        const span = element.getAttribute(name);
        if (span && /^\d{1,3}$/u.test(span) && span !== "1") attributes[name] = span;
      }
    }
    const styles = lookOf(
      style,
      // A tag the writer draws as a `div` or `span` loses what it gives itself (`center`'s
      // centring, `cite`'s slant): measured against a `div`, that is said.
      defaultOf(tag === "body" || !drawnAsItself.has(tag) ? "div" : tag),
      parentStyle,
      root || fixed,
      REPLACED.has(tag) ? null : sizedBy(element),
    );
    if (styles["font-family"])
      for (const name of familiesOf(styles["font-family"])) families.add(name);
    // A page laid out content-box (a browser's own default) sizes inside its padding and border;
    // a screen lays out border-box: the sizes it sets are written as the box they make.
    if (style.getPropertyValue("box-sizing") === "content-box") {
      const length = (name: string) => Number.parseFloat(style.getPropertyValue(name)) || 0;
      const across =
        length("padding-left") +
        length("padding-right") +
        length("border-left-width") +
        length("border-right-width");
      const down =
        length("padding-top") +
        length("padding-bottom") +
        length("border-top-width") +
        length("border-bottom-width");
      for (const [name, extra] of [
        ["width", across],
        ["min-width", across],
        ["max-width", across],
        ["height", down],
        ["min-height", down],
        ["max-height", down],
      ] as const) {
        const value = styles[name];
        if (extra > 0 && value !== undefined && /^[\d.]+px$/u.test(value))
          styles[name] = `${Math.round((Number.parseFloat(value) + extra) * 100) / 100}px`;
      }
    }
    if (
      quirks &&
      (tag === "img" || tag === "svg" || tag === "canvas" || tag === "video") &&
      style.display === "inline" &&
      aloneOnItsLine(element)
    )
      styles.display = "block";
    // A field the browser draws itself (its `appearance` left to it) shows a thin rounded edge,
    // not the inset border its style names: written as drawn, the box keeping its size.
    const sides = ["top", "right", "bottom", "left"] as const;
    if (
      (tag === "input" || tag === "textarea") &&
      style.getPropertyValue("appearance") !== "none" &&
      sides.every((side) => style.getPropertyValue(`border-${side}-style`) === "inset")
    ) {
      for (const side of sides) {
        const width = Number.parseFloat(style.getPropertyValue(`border-${side}-width`)) || 0;
        const padding = Number.parseFloat(style.getPropertyValue(`padding-${side}`)) || 0;
        styles[`border-${side}-style`] = "solid";
        styles[`border-${side}-width`] = "1px";
        styles[`padding-${side}`] = `${Math.max(0, padding + width - 1)}px`;
      }
      for (const corner of ["top-left", "top-right", "bottom-right", "bottom-left"])
        if (style.getPropertyValue(`border-${corner}-radius`) === "0px")
          styles[`border-${corner}-radius`] = "2px";
    }
    // A side margin at auto or a share of its room, and a width as a share, are said as the page
    // wrote them: the page keeps its column centred, its widths in step, at any width it is
    // given. A share of the width is kept only where padding and edge stand inside it, as a
    // screen's do; else its pixels are what the page showed.
    const written = element.computedStyleMap?.();
    if (written && !fixed) {
      for (const name of ["margin-left", "margin-right"]) {
        const value = String(written.get(name) ?? "");
        if (value === "auto" || (value.endsWith("%") && Number.parseFloat(value) !== 0))
          styles[name] = value;
      }
      const inside =
        style.getPropertyValue("box-sizing") === "border-box" ||
        ["padding", "border"].every((box) =>
          sides.every(
            (side) =>
              (Number.parseFloat(
                style.getPropertyValue(
                  box === "border" ? `border-${side}-width` : `padding-${side}`,
                ),
              ) || 0) === 0,
          ),
        );
      if (inside)
        for (const name of ["width", "min-width", "max-width"]) {
          const value = String(written.get(name) ?? "");
          if (styles[name] !== undefined && /^[\d.]+%$/u.test(value)) styles[name] = value;
        }
    }
    // An old page's `<center>` centres the blocks in it too, as margins at auto do; a block with
    // side margins of its own keeps them (its cell is as wide as it and them).
    const centring = parentStyle?.getPropertyValue("text-align");
    if (
      centring === "-webkit-center" &&
      !style.display.startsWith("inline") &&
      !fixed &&
      style.getPropertyValue("margin-left") === "0px" &&
      style.getPropertyValue("margin-right") === "0px"
    ) {
      styles["margin-left"] = "auto";
      styles["margin-right"] = "auto";
    }
    if (styles["text-align"]?.startsWith("-webkit-"))
      styles["text-align"] = styles["text-align"].slice("-webkit-".length);
    if (fixed && box) {
      styles.position = "absolute";
      styles.top = `${Math.round(box.top + page.scrollY)}px`;
      styles.left = `${Math.round(box.left + page.scrollX)}px`;
      styles.width = `${Math.round(box.width)}px`;
      delete styles.right;
      delete styles.bottom;
      if (element.childNodes.length === 0) styles.height = `${Math.round(box.height)}px`;
    }
    const keep = (snap: Snap) => {
      if (!fixed) return snap;
      lifted.push(snap);
      return null;
    };
    if (tag === "svg") {
      const markup = drawing(element, element.getBoundingClientRect());
      return markup === null ? null : keep({ tag, styles, attributes, children: [], svg: markup });
    }
    if (tag === "canvas") {
      const picture = canvasPicture(element);
      if (picture === null) return null;
      const drawn = element.getBoundingClientRect();
      styles.width = `${Math.round(drawn.width)}px`;
      styles.height = `${Math.round(drawn.height)}px`;
      return keep({ tag: "img", styles, attributes: { src: picture, alt: "" }, children: [] });
    }
    const children: Snap[] = [];
    const before = REPLACED.has(tag) ? null : pseudoOf(element, style, "::before");
    if (before) children.push(before);
    // In code (`white-space: pre`) every space and line is the page's, even between two words.
    const spaced = /^(pre|break-spaces)/u.test(style.getPropertyValue("white-space"));
    for (const child of Array.from(element.childNodes)) {
      if (child.nodeType === TEXT) {
        const text = child.textContent ?? "";
        if (text.trim() !== "" || (spaced && text !== ""))
          children.push({ text: text.slice(0, 4000) });
        // A space alone still parts two words (a word, then code, then a word); between blocks the
        // writer leaves it out.
        else if (text !== "" && children.length > 0) children.push({ text: " " });
      } else if (child.nodeType === ELEMENT) {
        const snap = walk(child as El, style);
        if (snap) children.push(snap);
      }
    }
    const after = REPLACED.has(tag) ? null : pseudoOf(element, style, "::after");
    if (after) children.push(after);
    return keep({ tag, styles, attributes, children });
  };

  /** The faces the page loaded for the families it shows: their rules, files and sheets. */
  const fontsOf = () => {
    const loaded = Array.from(document.fonts).filter((face) => face.status === "loaded");
    const unquoted = (name: string) => name.trim().replace(/^["']|["']$/gu, "");
    const sheetFamilies = new Set<string>();
    for (const sheet of fontSheets) {
      for (const [, name] of sheet.matchAll(/family=([^:&]+)/gu))
        sheetFamilies.add(decodeURIComponent(name!.replaceAll("+", " ")));
    }
    const faces: Array<{ family: string; css: string; urls: string[] }> = [];
    const covered = new Set<string>(sheetFamilies);
    for (const { rule, base: sheetBase } of faceRules) {
      const family = unquoted(rule.style?.getPropertyValue("font-family") ?? "");
      if (!families.has(family) || sheetFamilies.has(family)) continue;
      const weight = rule.style?.getPropertyValue("font-weight") || "normal";
      const fontStyle = rule.style?.getPropertyValue("font-style") || "normal";
      const range = rule.style?.getPropertyValue("unicode-range") || "U+0-10FFFF";
      const source = rule.style?.getPropertyValue("src") ?? "";
      const urls: string[] = [];
      const css = rule.cssText.replace(
        /url\(\s*(["']?)([^"')]+)\1\s*\)/gu,
        (_whole, _quote: string, reference: string) => {
          const address = new page.URL(reference, sheetBase).href;
          urls.push(address);
          return `url("${address}")`;
        },
      );
      // A face that only names one the computer has (a metric-matched fallback) costs nothing;
      // one with files comes when the page used it.
      const used =
        urls.length === 0 ||
        loaded.some(
          (face) =>
            unquoted(face.family) === family &&
            face.weight === weight &&
            face.style === fontStyle &&
            face.unicodeRange.replace(/\s/gu, "").toUpperCase() ===
              range.replace(/\s/gu, "").toUpperCase(),
        );
      if (!used || !/url\(|local\(/u.test(source)) continue;
      faces.push({ family, css, urls });
      covered.add(family);
    }
    const missing = new Set<string>();
    for (const face of loaded) {
      const family = unquoted(face.family);
      if (families.has(family) && !covered.has(family)) missing.add(family);
    }
    return {
      faces: faces.slice(0, 24),
      imports: [...fontSheets].slice(0, 4),
      missing: [...missing],
      sheets: missing.size > 0 ? [...foreignSheets].slice(0, 6) : [],
    };
  };

  /**
   * The whole page's ground, under its body's margin too: the page's own (`html`), else its
   * body's, which a browser spreads over the window when the page has none, else the browser's
   * own canvas in the page's colour scheme (white, or dark on a dark page).
   */
  const groundOf = () => {
    const set = [document.documentElement, document.body]
      .map((each) => getComputedStyle(each).getPropertyValue("background-color"))
      .find((colour) => colour !== "" && colour !== "rgba(0, 0, 0, 0)");
    if (set) return set;
    const canvas = document.createElement("div");
    canvas.style.cssText = "background-color:Canvas";
    document.documentElement.append(canvas);
    const colour = getComputedStyle(canvas).getPropertyValue("background-color");
    canvas.remove();
    return colour;
  };

  try {
    const root = selector ? document.querySelector(selector) : document.body;
    if (!root) return JSON.stringify({ error: "That element is not on the page." });
    const snap = walk(
      root,
      root === document.body ? null : getComputedStyle(root.parentElement ?? root),
      true,
    );
    if (snap && "tag" in snap && lifted.length > 0) {
      if (!snap.styles.position) snap.styles.position = "relative";
      snap.children.push(...lifted);
    }
    return JSON.stringify({
      title: document.title,
      width: document.documentElement.clientWidth,
      // One element read: its own size, the screen it becomes is as large as it.
      size:
        root === document.body
          ? null
          : (() => {
              const box = root.getBoundingClientRect();
              return { width: Math.ceil(box.width), height: Math.ceil(box.height) };
            })(),
      truncated: count >= limit,
      snapshot: snap,
      ground: root === document.body ? groundOf() : null,
      fonts: fontsOf(),
    });
  } finally {
    host.remove();
  }
}

/**
 * Takes each drawing canvas's picture in the page's next frame, right after the page drew it: a
 * WebGL canvas keeps nothing between frames, so read later it is blank. Run a moment before the
 * snapshot, which uses what it took. At the size it shows, at most 1600 pixels wide.
 */
function captureCanvases(): number {
  const page = globalThis as unknown as Page;
  const taken = new Map<El, string>();
  page.__designCanvases = taken;
  const canvases = Array.from(page.document.querySelectorAll("canvas")).slice(0, 8);
  page.requestAnimationFrame(() => {
    for (const canvas of canvases) {
      try {
        const box = canvas.getBoundingClientRect();
        if (box.width < 2 || box.height < 2) continue;
        const scale = Math.min(1, 1600 / box.width);
        const picture = page.document.createElement("canvas") as El & {
          width: number;
          height: number;
        };
        picture.width = Math.round(box.width * scale);
        picture.height = Math.round(box.height * scale);
        const context = picture.getContext?.("2d");
        if (!context) continue;
        context.drawImage(canvas, 0, 0, picture.width, picture.height);
        const pixels = context.getImageData(0, 0, picture.width, picture.height).data;
        let drawn = false;
        for (let at = 3; at < pixels.length && !drawn; at += 64) if (pixels[at]! > 0) drawn = true;
        if (drawn) taken.set(canvas, picture.toDataURL?.("image/webp", 0.85) ?? "");
      } catch {
        // Another site's pictures drawn into it keep it unreadable.
      }
    }
  });
  return canvases.length;
}

/** The canvas step as an expression a browser evaluates, a moment before `snapshotScript`. */
export const canvasScript = () => `(${captureCanvases.toString()})()`;

/** The script as an expression a browser evaluates; its value is JSON text. */
export const snapshotScript = (selector: string | null = null, limit = 4000) =>
  `(${snapshotPage.toString()})(${JSON.stringify(selector)}, ${limit}, ${JSON.stringify([...KEPT])}, ${JSON.stringify(INHERITED_LOOK)}, ${JSON.stringify(OWN_LOOK)})`;
