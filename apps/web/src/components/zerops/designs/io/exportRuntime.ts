/**
 * The script inside a screen's export frame (`EXPORT_RUNTIME`): once the page has drawn, it answers
 * what an export needs of the whole screen or one element in it, as the browser itself laid it out:
 *
 * - `svg`: the page as an SVG whose `<foreignObject>` holds it whole, every stylesheet, font and
 *   picture inside it, so a browser draws it again exactly, and nothing it loads leaves the file;
 * - `words`: where each line of words stands, for a PDF's text layer;
 * - `html` and `css`: the element's markup and the page's compiled CSS, Tailwind's included.
 *
 * The frame is sandboxed: it fetches its own pictures and fonts, as it loaded them, to put their
 * bytes in. `exportRuntime` is sent as its own source text: it must reference nothing outside itself.
 */
import { INHERITED_LOOK, OWN_LOOK } from "@t3tools/shared/design/io/snapshotScript";

import { withoutState } from "../photo/photoFolder.logic";

/** Marks every message of this protocol, both ways. */
export const EXPORT_PROTOCOL = "mate-design-export/1";

/** One line of words on the page, in the drawn area's pixels. */
export interface DrawnWords {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly size: number;
}

/** What the frame answers for a drawing. */
export interface Drawn {
  readonly svg: string;
  readonly width: number;
  readonly height: number;
  /** What the page holds, as a live frame measures it: the canvas stands a pictured page that tall. */
  readonly holds: number;
  readonly words: ReadonlyArray<DrawnWords>;
  /** The element's own markup, the body's for a whole screen; no script, no node marks. */
  readonly html: string;
  /** Asked for a copy: the element with its look written on it as plain CSS, no class. */
  readonly plain: string | null;
  /** Asked for SVG: the element as shapes and words a drawing tool opens (Figma, Illustrator). */
  readonly vector: string | null;
  /** What that SVG leaves out, as a person names it (`effects`, `masked layers`, `glass`); empty when nothing. */
  readonly vectorLacks: ReadonlyArray<string>;
  /** What moves on the page and stands still in a picture or a PDF: `shaders`, `effects`. */
  readonly moving: ReadonlyArray<string>;
  readonly css: string;
  /** The theme the page shows (`dark`); null for the base one. */
  readonly theme: string | null;
  /** The addresses of pictures, fonts and stylesheets that could not be put in: they draw as missing. */
  readonly missing: ReadonlyArray<string>;
  /** Each picture the element's markup names, by its address there, as data: for a copy that goes without the Mate. */
  readonly pictures: Readonly<Record<string, string>>;
}

function exportRuntime(
  protocol: string,
  nodeAttribute: string,
  inheritedLook: ReadonlyArray<string>,
  ownLook: ReadonlyArray<string>,
) {
  const post = (message: unknown) => parent.postMessage({ protocol, message }, "*");
  const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

  /** Tailwind's browser build writes its CSS into a style of its own; then fonts and pictures. */
  const settled = async () => {
    const began = Date.now();
    const compiled = () =>
      [...document.querySelectorAll("style")].some(
        (style) => style.type !== "text/tailwindcss" && /tailwindcss/u.test(style.textContent),
      );
    while (!compiled() && Date.now() - began < 6000) await wait(40);
    await document.fonts.ready;
    // A picture that cannot load draws as missing; waiting for it is all this is for.
    await Promise.allSettled([...document.images].map((image) => image.decode()));
    // Animation frames stop in a frame nobody sees; a moment lets the last layout land.
    await wait(60);
  };

  const toDataUrl = (blob: Blob) =>
    new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener("load", () => resolve(String(reader.result)));
      reader.addEventListener("error", () => reject(reader.error ?? new Error("unreadable")));
      reader.readAsDataURL(blob);
    });

  let missing = new Set<string>();
  const inlined = new Map<string, Promise<string>>();
  /**
   * A picture's or a font's bytes as a data address; one its site refuses keeps its own address,
   * which the drawing cannot load, and counts as missing.
   */
  const inline = (url: string) => {
    if (url.startsWith("data:")) return Promise.resolve(url);
    let known = inlined.get(url);
    if (!known) {
      known = fetch(url, { credentials: "omit" })
        .then((response) => (response.ok ? response.blob() : Promise.reject(new Error("refused"))))
        .then(toDataUrl, () => {
          missing.add(url);
          return url;
        });
      inlined.set(url, known);
    }
    return known;
  };

  const URL_IN_CSS = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gu;
  /** An address as CSS text writes it, its escapes read (a class's `\_` is an underscore). */
  const cssAddress = (written: string) =>
    written.replace(/\\([0-9a-fA-F]{1,6}\s?|[^\n])/gu, (_whole, escaped: string) =>
      /^[0-9a-fA-F]{1,6}\s?$/u.test(escaped)
        ? String.fromCodePoint(Number.parseInt(escaped, 16))
        : escaped,
    );
  const replaceAsync = async (
    text: string,
    pattern: RegExp,
    by: (match: RegExpExecArray) => Promise<string>,
  ) => {
    const parts: Array<string | Promise<string>> = [];
    let last = 0;
    for (const match of text.matchAll(pattern)) {
      parts.push(text.slice(last, match.index));
      parts.push(by(match as RegExpExecArray));
      last = match.index + match[0].length;
    }
    parts.push(text.slice(last));
    return (await Promise.all(parts)).join("");
  };

  /** A stylesheet's `@import`s put in, its relative addresses made whole. */
  const expandImports = async (css: string, base: string, depth: number): Promise<string> => {
    const absolute = css.replace(URL_IN_CSS, (whole, quote: string, url: string) => {
      if (url.startsWith("data:") || url.startsWith("#")) return whole;
      try {
        return `url(${quote}${new URL(url, base).href}${quote})`;
      } catch {
        return whole;
      }
    });
    return replaceAsync(
      absolute,
      /@import\s+(?:url\(\s*(['"]?)([^'")]+)\1\s*\)|(['"])([^'"]+)\3)[^;]*;/gu,
      async (match) => {
        const url = match[2] ?? match[4] ?? "";
        if (depth > 2 || /tailwindcss/u.test(url)) return "";
        // One its site refuses stays as written: the drawing goes without it.
        const response = await fetch(new URL(url, base).href, { credentials: "omit" }).then(
          (answer) => (answer.ok ? answer : null),
          () => null,
        );
        if (response === null) {
          missing.add(new URL(url, base).href);
          return match[0];
        }
        return expandImports(await response.text(), response.url, depth + 1);
      },
    );
  };

  const familyKey = (family: string) => family.replace(/['"]/gu, "").trim().toLowerCase();
  const rangeKey = (range: string) => range.replace(/\s+/gu, "").toUpperCase();

  /**
   * The CSS the drawing needs: the page's own styles, imports put in, and only the font faces the
   * page drew with, their files inside.
   */
  const pageCss = async () => {
    const styles = [...document.querySelectorAll("style")].filter(
      (style) => style.type !== "text/tailwindcss",
    );
    let css = (
      await Promise.all(
        styles.map((style) => expandImports(style.textContent, document.baseURI, 0)),
      )
    ).join("\n");
    const loaded = new Set(
      [...document.fonts]
        .filter((face) => face.status === "loaded")
        .map(
          (face) =>
            `${familyKey(face.family)}|${face.weight}|${face.style}|${rangeKey(face.unicodeRange)}`,
        ),
    );
    const loadedFamilies = new Set(
      [...document.fonts]
        .filter((face) => face.status === "loaded")
        .map((face) => familyKey(face.family)),
    );
    css = await replaceAsync(css, /@font-face\s*\{[^}]*\}/gu, async (match) => {
      const face = match[0];
      const read = (name: string) =>
        new RegExp(`${name}\\s*:\\s*([^;}]+)`, "iu").exec(face)?.[1]?.trim() ?? "";
      const family = familyKey(read("font-family"));
      const key = `${family}|${read("font-weight") || "normal"}|${read("font-style") || "normal"}|${rangeKey(read("unicode-range") || "U+0-10FFFF")}`;
      const used =
        loaded.has(key) ||
        (loadedFamilies.has(family) && !read("unicode-range")) ||
        (loadedFamilies.has(family) && /U\+0+-0*FF\b/iu.test(read("unicode-range")));
      if (!used) return "";
      return replaceAsync(face, URL_IN_CSS, async (url) => {
        const data = await inline(cssAddress(url[2]!));
        return data ? `url("${data}")` : url[0];
      });
    });
    // A drawing is drawn again inside its own picture, whose width (an element's, for one element)
    // is what its media queries would read: each is answered here, at the page's width, as the
    // page drew (a `lg:` look stays the page's own in a picture narrower than the page).
    css = css.replace(/@media([^{;]+)\{/gu, (rule, condition: string) =>
      condition.trim() === ""
        ? rule
        : `@media ${matchMedia(condition).matches ? "all" : "not all"} {`,
    );
    // Pictures the CSS names (`bg-[url(…)]`).
    return replaceAsync(css, URL_IN_CSS, async (match) => {
      const url = cssAddress(match[2]!);
      if (url.startsWith("data:") || url.startsWith("#") || !/^https?:/u.test(url)) return match[0];
      const data = await inline(url);
      return data ? `url("${data}")` : match[0];
    });
  };

  /** Only the font faces of the page's CSS, their files inside: a drawing's words keep their font. */
  const facesOf = (css: string) => (css.match(/@font-face\s*\{[^}]*\}/gu) ?? []).join("\n");

  /**
   * An address as the page resolves it. The frame is a srcdoc page, whose own address
   * (about:srcdoc) resolves nothing: its base is its host's. One that still makes no address stays
   * as written, and is then a picture that cannot be put in.
   */
  const whole = (address: string) => {
    try {
      return new URL(address, document.baseURI).href;
    } catch {
      return address;
    }
  };

  /** Each picture of an element, its address to its bytes as data. */
  const picturesOf = async (root: Element) => {
    const out = new Map<string, string>();
    const jobs: Array<Promise<void>> = [];
    for (const image of root.querySelectorAll("img")) {
      const source = image.currentSrc;
      if (source) jobs.push(inline(whole(source)).then((data) => void out.set(source, data)));
    }
    // A ground's picture (an icon drawn as a background) and a mask's too.
    for (const element of [root, ...root.querySelectorAll("*")]) {
      const look = getComputedStyle(element);
      for (const match of `${look.backgroundImage} ${look.maskImage}`.matchAll(
        /url\("([^"#][^"]*)"\)/gu,
      )) {
        const source = match[1]!;
        if (!out.has(source) && !source.startsWith("data:"))
          jobs.push(inline(whole(source)).then((data) => void out.set(source, data)));
      }
    }
    await Promise.all(jobs);
    return out;
  };

  /** A clone's pictures, as data. */
  const inlinePictures = async (root: Element) => {
    const jobs: Array<Promise<void>> = [];
    for (const image of root.querySelectorAll("img")) {
      const source = (image as HTMLImageElement).currentSrc || image.getAttribute("src") || "";
      image.removeAttribute("srcset");
      image.removeAttribute("loading");
      if (!source) continue;
      jobs.push(
        inline(whole(source)).then((data) => {
          if (data) image.setAttribute("src", data);
        }),
      );
    }
    for (const image of root.querySelectorAll("image")) {
      const source = image.getAttribute("href") ?? image.getAttribute("xlink:href") ?? "";
      if (!source || source.startsWith("data:")) continue;
      jobs.push(
        inline(whole(source)).then((data) => {
          if (data) image.setAttribute("href", data);
        }),
      );
    }
    for (const element of root.querySelectorAll<HTMLElement>("[style*='url(']")) {
      const style = element.getAttribute("style") ?? "";
      jobs.push(
        replaceAsync(style, URL_IN_CSS, async (match) => {
          // A reference into the page itself (an effect's filter, a mask) stays as it is.
          if (match[2]!.startsWith("#")) return match[0];
          const data = await inline(whole(match[2]!));
          return data ? `url("${data}")` : match[0];
        }).then((next) => element.setAttribute("style", next)),
      );
    }
    await Promise.all(jobs);
  };

  /** Every line of words under `root`, relative to `origin`. */
  const wordsOf = (root: Element, origin: DOMRect) => {
    const lines: Array<{
      text: string;
      x: number;
      y: number;
      width: number;
      height: number;
      size: number;
    }> = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    const range = document.createRange();
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const text = node.textContent ?? "";
      const parentElement = node.parentElement;
      if (!parentElement || text.trim() === "") continue;
      const style = getComputedStyle(parentElement);
      if (style.visibility === "hidden" || style.display === "none") continue;
      const size = Number.parseFloat(style.fontSize) || 16;
      const transform = style.textTransform;
      let line: (typeof lines)[number] | null = null;
      for (const match of text.matchAll(/\S+/gu)) {
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const rect = range.getBoundingClientRect();
        if (rect.width === 0) continue;
        const word =
          transform === "uppercase"
            ? match[0].toUpperCase()
            : transform === "lowercase"
              ? match[0].toLowerCase()
              : match[0];
        const x = rect.left - origin.left;
        const y = rect.top - origin.top;
        if (line && Math.abs(line.y - y) < size / 2) {
          line.text += ` ${word}`;
          line.width = x + rect.width - line.x;
        } else {
          line = { text: word, x, y, width: rect.width, height: rect.height, size };
          lines.push(line);
        }
      }
    }
    return lines;
  };

  /** Properties every element inherits: written on a child only where it differs from its parent. */
  const INHERITED = new Set(inheritedLook);

  /**
   * The element with its look written on each element as plain CSS (`style`), no class and no
   * stylesheet: a page it is pasted into shows it as drawn here, and keeps its own look.
   */
  /**
   * What the page's paint runtime drew in shadow roots (a shader's picture, grain, a script's
   * drawing) put into a copy of the page as plain elements, for every element of `original` that
   * has one: a copy of the markup carries no shadow root. `copy` is `original` cloned, untouched.
   */
  const withPaint = (original: Element, copy: Element) => {
    const originals = [original, ...original.querySelectorAll("*")];
    const copies = [copy, ...copy.querySelectorAll("*")];
    originals.forEach((element, index) => {
      const root = element.shadowRoot;
      const into = copies[index];
      if (!root || !into) return;
      const pieces: string[] = [];
      const shader = root.querySelector("canvas.paint") as HTMLCanvasElement | null;
      if (shader && shader.style.display !== "none" && shader.width > 0) {
        pieces.push(
          `<img alt="" src="${shader.toDataURL()}" style="position:absolute;inset:0;width:100%;height:100%;object-fit:fill;border-radius:inherit;z-index:-1;pointer-events:none">`,
        );
      }
      const grain = root.querySelector(".grain") as HTMLElement | null;
      if (grain && grain.style.display === "block") {
        pieces.push(
          `<div style="position:absolute;inset:0;border-radius:inherit;z-index:-1;pointer-events:none;mix-blend-mode:overlay;background-size:160px 160px;background-image:${grain.style.backgroundImage.replaceAll('"', "'")};opacity:${grain.style.opacity}"></div>`,
        );
      }
      const drawn = root.querySelector(".drawn");
      if (drawn && drawn.innerHTML.trim() !== "") pieces.push(drawn.innerHTML);
      if (pieces.length === 0) return;
      into.insertAdjacentHTML("afterbegin", pieces.join(""));
      const style = getComputedStyle(element);
      if (style.position === "static") (into as HTMLElement).style.position = "relative";
      (into as HTMLElement).style.isolation = "isolate";
    });
  };

  /**
   * The effect filters and masks an element and what it holds point at (`filter: url(#…)`, a text
   * mask's `mask-image: url(#…)`), in one hidden `<svg>` to put beside its markup: the page keeps
   * them at its end, a copy of one element would lose them.
   */
  const effectsFor = (element: Element) => {
    const ids = new Set<string>();
    for (const each of [element, ...element.querySelectorAll("*")]) {
      const look = getComputedStyle(each);
      for (const match of `${look.filter} ${look.maskImage}`.matchAll(/url\("?#([^")]+)"?\)/gu))
        ids.add(match[1]!);
    }
    const filters = [...ids].map((id) => document.getElementById(id)?.outerHTML ?? "").join("");
    return filters === ""
      ? ""
      : `<svg data-mate-effects="" aria-hidden="true" width="0" height="0" style="position:absolute;width:0;height:0;overflow:hidden">${filters}</svg>`;
  };

  /**
   * An element's look as CSS a person reads: a side that draws no edge says no style or colour,
   * an outline not drawn says nothing, and four sides that agree are said once.
   */
  const plainDeclarations = (said: Map<string, string>) => {
    const sides = ["top", "right", "bottom", "left"] as const;
    for (const side of sides) {
      const width = said.get(`border-${side}-width`);
      if (width !== undefined && width !== "0px") continue;
      // Its width stays where it is said: 0 takes away an edge the tag has by itself.
      said.delete(`border-${side}-style`);
      said.delete(`border-${side}-color`);
    }
    if ((said.get("outline-style") ?? "none") === "none") {
      for (const name of ["outline-width", "outline-style", "outline-color", "outline-offset"])
        said.delete(name);
    }
    const joined = (shorthand: string, names: ReadonlyArray<string>) => {
      const values = names.map((name) => said.get(name));
      if (values.some((value) => value === undefined)) return;
      const [top, right, bottom, left] = values as [string, string, string, string];
      for (const name of names) said.delete(name);
      said.set(
        shorthand,
        top === right && right === bottom && bottom === left
          ? top
          : top === bottom && right === left
            ? `${top} ${right}`
            : `${top} ${right} ${bottom} ${left}`,
      );
    };
    joined(
      "padding",
      sides.map((side) => `padding-${side}`),
    );
    joined(
      "margin",
      sides.map((side) => `margin-${side}`),
    );
    joined(
      "border-width",
      sides.map((side) => `border-${side}-width`),
    );
    joined(
      "border-style",
      sides.map((side) => `border-${side}-style`),
    );
    joined(
      "border-color",
      sides.map((side) => `border-${side}-color`),
    );
    joined("border-radius", [
      "border-top-left-radius",
      "border-top-right-radius",
      "border-bottom-right-radius",
      "border-bottom-left-radius",
    ]);
    return [...said].map(([name, value]) => `${name}: ${value}`).join("; ");
  };

  const plainHtml = (target: Element) => {
    // What each element is by itself, with none of the page's rules: drawn in a shadow root
    // whose host inherits nothing. (A frame of our own has no document inside this sandbox.)
    const probeHost = document.createElement("div");
    probeHost.style.cssText = "all:initial;position:fixed;width:0;height:0;overflow:hidden";
    document.body.append(probeHost);
    const probe = probeHost.attachShadow({ mode: "open" });
    const defaults = new Map<string, CSSStyleDeclaration>();
    const defaultOf = (tag: string) => {
      let known = defaults.get(tag);
      if (!known) {
        const element = document.createElementNS(
          tag === "svg" || tag === "path"
            ? "http://www.w3.org/2000/svg"
            : "http://www.w3.org/1999/xhtml",
          tag,
        );
        probe.append(element);
        known = getComputedStyle(element);
        defaults.set(tag, known);
      }
      return known;
    };
    // A parent whose inherited looks no tag has by itself: a child that does not take them sets
    // its own.
    const odd = document.createElement("div");
    odd.style.cssText =
      "color:rgb(1,2,3);font:italic 300 7px/3px probe-face;letter-spacing:3px;word-spacing:3px;text-align:right;text-transform:uppercase;text-indent:3px;white-space:pre;list-style:square inside;text-shadow:1px 1px rgb(1,2,3);visibility:visible";
    probe.append(odd);
    const oddParent = getComputedStyle(odd);
    const under = new Map<string, CSSStyleDeclaration>();
    const inheritedOf = (tag: string) => {
      let known = under.get(tag);
      if (!known) {
        const element = document.createElementNS(
          tag === "svg" || tag === "path"
            ? "http://www.w3.org/2000/svg"
            : "http://www.w3.org/1999/xhtml",
          tag,
        );
        odd.append(element);
        known = getComputedStyle(element);
        under.set(tag, known);
      }
      return known;
    };
    const clone = target.cloneNode(true) as Element;
    const originals = [target, ...target.querySelectorAll("*")];
    const copies = [clone, ...clone.querySelectorAll("*")];
    const written: Array<[Element, string]> = [];
    // The page's own scripts and sheets are no part of what is copied: its look is on each element.
    const dropped = copies.filter((copy) => /^(script|style|template|link)$/u.test(copy.localName));
    originals.forEach((original, index) => {
      const own = getComputedStyle(original);
      const parentStyle =
        original.parentElement && index > 0 ? getComputedStyle(original.parentElement) : null;
      const fallback = defaultOf(original.localName);
      const said = new Map<string, string>();
      for (const name of [...inheritedLook, ...ownLook]) {
        const value = own.getPropertyValue(name);
        if (INHERITED.has(name)) {
          // A tag that sets it by itself (a button's colour and face) does not take its parent's:
          // under a parent of odd looks it keeps its own, and that is what it is compared with.
          const under = inheritedOf(original.localName);
          const setsItself = under.getPropertyValue(name) !== oddParent.getPropertyValue(name);
          if (
            parentStyle && !setsItself
              ? parentStyle.getPropertyValue(name) === value
              : (setsItself ? under : fallback).getPropertyValue(name) === value
          )
            continue;
        } else if (fallback.getPropertyValue(name) === value) continue;
        // The box's own size only where the file sets it (its typed value is no `auto`), as the
        // file says it (a share stays a share): words and children size the rest.
        if (
          (name === "width" || name === "height") &&
          !/^(img|svg|video|canvas|input|iframe)$/u.test(original.localName)
        ) {
          const set = String(original.computedStyleMap?.().get(name) ?? "auto");
          if (set === "auto" || set === "") continue;
          said.set(name, set.endsWith("%") ? set : value);
          continue;
        }
        if (name === "inline-size" || name === "block-size") continue;
        if (
          name === "block-size" ||
          name === "inline-size" ||
          name.startsWith("min-block") ||
          name.startsWith("min-inline") ||
          name.startsWith("max-block") ||
          name.startsWith("max-inline") ||
          name.includes("-inline-") ||
          name.includes("-block-") ||
          name.endsWith("-inline") ||
          name.endsWith("-block") ||
          name === "perspective-origin" ||
          name === "transform-origin"
        )
          continue;
        said.set(name, value);
      }
      written.push([copies[index]!, plainDeclarations(said)]);
    });
    for (const [copy, style] of written) {
      copy.removeAttribute("class");
      copy.removeAttribute(nodeAttribute);
      if (style) copy.setAttribute("style", style);
      else copy.removeAttribute("style");
    }
    probeHost.remove();
    for (const each of dropped) each.remove();
    withPaint(target, clone);
    return clone.outerHTML + effectsFor(target);
  };

  const escapeXml = (text: string) =>
    text
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  const round = (value: number) => Math.round(value * 100) / 100;
  const clearColor = (color: string) =>
    color === "transparent" || /^rgba\([^)]*,\s*0\)$|\/\s*0\)$/u.test(color) || color === "";

  /** A corner's two radii, across and down. */
  type Corner = readonly [number, number];
  /**
   * A box with its four corners (top left, top right, bottom right, bottom left), as SVG draws
   * it: a rect when they agree, else a path. Corners too large for their sides shrink together,
   * as CSS shrinks them: a full radius on a wide box is a pill, half of each side an ellipse.
   */
  const boxShape = (
    x: number,
    y: number,
    w: number,
    h: number,
    radii: ReadonlyArray<number | Corner>,
    attributes: string,
  ) => {
    const corners = radii.map((r): Corner => (typeof r === "number" ? [r, r] : r));
    const [tl, tr, br, bl] = corners as unknown as [Corner, Corner, Corner, Corner];
    const fit = Math.min(
      1,
      w / (tl[0] + tr[0] || 1),
      w / (bl[0] + br[0] || 1),
      h / (tl[1] + bl[1] || 1),
      h / (tr[1] + br[1] || 1),
    );
    const [a, b, c, d] = [tl, tr, br, bl].map(
      ([across, down]) => [Math.max(0, across * fit), Math.max(0, down * fit)] as const,
    ) as unknown as [Corner, Corner, Corner, Corner];
    const same = [b, c, d].every((corner) => corner[0] === a[0] && corner[1] === a[1]);
    if (same) {
      return `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}"${a[0] > 0 && a[1] > 0 ? ` rx="${round(a[0])}" ry="${round(a[1])}"` : ""}${attributes}/>`;
    }
    const arc = ([across, down]: Corner, toX: number, toY: number) =>
      `A${round(across)} ${round(down)} 0 0 1 ${round(toX)} ${round(toY)}`;
    const path = `M${round(x + a[0])} ${round(y)}H${round(x + w - b[0])}${arc(b, x + w, y + b[1])}V${round(y + h - c[1])}${arc(c, x + w - c[0], y + h)}H${round(x + d[0])}${arc(d, x, y + h - d[1])}V${round(y + a[1])}${arc(a, x + a[0], y)}Z`;
    return `<path d="${path}"${attributes}/>`;
  };

  /** A computed corner radius (`8px`, `50%`, `10px 20px`) as its two radii on a box of `w` by `h`. */
  const cornerOf = (value: string, w: number, h: number): Corner => {
    const [across = "0", down = across] = value.trim().split(/\s+/u);
    const length = (part: string, side: number) =>
      part.endsWith("%") ? (side * Number.parseFloat(part)) / 100 : Number.parseFloat(part) || 0;
    return [length(across, w), length(down, h)];
  };

  /** Whether SVG says a ground as it is: pictures alone, or one linear gradient. */
  const groundSaid = (image: string) =>
    image === "none" ||
    linearGradient(image, "probe", 1, 1) !== null ||
    layersOf(image).every((layer) => layer.startsWith("url("));

  /**
   * The grounds SVG cannot say (a pattern of repeating gradients, a radial one, several layers),
   * each as the picture of itself the browser draws, at twice its size: what the drawing tool gets
   * is the ground as the page shows it, a picture where it can be no shape.
   */
  const groundPictures = async (
    shown: ReadonlyArray<Element>,
    pictures: ReadonlyMap<string, string>,
  ): Promise<ReadonlyMap<Element, string>> => {
    const out = new Map<Element, string>();
    const every = shown.flatMap((each) => [each, ...each.querySelectorAll("*")]);
    await Promise.all(
      every.map(async (element) => {
        const look = getComputedStyle(element);
        if (groundSaid(look.backgroundImage) || look.visibility === "hidden") return;
        const rect = element.getBoundingClientRect();
        if (rect.width < 1 || rect.height < 1) return;
        const image = look.backgroundImage.replace(
          /url\("([^"]+)"\)/gu,
          (whole, source: string) => `url("${pictures.get(source) ?? source}")`,
        );
        const ground = [
          `width:${rect.width}px`,
          `height:${rect.height}px`,
          `background-image:${image}`,
          `background-size:${look.backgroundSize}`,
          `background-position:${look.backgroundPosition}`,
          `background-repeat:${look.backgroundRepeat}`,
          `background-origin:${look.backgroundOrigin}`,
          `background-clip:${look.backgroundClip}`,
          `border-style:solid;border-color:transparent`,
          `border-width:${look.borderTopWidth} ${look.borderRightWidth} ${look.borderBottomWidth} ${look.borderLeftWidth}`,
          "box-sizing:border-box",
        ].join(";");
        const picture = `<svg xmlns="http://www.w3.org/2000/svg" width="${rect.width * 2}" height="${rect.height * 2}"><foreignObject width="${rect.width}" height="${rect.height}" transform="scale(2)"><div xmlns="http://www.w3.org/1999/xhtml" style="${escapeXml(ground)}"></div></foreignObject></svg>`;
        try {
          const drawn = new Image();
          drawn.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(picture)}`;
          await drawn.decode();
          const canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(rect.width * 2));
          canvas.height = Math.max(1, Math.round(rect.height * 2));
          canvas.getContext("2d")?.drawImage(drawn, 0, 0, canvas.width, canvas.height);
          out.set(element, canvas.toDataURL("image/png"));
        } catch {
          // A ground that will not draw stays out, as before.
        }
      }),
    );
    return out;
  };

  /**
   * Every turned, tilted or moved element of `shown` stood straight while the vector drawing is
   * made, each with the turn it had as an SVG matrix in the drawing's space (`origin` its top
   * left): a box's rects and its
   * words' rects are then its own, and its drawing is turned back as a group, as CSS turns it. A
   * drawing in an SVG keeps its own transforms; `restore` gives every element back its own.
   */
  const straightened = (shown: ReadonlyArray<Element>, origin: DOMRect) => {
    const every = shown
      .flatMap((each) => [each, ...each.querySelectorAll("*")])
      .filter((each) => !(each instanceof SVGElement) || each instanceof SVGSVGElement)
      .filter((each) => each.parentElement?.closest("svg") == null);
    const said = every.flatMap((element) => {
      const look = getComputedStyle(element);
      if (
        look.transform === "none" &&
        look.translate === "none" &&
        look.rotate === "none" &&
        look.scale === "none"
      )
        return [];
      return [
        {
          element: element as HTMLElement | SVGSVGElement,
          transform: look.transform,
          translate: look.translate,
          rotate: look.rotate,
          scale: look.scale,
          origin: look.transformOrigin,
        },
      ];
    });
    const kept = said.map(({ element }) => ({
      element,
      inline: ["transform", "translate", "rotate", "scale", "transition", "will-change"].map(
        (name) =>
          [
            name,
            element.style.getPropertyValue(name),
            element.style.getPropertyPriority(name),
          ] as const,
      ),
    }));
    for (const { element } of said) {
      element.style.setProperty("transition", "none", "important");
      for (const name of ["transform", "translate", "rotate", "scale"])
        element.style.setProperty(name, "none", "important");
      // What it held in place (an absolute or fixed child) stays held by it.
      element.style.setProperty("will-change", "transform", "important");
    }
    const turns = new Map<Element, string>();
    for (const each of said) {
      const rect = each.element.getBoundingClientRect();
      const length = (part: string | undefined, room: number) =>
        part === undefined
          ? 0
          : part.endsWith("%")
            ? (room * Number.parseFloat(part)) / 100
            : Number.parseFloat(part) || 0;
      const [ox, oy] = each.origin.split(/\s+/u);
      const pivotX = rect.left - origin.left + length(ox, rect.width);
      const pivotY = rect.top - origin.top + length(oy, rect.height);
      let matrix = new DOMMatrix().translate(pivotX, pivotY);
      if (each.translate !== "none") {
        const [tx, ty] = each.translate.split(/\s+/u);
        matrix = matrix.translate(length(tx, rect.width), length(ty, rect.height));
      }
      if (each.rotate !== "none") {
        const parts = each.rotate.split(/\s+/u);
        const angle = Number.parseFloat(parts.at(-1)!) * (parts.at(-1)!.endsWith("turn") ? 360 : 1);
        const axis =
          parts.length === 4
            ? parts.slice(0, 3).map(Number)
            : parts[0] === "x"
              ? [1, 0, 0]
              : parts[0] === "y"
                ? [0, 1, 0]
                : [0, 0, 1];
        matrix = matrix.rotateAxisAngle(axis[0], axis[1], axis[2], angle);
      }
      if (each.scale !== "none") {
        const [sx, sy = sx] = each.scale.split(/\s+/u).map(Number.parseFloat);
        matrix = matrix.scale(sx, sy);
      }
      if (each.transform !== "none") matrix = matrix.multiply(new DOMMatrix(each.transform));
      matrix = matrix.translate(-pivotX, -pivotY);
      if (!matrix.isIdentity)
        turns.set(
          each.element,
          `matrix(${[matrix.a, matrix.b, matrix.c, matrix.d, matrix.e, matrix.f].map((n) => Math.round(n * 10000) / 10000).join(" ")})`,
        );
    }
    const restore = () => {
      for (const { element, inline } of kept)
        for (const [name, value, priority] of inline) {
          if (name === "transition") continue;
          if (value === "") element.style.removeProperty(name);
          else element.style.setProperty(name, value, priority);
        }
      // Its own transition back only once it stands turned again: nothing is seen turning.
      if (kept.length > 0) void document.body.offsetWidth;
      for (const { element, inline } of kept) {
        const [, value, priority] = inline.find(([name]) => name === "transition")!;
        if (value === "") element.style.removeProperty("transition");
        else element.style.setProperty("transition", value, priority);
      }
    };
    return { turns, restore };
  };

  /** Each ground picture's own size, by its address on the page: what `auto` and cover size it by. */
  const naturalSizes = async (
    shown: ReadonlyArray<Element>,
    pictures: ReadonlyMap<string, string>,
  ): Promise<ReadonlyMap<string, readonly [number, number]>> => {
    const sources = new Set(
      shown
        .flatMap((each) => [each, ...each.querySelectorAll("*")])
        .flatMap((element) =>
          [...getComputedStyle(element).backgroundImage.matchAll(/url\("([^"]+)"\)/gu)].map(
            (found) => found[1]!,
          ),
        ),
    );
    const out = new Map<string, readonly [number, number]>();
    await Promise.all(
      [...sources].map(async (source) => {
        const picture = new Image();
        picture.src = pictures.get(source) ?? source;
        try {
          await picture.decode();
          if (picture.naturalWidth > 0)
            out.set(source, [picture.naturalWidth, picture.naturalHeight]);
        } catch {
          // One that will not decode is sized by its box, as before.
        }
      }),
    );
    return out;
  };

  /** A computed `background-image`'s layers, each whole, however many commas each holds. */
  const layersOf = (image: string): ReadonlyArray<string> => {
    const layers: string[] = [];
    let depth = 0;
    let from = 0;
    for (let at = 0; at < image.length; at++) {
      const char = image[at];
      if (char === "(") depth++;
      else if (char === ")") depth--;
      else if (char === "," && depth === 0) {
        layers.push(image.slice(from, at).trim());
        from = at + 1;
      }
    }
    layers.push(image.slice(from).trim());
    return layers;
  };

  /** A computed `linear-gradient(…)` as an SVG gradient over the box; null for any other image. */
  const linearGradient = (image: string, id: string, w: number, h: number) => {
    // One layer only: several (a grid of two) are no one gradient.
    if (layersOf(image).length > 1) return null;
    const match = /^linear-gradient\((.*)\)$/u.exec(image.trim());
    if (!match) return null;
    const parts = match[1]!.split(/,(?![^(]*\))/u).map((part) => part.trim());
    let angle = 180;
    // Its direction, and the colour space it mixes in after it (`to bottom right in oklab`).
    const first = parts[0]!;
    if (/^-?[\d.]+deg(\s|$)/u.test(first)) {
      angle = Number.parseFloat(first);
      parts.shift();
    } else if (first.startsWith("to ")) {
      const sides = new Set(first.slice(3).split(/\s+/u));
      // Towards a corner the line stands square to the diagonal between the other two, as CSS
      // draws it: 45° only in a square box.
      const corner = (Math.atan2(h, w) * 180) / Math.PI;
      angle = sides.has("top")
        ? sides.has("left")
          ? 360 - corner
          : sides.has("right")
            ? corner
            : 0
        : sides.has("bottom")
          ? sides.has("left")
            ? 180 + corner
            : sides.has("right")
              ? 180 - corner
              : 180
          : sides.has("left")
            ? 270
            : 90;
      parts.shift();
    } else if (first.startsWith("in ")) parts.shift();
    const radians = (angle * Math.PI) / 180;
    const half = Math.abs(w * Math.sin(radians)) / 2 + Math.abs(h * Math.cos(radians)) / 2;
    const cx = w / 2;
    const cy = h / 2;
    const dx = Math.sin(radians) * half;
    const dy = -Math.cos(radians) * half;
    const stops = parts.map((part, index) => {
      const at = /\s(-?[\d.]+)%$/u.exec(part);
      const color = at ? part.slice(0, at.index) : part;
      const offset = at ? Number(at[1]) / 100 : parts.length === 1 ? 0 : index / (parts.length - 1);
      return `<stop offset="${round(offset)}"${paint("stop-color", color.trim())}/>`;
    });
    return `<linearGradient id="${id}" gradientUnits="userSpaceOnUse" x1="${round(cx - dx)}" y1="${round(cy - dy)}" x2="${round(cx + dx)}" y2="${round(cy + dy)}">${stops.join("")}</linearGradient>`;
  };

  /**
   * A colour as a drawing tool reads it: sRGB hex, alpha apart. Tailwind writes oklch, which
   * Figma's and Illustrator's SVG readers do not know; one pixel painted and read back says it.
   */
  const colors = new Map<string, { hex: string; alpha: number }>();
  const pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true })!;
  const rgbOf = (color: string) => {
    let known = colors.get(color);
    if (known === undefined) {
      pixel.clearRect(0, 0, 1, 1);
      pixel.fillStyle = color;
      pixel.fillRect(0, 0, 1, 1);
      const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data;
      const hex = `#${[r, g, b].map((v) => v!.toString(16).padStart(2, "0")).join("")}`;
      known = { hex, alpha: round(a! / 255) };
      colors.set(color, known);
    }
    return known;
  };
  /** A colour attribute and, when it lets the ground through, its opacity beside it. */
  const paint = (name: "fill" | "stroke" | "stop-color" | "flood-color", color: string) => {
    const { hex, alpha } = rgbOf(color);
    const opacity =
      name === "stop-color"
        ? "stop-opacity"
        : name === "flood-color"
          ? "flood-opacity"
          : `${name}-opacity`;
    return ` ${name}="${hex}"${alpha < 1 ? ` ${opacity}="${alpha}"` : ""}`;
  };

  const metrics = new Map<string, { ascent: number; descent: number }>();
  const measure = document.createElement("canvas").getContext("2d")!;
  const fontMetrics = (font: string) => {
    let known = metrics.get(font);
    if (!known) {
      measure.font = font;
      const sample = measure.measureText("Hgy");
      known = { ascent: sample.fontBoundingBoxAscent, descent: sample.fontBoundingBoxDescent };
      metrics.set(font, known);
    }
    return known;
  };

  /**
   * The element as SVG shapes, as the browser laid it out: boxes with their grounds, gradients,
   * borders, corners and first shadow; pictures; inline drawings; words line by line at their
   * places, each word where it stands; its filters, clips and masks as SVG says them. What it
   * cannot say (a backdrop) it leaves; a turned or tilted box is drawn straight and turned back.
   */
  /** What paints an inline drawing's shape, said on it as an attribute, unless it is SVG's own default. */
  const DRAWING_PAINT = [
    "fill",
    "fill-opacity",
    "fill-rule",
    "stroke",
    "stroke-width",
    "stroke-opacity",
    "stroke-dasharray",
    "stroke-linecap",
    "stroke-linejoin",
    "stop-color",
    "stop-opacity",
    "opacity",
    "font-family",
    "font-size",
    "font-weight",
    "font-style",
    "letter-spacing",
    "text-anchor",
  ] as const;
  const DRAWING_PAINT_PLAIN: Readonly<Record<string, string>> = {
    "fill-opacity": "1",
    "fill-rule": "nonzero",
    "stroke-opacity": "1",
    "stroke-dasharray": "none",
    "stroke-linecap": "butt",
    "stroke-linejoin": "miter",
    "stop-opacity": "1",
    opacity: "1",
    "font-style": "normal",
    "letter-spacing": "normal",
    "text-anchor": "start",
  };
  /** The boxes a `::first-letter` can stand in. */
  const FIRST_LETTER_BLOCKS = "p, h1, h2, h3, h4, h5, h6, li, blockquote, div, figcaption, dd, dt";
  /**
   * Path data with each point at `x * a + e`, `y * d + f`: a stretch and a move, never a turn. An
   * arc's ellipse is stretched with it (its radii and turn anew, its sweep turned over by a
   * mirror). Null for data it cannot read.
   */
  const pathInPixels = (d: string, a: number, dd: number, e: number, f: number) => {
    const arity: Readonly<Record<string, string>> = {
      m: "xy",
      l: "xy",
      t: "xy",
      h: "x",
      v: "y",
      c: "xyxyxy",
      s: "xyxy",
      q: "xyxy",
      a: "rrtffxy",
      z: "",
    };
    const number = /^[\s,]*([-+]?(?:\d+\.?\d*|\.\d+)(?:[eE][-+]?\d+)?)/u;
    const flag = /^[\s,]*([01])/u;
    const out: string[] = [];
    let rest = d.trim();
    let first = true;
    while (rest !== "") {
      const command = /^[\s,]*([a-zA-Z])/u.exec(rest);
      if (!command) return null;
      rest = rest.slice(command[0].length);
      const name = command[1]!;
      const kind = arity[name.toLowerCase()];
      if (kind === undefined) return null;
      out.push(name);
      const absolute = name === name.toUpperCase();
      // Its numbers, as many groups as follow.
      for (;;) {
        if (kind === "" || !number.test(rest)) break;
        const values: number[] = [];
        for (const axis of kind) {
          const found = (axis === "f" ? flag : number).exec(rest);
          if (!found) return null;
          rest = rest.slice(found[0].length);
          values.push(Number(found[1]));
        }
        // The first move of the data is from nothing: moved as a place, relative or not.
        const placed = absolute || (first && name === "m");
        first = false;
        const x = (value: number) => round(value * a + (placed ? e : 0));
        const y = (value: number) => round(value * dd + (placed ? f : 0));
        if (kind === "rrtffxy") {
          const [rx, ry, turn, large, sweep, endX, endY] = values as [
            number,
            number,
            number,
            number,
            number,
            number,
            number,
          ];
          const angle = (turn * Math.PI) / 180;
          const p = a * Math.cos(angle) * rx;
          const q = -a * Math.sin(angle) * ry;
          const r = dd * Math.sin(angle) * rx;
          const t = dd * Math.cos(angle) * ry;
          const E = (p + t) / 2;
          const F = (p - t) / 2;
          const G = (r + q) / 2;
          const H = (r - q) / 2;
          const Q = Math.hypot(E, H);
          const R = Math.hypot(F, G);
          const along = (Math.atan2(H, E) + Math.atan2(G, F)) / 2;
          const sweepNow = a * dd < 0 ? 1 - sweep : sweep;
          out.push(
            `${round(Q + R)} ${round(Math.abs(Q - R))} ${round((along * 180) / Math.PI)} ${large} ${sweepNow} ${x(endX)} ${y(endY)}`,
          );
          continue;
        }
        out.push(values.map((value, at) => (kind[at] === "x" ? x(value) : y(value))).join(" "));
      }
    }
    return out.join(" ");
  };
  const vectorSvg = (
    targets: ReadonlyArray<Element>,
    origin: DOMRect,
    faces: string,
    pictures: ReadonlyMap<string, string>,
    ground: string | null,
    grounds: ReadonlyMap<Element, string>,
    turns: ReadonlyMap<Element, string>,
    natural: ReadonlyMap<string, readonly [number, number]>,
  ) => {
    let ids = 0;
    const defs: string[] = [];
    /**
     * An inline drawing placed where it stands: its own place and size give way to these (an
     * attribute said twice is no XML), its scale kept by a viewBox of its own size when it had
     * none, the page's own marks on it left out.
     */
    const placed = (drawing: Element, x: number, y: number, width: number, height: number) => {
      const copy = drawing.cloneNode(true) as Element;
      const ownWidth = Number.parseFloat(copy.getAttribute("width") ?? "");
      const ownHeight = Number.parseFloat(copy.getAttribute("height") ?? "");
      if (!copy.hasAttribute("viewBox") && ownWidth > 0 && ownHeight > 0)
        copy.setAttribute("viewBox", `0 0 ${ownWidth} ${ownHeight}`);
      for (const name of ["x", "y", "width", "height", "class", "style"])
        copy.removeAttribute(name);
      // Each shape with the paint the page's rules gave it (`fill-surface`, `stroke-ink`, a label's
      // face): a drawing tool reads no classes, and without them a shape is black.
      const shapes = [drawing, ...drawing.querySelectorAll("*")];
      // A joined shape goes out as its outline: its parts, unseen, are for the canvas alone.
      const parts: Element[] = [];
      [copy, ...copy.querySelectorAll("*")].forEach((each, index) => {
        const original = shapes[index];
        if (
          original?.parentElement?.hasAttribute("data-join") === true &&
          !original.hasAttribute("data-joined")
        ) {
          parts.push(each);
        }
        if (original && original !== drawing) {
          const look = getComputedStyle(original);
          const tag = original.localName;
          for (const name of DRAWING_PAINT) {
            // Each said where it does something: a face on words, a stop's colour on a stop.
            if (name.startsWith("stop-") !== (tag === "stop")) continue;
            if (
              /^(font|letter|text-anchor)/u.test(name) &&
              tag !== "text" &&
              tag !== "tspan" &&
              tag !== "textPath"
            )
              continue;
            const value = look.getPropertyValue(name);
            if (value !== "" && value !== DRAWING_PAINT_PLAIN[name])
              each.setAttribute(name, name === "font-family" ? value.replaceAll('"', "'") : value);
          }
          if (look.mixBlendMode !== "normal")
            each.setAttribute("style", `mix-blend-mode:${look.mixBlendMode}`);
          else each.removeAttribute("style");
          each.removeAttribute("class");
        }
        for (const attribute of [...each.attributes]) {
          if (attribute.name.startsWith("data-")) each.removeAttribute(attribute.name);
        }
      });
      for (const part of parts) part.remove();
      [copy, ...copy.querySelectorAll("*")].forEach((each, index) => {
        const original = shapes[index];
        if (original instanceof SVGGraphicsElement) inPixels(drawing, original, each);
      });
      // Its currentColor as the page computed it: the classes that set it stay behind.
      copy.setAttribute("color", getComputedStyle(drawing).color);
      copy.setAttribute("x", String(round(x)));
      copy.setAttribute("y", String(round(y)));
      copy.setAttribute("width", String(round(width)));
      copy.setAttribute("height", String(round(height)));
      // What it draws past its own box (an outline's outer half) shows as the page shows it: a
      // drawing inside a drawing is cut at its box unless it says otherwise.
      const look = getComputedStyle(drawing);
      if (look.overflowX === "visible" && look.overflowY === "visible")
        copy.setAttribute("overflow", "visible");
      return new XMLSerializer().serializeToString(copy);
    };
    /**
     * A shape whose outline keeps its width however the drawing is stretched (a joined shape's,
     * drawn in a 1 x 1 box stretched to its size): a file says that only to a browser, at the
     * size it was drawn, and a drawing tool reads the width in the box's own units. Its geometry
     * is written in the drawing's pixels, undone by a transform the box's stretch cancels, so its
     * outline is that many pixels at any size, everywhere. A shape inside a turn or a skew stays.
     */
    const inPixels = (drawing: Element, shape: SVGGraphicsElement, copy: Element) => {
      if (getComputedStyle(shape).vectorEffect !== "non-scaling-stroke") return;
      if (shape.parentElement !== drawing || shape.hasAttribute("transform")) return;
      // From the shape's own units to the pixels of the drawing's box, which the box's viewBox
      // stretches them by.
      const own = shape.getScreenCTM();
      if (!own) return;
      const box = drawing.getBoundingClientRect();
      const m = new DOMMatrix([own.a, own.b, own.c, own.d, own.e - box.left, own.f - box.top]);
      if (Math.abs(m.b) > 1e-9 || Math.abs(m.c) > 1e-9 || m.a === 0 || m.d === 0) return;
      const x = (value: number) => round(value * m.a + m.e);
      const y = (value: number) => round(value * m.d + m.f);
      const across = (value: number) => round(value * Math.abs(m.a));
      const down = (value: number) => round(value * Math.abs(m.d));
      const number = (name: string) => Number.parseFloat(copy.getAttribute(name) ?? "0") || 0;
      const tag = copy.localName;
      if (tag === "path") {
        const d = pathInPixels(copy.getAttribute("d") ?? "", m.a, m.d, m.e, m.f);
        if (d === null) return;
        copy.setAttribute("d", d);
      } else if (tag === "rect") {
        copy.setAttribute("x", String(x(number("x"))));
        copy.setAttribute("y", String(y(number("y"))));
        copy.setAttribute("width", String(across(number("width"))));
        copy.setAttribute("height", String(down(number("height"))));
        if (copy.hasAttribute("rx")) copy.setAttribute("rx", String(across(number("rx"))));
        if (copy.hasAttribute("ry")) copy.setAttribute("ry", String(down(number("ry"))));
      } else if (tag === "ellipse" || tag === "circle") {
        const rx = tag === "circle" ? number("r") : number("rx");
        const ry = tag === "circle" ? number("r") : number("ry");
        copy.setAttribute("cx", String(x(number("cx"))));
        copy.setAttribute("cy", String(y(number("cy"))));
        if (tag === "circle" && Math.abs(Math.abs(m.a) - Math.abs(m.d)) > 1e-6) return;
        if (tag === "circle") copy.setAttribute("r", String(across(rx)));
        else {
          copy.setAttribute("rx", String(across(rx)));
          copy.setAttribute("ry", String(down(ry)));
        }
      } else if (tag === "line") {
        copy.setAttribute("x1", String(x(number("x1"))));
        copy.setAttribute("y1", String(y(number("y1"))));
        copy.setAttribute("x2", String(x(number("x2"))));
        copy.setAttribute("y2", String(y(number("y2"))));
      } else if (tag === "polygon" || tag === "polyline") {
        const values = (copy.getAttribute("points") ?? "")
          .trim()
          .split(/[\s,]+/u)
          .map(Number);
        if (values.length % 2 !== 0 || values.some((value) => !Number.isFinite(value))) return;
        copy.setAttribute(
          "points",
          values.map((value, at) => (at % 2 === 0 ? x(value) : y(value))).join(" "),
        );
      } else return;
      copy.removeAttribute("vector-effect");
      copy.setAttribute(
        "transform",
        `matrix(${1 / m.a} 0 0 ${1 / m.d} ${-m.e / m.a} ${-m.f / m.d})`,
      );
    };
    /** What this SVG could not carry, as a person names it. */
    const lacks = new Set<string>();
    const serializer = new XMLSerializer();
    /** Lengths and percentages of `room`, as a basic shape says them; null for a keyword. */
    const lengthIn = (value: string | undefined, room: number) => {
      if (value === undefined) return null;
      const word = { center: "50%", left: "0%", top: "0%", right: "100%", bottom: "100%" }[value];
      const said = word ?? value;
      if (said.endsWith("%")) return (room * Number.parseFloat(said)) / 100;
      if (said.endsWith("px") || said === "0") return Number.parseFloat(said);
      return null;
    };
    /** A computed basic shape (`clip-path`) as an SVG shape over the box; null for any other. */
    const clipShape = (value: string, x: number, y: number, w: number, h: number) => {
      const match = /^(inset|ellipse|circle|polygon|path)\((.*)\)$/u.exec(value.trim());
      if (!match) return null;
      const [, kind, body] = match as unknown as [string, string, string];
      if (kind === "path") {
        const d = /"([^"]*)"/u.exec(body)?.[1];
        return d
          ? `<path d="${escapeXml(d)}" transform="translate(${round(x)} ${round(y)})"/>`
          : null;
      }
      if (kind === "polygon") {
        const points = body
          .replace(/^(nonzero|evenodd)\s*,/u, "")
          .split(",")
          .map((pair) => pair.trim().split(/\s+/u));
        const placed = points.map(([px, py]) => [lengthIn(px, w), lengthIn(py, h)] as const);
        if (placed.some(([px, py]) => px === null || py === null)) return null;
        return `<polygon points="${placed.map(([px, py]) => `${round(x + px!)},${round(y + py!)}`).join(" ")}"/>`;
      }
      const [shape, at] = body.split(/\s+at\s+/u) as [string, string | undefined];
      const [atX, atY] = (at ?? "50% 50%").trim().split(/\s+/u);
      const cx = lengthIn(atX, w);
      const cy = lengthIn(atY ?? atX, h);
      if (kind === "ellipse") {
        const [rx, ry] = shape.trim().split(/\s+/u);
        const radiusX = lengthIn(rx, w);
        const radiusY = lengthIn(ry ?? rx, h);
        if (radiusX === null || radiusY === null || cx === null || cy === null) return null;
        return `<ellipse cx="${round(x + cx)}" cy="${round(y + cy)}" rx="${round(radiusX)}" ry="${round(radiusY)}"/>`;
      }
      if (kind === "circle") {
        const radius = lengthIn(shape.trim() || "50%", Math.sqrt((w * w + h * h) / 2));
        if (radius === null || cx === null || cy === null) return null;
        return `<circle cx="${round(x + cx)}" cy="${round(y + cy)}" r="${round(radius)}"/>`;
      }
      const [sides, corners] = body.split(/\s+round\s+/u) as [string, string | undefined];
      const four = sides.trim().split(/\s+/u);
      const [top, right, bottom, left] = [
        four[0],
        four[1] ?? four[0],
        four[2] ?? four[0],
        four[3] ?? four[1] ?? four[0],
      ];
      const insets = [lengthIn(top, h), lengthIn(right, w), lengthIn(bottom, h), lengthIn(left, w)];
      if (insets.some((each) => each === null)) return null;
      const [t, r, b, l] = insets as [number, number, number, number];
      const radii = (corners ?? "0px").split("/")[0]!.trim().split(/\s+/u);
      const corner = [
        radii[0],
        radii[1] ?? radii[0],
        radii[2] ?? radii[0],
        radii[3] ?? radii[1] ?? radii[0],
      ].map((each) => cornerOf(each ?? "0px", w - l - r, h - t - b));
      return boxShape(x + l, y + t, w - l - r, h - t - b, corner, "");
    };
    /** Alpha as white, so a luminance mask (every drawing tool's) masks by what is painted. */
    let whiteId: string | null = null;
    const white = () => {
      if (whiteId === null) {
        whiteId = `w${++ids}`;
        defs.push(
          `<filter id="${whiteId}" x="0" y="0" width="100%" height="100%"><feColorMatrix values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 1 0"/></filter>`,
        );
      }
      return whiteId;
    };
    /** The element's computed mask (`mask-image`) as an SVG mask over its box; null when SVG cannot say it. */
    const maskOf = (style: CSSStyleDeclaration, x: number, y: number, w: number, h: number) => {
      const image = style.maskImage;
      if (layersOf(image).length > 1) return null;
      let drawn: string | null = null;
      const own = /^url\("#([^"]+)"\)$/u.exec(image);
      const file = /^url\("([^"#][^"]*)"\)$/u.exec(image);
      if (own) {
        const source = document.getElementById(own[1]!);
        if (source?.localName !== "mask") return null;
        const inside = [...source.childNodes]
          .map((node) => serializer.serializeToString(node))
          .join("");
        drawn = `<g transform="translate(${round(x)} ${round(y)})">${inside}</g>`;
      } else if (file) {
        const [sw, sh] = style.maskSize.split(/\s+/u);
        const [mx, my] = style.maskPosition.split(/\s+/u);
        const width = lengthIn(sw, w);
        const height = lengthIn(sh ?? sw, h);
        const left = lengthIn(mx, w - (width ?? 0));
        const top = lengthIn(my ?? mx, h - (height ?? 0));
        if (width === null || height === null || left === null || top === null) return null;
        if (!style.maskRepeat.startsWith("no-repeat")) return null;
        const source = file[1]!;
        drawn = `<image href="${escapeXml(pictures.get(source) ?? source)}" x="${round(x + left)}" y="${round(y + top)}" width="${round(width)}" height="${round(height)}" preserveAspectRatio="none"/>`;
      } else {
        const id = `g${++ids}`;
        const gradient = linearGradient(image, id, w, h);
        if (!gradient || !style.maskSize.startsWith("auto")) return null;
        defs.push(
          gradient.replace(
            `id="${id}"`,
            `id="${id}" gradientTransform="translate(${round(x)} ${round(y)})"`,
          ),
        );
        drawn = `<rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}" fill="url(#${id})"/>`;
      }
      const id = `m${++ids}`;
      defs.push(
        `<mask id="${id}" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}"><g filter="url(#${white()})">${drawn}</g></mask>`,
      );
      return id;
    };
    const floodOpacity = (look: CSSStyleDeclaration) => {
      const opacity = Number.parseFloat(look.getPropertyValue("flood-opacity"));
      return Number.isFinite(opacity) ? opacity : 1;
    };
    /** A copy of one of the page's filters, its colours as the page computed them; null when none. */
    const filterCopy = (id: string) => {
      const source = document.getElementById(id);
      if (source?.localName !== "filter") return null;
      const copy = source.cloneNode(true) as Element;
      const copyId = `f${++ids}`;
      copy.setAttribute("id", copyId);
      const sources = [source, ...source.querySelectorAll("*")];
      [copy, ...copy.querySelectorAll("*")].forEach((each, index) => {
        for (const attribute of [...each.attributes])
          if (attribute.name.startsWith("data-")) each.removeAttribute(attribute.name);
        // A colour the page sets by a rule or a variable, as the page computed it.
        const look = getComputedStyle(sources[index]!);
        if (each.localName === "feFlood" || each.localName === "feDropShadow") {
          const { hex, alpha } = rgbOf(look.getPropertyValue("flood-color"));
          each.setAttribute("flood-color", hex);
          each.setAttribute("flood-opacity", String(round(alpha * floodOpacity(look))));
        } else if (each.localName.endsWith("Lighting")) {
          each.setAttribute("lighting-color", rgbOf(look.getPropertyValue("lighting-color")).hex);
        }
        each.removeAttribute("style");
      });
      defs.push(serializer.serializeToString(copy));
      return copyId;
    };
    /** A CSS filter function as SVG filter primitives; null for one SVG cannot say. */
    const filterFunction = (name: string, argument: string) => {
      const amount = (fallback: number) =>
        argument.trim() === ""
          ? fallback
          : argument.trim().endsWith("%")
            ? Number.parseFloat(argument) / 100
            : Number.parseFloat(argument);
      const channels = (inner: (channel: string) => string) =>
        `<feComponentTransfer>${["R", "G", "B"].map((channel) => inner(channel)).join("")}</feComponentTransfer>`;
      switch (name) {
        case "blur":
          return `<feGaussianBlur stdDeviation="${round(Number.parseFloat(argument) || 0)}"/>`;
        case "drop-shadow": {
          const color =
            /^((?:rgba?|oklch|oklab|lab|lch|hsla?|hwb|color)\([^)]*\)|#\w+)/u.exec(
              argument.trim(),
            )?.[1] ?? "rgb(0, 0, 0)";
          const [dx = 0, dy = 0, blur = 0] = [
            ...argument.replace(color, "").matchAll(/-?[\d.]+px/gu),
          ].map((found) => Number.parseFloat(found[0]));
          return `<feDropShadow dx="${round(dx)}" dy="${round(dy)}" stdDeviation="${round(blur / 2)}"${paint("flood-color", color)}/>`;
        }
        case "brightness":
          return channels((c) => `<feFunc${c} type="linear" slope="${round(amount(1))}"/>`);
        case "contrast": {
          const n = amount(1);
          return channels(
            (c) =>
              `<feFunc${c} type="linear" slope="${round(n)}" intercept="${round((1 - n) / 2)}"/>`,
          );
        }
        case "saturate":
          return `<feColorMatrix type="saturate" values="${round(amount(1))}"/>`;
        case "grayscale":
          return `<feColorMatrix type="saturate" values="${round(1 - amount(1))}"/>`;
        case "hue-rotate":
          return `<feColorMatrix type="hueRotate" values="${round(Number.parseFloat(argument) || 0)}"/>`;
        case "invert": {
          const n = amount(1);
          return channels(
            (c) => `<feFunc${c} type="table" tableValues="${round(n)} ${round(1 - n)}"/>`,
          );
        }
        case "opacity":
          return `<feComponentTransfer><feFuncA type="linear" slope="${round(amount(1))}"/></feComponentTransfer>`;
        default:
          return null;
      }
    };
    /**
     * What the element's `filter` runs, each step as its own filter in the page's order, on a
     * group whose space starts at the element's top left and whose bounds are its box, as CSS
     * gives an element's filter.
     */
    const filtered = (
      filter: string,
      inner: string,
      x: number,
      y: number,
      w: number,
      h: number,
    ) => {
      let out = inner;
      for (const step of filter.matchAll(/(url|[a-z-]+)\(((?:[^()]|\([^()]*\))*)\)/gu)) {
        const [, name, argument] = step as unknown as [string, string, string];
        const reference = /^"?#([^")]+)"?$/u.exec(argument.trim());
        let id: string | null = null;
        if (name === "url") id = reference ? filterCopy(reference[1]!) : null;
        else {
          const primitive = filterFunction(name, argument);
          if (primitive !== null) {
            id = `f${++ids}`;
            defs.push(
              `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%">${primitive}</filter>`,
            );
          }
        }
        if (id === null) {
          lacks.add("effects");
          continue;
        }
        out = `<g transform="translate(${round(x)} ${round(y)})" filter="url(#${id})"><rect width="${round(w)}" height="${round(h)}" fill="#000" fill-opacity="0"/><g transform="translate(${round(-x)} ${round(-y)})">${out}</g></g>`;
      }
      return out;
    };
    /** Each of a computed list's layers (`190% auto, cover`), commas inside a function kept. */
    const listOf = (value: string) => layersOf(value);
    /** A computed length (`12px`, `13%`, `calc(100% - 10px)`) on a room of `room`. */
    const lengthOn = (value: string, room: number) => {
      const said = value.trim();
      const word = { left: "0%", top: "0%", center: "50%", right: "100%", bottom: "100%" }[said];
      const inner = /^calc\((.*)\)$/u.exec(word ?? said)?.[1] ?? word ?? said;
      let total = 0;
      let sign = 1;
      for (const part of inner.replace(/([+-])\s/gu, " $1 ").split(/\s+/u)) {
        if (part === "+" || part === "-") {
          sign = part === "-" ? -1 : 1;
          continue;
        }
        const n = Number.parseFloat(part);
        if (!Number.isFinite(n)) continue;
        total += sign * (part.endsWith("%") ? (room * n) / 100 : n);
        sign = 1;
      }
      return total;
    };
    /** A value's two parts, spaces inside a function kept: `calc(100% - 4px) 8%`. */
    const twoOf = (value: string) => value.match(/(?:[^\s(]+|\([^)]*\))+/gu) ?? [];
    /**
     * The element's pictures as its ground, as CSS paints them: the first layer on top; each in
     * its origin box at its size (cover, contain, auto, lengths, the picture's own proportion
     * kept where one side is auto), at its place (a percentage of the room left), repeated or
     * not, and cut to its clip box in the box's corners.
     */
    const groundOf = (
      style: CSSStyleDeclaration,
      x: number,
      y: number,
      rect: DOMRect,
      radii: ReadonlyArray<Corner>,
    ): string => {
      const layers = layersOf(style.backgroundImage);
      if (!layers.some((layer) => layer.startsWith("url("))) return "";
      const at = (list: ReadonlyArray<string>, index: number) => list[index % list.length]!;
      const sizes = listOf(style.backgroundSize);
      const places = listOf(style.backgroundPosition);
      const repeats = listOf(style.backgroundRepeat);
      const origins = listOf(style.backgroundOrigin);
      const clips = listOf(style.backgroundClip);
      const border = ["Top", "Right", "Bottom", "Left"].map(
        (side) =>
          Number.parseFloat(style.getPropertyValue(`border-${side.toLowerCase()}-width`)) || 0,
      ) as [number, number, number, number];
      const padding = ["top", "right", "bottom", "left"].map(
        (side) => Number.parseFloat(style.getPropertyValue(`padding-${side}`)) || 0,
      ) as [number, number, number, number];
      const boxOf = (kind: string) => {
        const inset =
          kind === "content-box"
            ? border.map((width, side) => width + padding[side]!)
            : kind === "padding-box"
              ? border
              : [0, 0, 0, 0];
        return {
          x: x + inset[3]!,
          y: y + inset[0]!,
          w: rect.width - inset[1]! - inset[3]!,
          h: rect.height - inset[0]! - inset[2]!,
          inset,
        };
      };
      const drawn: string[] = [];
      layers.forEach((layer, index) => {
        const source = /^url\("([^"]+)"\)$/u.exec(layer)?.[1];
        if (source === undefined) return;
        const room = boxOf(at(origins, index));
        const [nw, nh] = natural.get(source) ?? [room.w, room.h];
        const size = at(sizes, index);
        let w: number;
        let h: number;
        if (size === "cover" || size === "contain") {
          const scale = (size === "cover" ? Math.max : Math.min)(room.w / nw, room.h / nh);
          w = nw * scale;
          h = nh * scale;
        } else {
          const [sw = "auto", sh = "auto"] = twoOf(size);
          const across = sw === "auto" ? null : lengthOn(sw, room.w);
          const down = sh === "auto" ? null : lengthOn(sh, room.h);
          w = across ?? (down !== null ? (down * nw) / nh : nw);
          h = down ?? (across !== null ? (across * nh) / nw : nh);
        }
        if (!(w > 0 && h > 0)) return;
        const [px = "0%", py = "0%"] = twoOf(at(places, index));
        const ix = room.x + lengthOn(px, room.w - w);
        const iy = room.y + lengthOn(py, room.h - h);
        const repeat = at(repeats, index).split(/\s+/u);
        const acrossRepeats =
          repeat[0] === "repeat-x" || (repeat[0] !== "repeat-y" && repeat[0] !== "no-repeat");
        const downRepeats =
          repeat[0] === "repeat-y" ||
          (repeat[0] !== "repeat-x" && (repeat[1] ?? repeat[0]) !== "no-repeat");
        const clip = boxOf(at(clips, index));
        const href = escapeXml(pictures.get(source) ?? source);
        let painted: string;
        if (!acrossRepeats && !downRepeats) {
          painted = `<image href="${href}" x="${round(ix)}" y="${round(iy)}" width="${round(w)}" height="${round(h)}" preserveAspectRatio="none"/>`;
        } else {
          const id = `r${++ids}`;
          defs.push(
            `<pattern id="${id}" patternUnits="userSpaceOnUse" x="${round(ix)}" y="${round(iy)}" width="${round(w)}" height="${round(h)}"><image href="${href}" width="${round(w)}" height="${round(h)}" preserveAspectRatio="none"/></pattern>`,
          );
          const left = acrossRepeats ? clip.x : ix;
          const top = downRepeats ? clip.y : iy;
          painted = `<rect x="${round(left)}" y="${round(top)}" width="${round(acrossRepeats ? clip.w : w)}" height="${round(downRepeats ? clip.h : h)}" fill="url(#${id})"/>`;
        }
        // Cut to its clip box, whose corners are the box's, less the edge it lies inside.
        const [t, r, b, l] = clip.inset as [number, number, number, number];
        const corners = radii.map(([across, down], corner) => {
          const sideAcross = corner === 0 || corner === 3 ? l : r;
          const sideDown = corner === 0 || corner === 1 ? t : b;
          return [Math.max(0, across - sideAcross), Math.max(0, down - sideDown)] as const;
        });
        const id = `c${++ids}`;
        defs.push(
          `<clipPath id="${id}">${boxShape(clip.x, clip.y, clip.w, clip.h, corners, "")}</clipPath>`,
        );
        drawn.unshift(`<g clip-path="url(#${id})">${painted}</g>`);
      });
      return drawn.join("");
    };
    /**
     * What a field the browser draws itself shows inside its box: a choice's ring and dot, a tick
     * box and its tick (in the page's accent, light or dark), the words typed in it or else its
     * placeholder in the placeholder's colour. A field drawn by the page's own styles
     * (`appearance: none`) has only its box, which is drawn already.
     */
    const fieldOf = (
      element: HTMLInputElement | HTMLTextAreaElement,
      style: CSSStyleDeclaration,
      x: number,
      y: number,
      w: number,
      h: number,
    ): string => {
      const dark = /\bdark\b/u.test(style.colorScheme);
      const kind = element instanceof HTMLInputElement ? element.type : "textarea";
      if ((kind === "radio" || kind === "checkbox") && style.appearance !== "none") {
        const accent =
          style.accentColor === "auto"
            ? dark
              ? "rgb(153, 200, 255)"
              : "rgb(0, 117, 255)"
            : style.accentColor;
        const edge = dark ? "rgb(133, 133, 133)" : "rgb(118, 118, 118)";
        const ground = dark ? "rgb(59, 59, 59)" : "rgb(255, 255, 255)";
        const on = (element as HTMLInputElement).checked;
        const size = Math.min(w, h);
        const left = x + (w - size) / 2;
        const top = y + (h - size) / 2;
        if (kind === "radio") {
          const cx = round(left + size / 2);
          const cy = round(top + size / 2);
          const ring = `<circle cx="${cx}" cy="${cy}" r="${round(size / 2 - 0.5)}"${paint("fill", ground)}${paint("stroke", on ? accent : edge)} stroke-width="1"/>`;
          return on
            ? `${ring}<circle cx="${cx}" cy="${cy}" r="${round(size * 0.27)}"${paint("fill", accent)}/>`
            : ring;
        }
        const corner = round(size * 0.16);
        if (!on)
          return `<rect x="${round(left + 0.5)}" y="${round(top + 0.5)}" width="${round(size - 1)}" height="${round(size - 1)}" rx="${corner}"${paint("fill", ground)}${paint("stroke", edge)} stroke-width="1"/>`;
        const at = (across: number, down: number) =>
          `${round(left + size * across)} ${round(top + size * down)}`;
        return `<rect x="${round(left)}" y="${round(top)}" width="${round(size)}" height="${round(size)}" rx="${corner}"${paint("fill", accent)}/><path d="M${at(0.22, 0.52)}L${at(0.42, 0.72)}L${at(0.78, 0.3)}" fill="none"${paint("stroke", dark ? "rgb(0, 0, 0)" : "rgb(255, 255, 255)")} stroke-width="${round(size * 0.14)}" stroke-linecap="round" stroke-linejoin="round"/>`;
      }
      if (!/^(text|search|email|url|tel|password|number|textarea)$/u.test(kind)) return "";
      const typed = element.value;
      const words =
        typed === ""
          ? element.placeholder
          : kind === "password"
            ? "\u2022".repeat(typed.length)
            : typed;
      if (words === "") return "";
      const look = typed === "" ? getComputedStyle(element, "::placeholder") : style;
      const inset = (side: "Top" | "Left") =>
        (Number.parseFloat(style[`border${side}Width`]) || 0) +
        (Number.parseFloat(style[`padding${side}`]) || 0);
      const measure = document.createElement("canvas").getContext("2d");
      if (!measure) return "";
      measure.font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const metrics = measure.measureText(words.split("\n")[0] ?? "");
      const ascent = metrics.fontBoundingBoxAscent;
      const descent = metrics.fontBoundingBoxDescent;
      // A line field centres its line in its box; a text area starts at its top.
      const baseline =
        kind === "textarea" ? y + inset("Top") + ascent : y + h / 2 + (ascent - descent) / 2;
      const id = `c${++ids}`;
      defs.push(
        `<clipPath id="${id}"><rect x="${round(x)}" y="${round(y)}" width="${round(w)}" height="${round(h)}"/></clipPath>`,
      );
      return `<text clip-path="url(#${id})" x="${round(x + inset("Left"))}" y="${round(baseline)}" font-family="${escapeXml(style.fontFamily)}" font-size="${escapeXml(style.fontSize)}" font-weight="${escapeXml(style.fontWeight)}"${paint("fill", look.color)}>${escapeXml(words.split("\n")[0] ?? "")}</text>`;
    };
    /**
     * The rules a box of columns draws between them (`column-rule`), down its content's height in
     * the middle of each gap, solid, dashed or dotted.
     */
    const columnRules = (
      style: CSSStyleDeclaration,
      x: number,
      y: number,
      w: number,
      h: number,
    ): string[] => {
      const width = Number.parseFloat(style.columnRuleWidth) || 0;
      const ruled = style.columnRuleStyle;
      if (width <= 0 || ruled === "none" || ruled === "hidden" || clearColor(style.columnRuleColor))
        return [];
      const length = (value: string) => Number.parseFloat(value) || 0;
      const left = x + length(style.borderLeftWidth) + length(style.paddingLeft);
      const top = y + length(style.borderTopWidth) + length(style.paddingTop);
      const across =
        w -
        length(style.borderLeftWidth) -
        length(style.paddingLeft) -
        length(style.paddingRight) -
        length(style.borderRightWidth);
      const down =
        h -
        length(style.borderTopWidth) -
        length(style.paddingTop) -
        length(style.paddingBottom) -
        length(style.borderBottomWidth);
      const gap = style.columnGap === "normal" ? length(style.fontSize) : length(style.columnGap);
      const wide = style.columnWidth === "auto" ? 0 : length(style.columnWidth);
      const counted = style.columnCount === "auto" ? Infinity : Number(style.columnCount);
      const fit = wide > 0 ? Math.max(1, Math.floor((across + gap) / (wide + gap))) : Infinity;
      const count = Math.min(counted, fit);
      if (!Number.isFinite(count) || count < 2) return [];
      const column = (across - gap * (count - 1)) / count;
      const dashes =
        ruled === "dashed"
          ? ` stroke-dasharray="${round(width * 3)} ${round(width * 3)}"`
          : ruled === "dotted"
            ? ` stroke-dasharray="0 ${round(width * 2)}" stroke-linecap="round"`
            : "";
      return Array.from({ length: count - 1 }, (_, index) => {
        const at = round(left + (column + gap) * (index + 1) - gap / 2);
        return `<line x1="${at}" y1="${round(top)}" x2="${at}" y2="${round(top + down)}"${paint("stroke", style.columnRuleColor)} stroke-width="${round(width)}"${dashes}/>`;
      });
    };
    const draw = (element: Element): string => {
      const style = getComputedStyle(element);
      if (style.display === "none") return "";
      const rect = element.getBoundingClientRect();
      const x = rect.left - origin.left;
      const y = rect.top - origin.top;
      const out: string[] = [];
      // The box's own shadows: outside what its overflow clips, inside what masks it.
      const own: string[] = [];
      const visible = style.visibility !== "hidden";
      const edges: string[] = [];
      const radii = [
        style.borderTopLeftRadius,
        style.borderTopRightRadius,
        style.borderBottomRightRadius,
        style.borderBottomLeftRadius,
      ].map((value) => cornerOf(value, rect.width, rect.height));
      if (element instanceof SVGSVGElement) {
        // Its own box's ground under it, in its corners, as a page paints an svg's background.
        const under = clearColor(style.backgroundColor)
          ? ""
          : boxShape(x, y, rect.width, rect.height, radii, paint("fill", style.backgroundColor));
        return visible
          ? turned(
              element,
              finish(
                style,
                x,
                y,
                rect.width,
                rect.height,
                under + placed(element, x, y, rect.width, rect.height),
              ),
            )
          : "";
      }
      if (visible && rect.width > 0 && rect.height > 0) {
        // Every outer shadow the box casts (Tailwind writes a few, the clear ones first), stacked.
        const shadows = style.boxShadow
          .split(/,(?![^(]*\))/u)
          .map((part) =>
            /^((?:rgba?|oklch|oklab|lab|lch|hsla?|hwb|color)\([^)]*\)|#\w+)\s+(-?[\d.]+)px\s+(-?[\d.]+)px\s+([\d.]+)px/u.exec(
              part.trim(),
            ),
          )
          .filter((match): match is RegExpExecArray => match !== null && !clearColor(match[1]!));
        if (shadows.length > 0 && !style.boxShadow.includes("inset")) {
          const id = `s${++ids}`;
          // The shadows alone, without the shape that casts them: CSS draws them whatever the ground.
          const layers = shadows.map(
            (shadow, index) =>
              `<feOffset in="SourceAlpha" dx="${shadow[2]}" dy="${shadow[3]}" result="o${index}"/><feGaussianBlur in="o${index}" stdDeviation="${round(Number(shadow[4]) / 2)}" result="b${index}"/><feFlood${paint("flood-color", shadow[1]!)}/><feComposite operator="in" in2="b${index}" result="s${index}"/>`,
          );
          const merge = shadows.map((_, index) => `<feMergeNode in="s${index}"/>`).join("");
          defs.push(
            `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%">${layers.join("")}<feMerge>${merge}</feMerge></filter>`,
          );
          own.push(
            boxShape(x, y, rect.width, rect.height, radii, ` fill="#000" filter="url(#${id})"`),
          );
        }
        if (!clearColor(style.backgroundColor)) {
          out.push(
            boxShape(x, y, rect.width, rect.height, radii, paint("fill", style.backgroundColor)),
          );
        }
        // A ground SVG cannot say comes as its picture, in its corners.
        const groundPicture = grounds.get(element);
        if (groundPicture !== undefined) {
          const id = `c${++ids}`;
          defs.push(
            `<clipPath id="${id}">${boxShape(x, y, rect.width, rect.height, radii, "")}</clipPath>`,
          );
          out.push(
            `<image href="${groundPicture}" x="${round(x)}" y="${round(y)}" width="${round(rect.width)}" height="${round(rect.height)}" preserveAspectRatio="none" clip-path="url(#${id})"/>`,
          );
        }
        // Its pictures as its ground, each sized, placed, repeated and cut as the page does it.
        if (groundPicture === undefined) out.push(groundOf(style, x, y, rect, radii));
        if (style.backgroundImage !== "none" && groundPicture === undefined) {
          const id = `g${++ids}`;
          const gradient = linearGradient(style.backgroundImage, id, rect.width, rect.height);
          if (gradient) {
            defs.push(
              gradient.replace(
                `id="${id}"`,
                `id="${id}" gradientTransform="translate(${round(x)} ${round(y)})"`,
              ),
            );
            out.push(boxShape(x, y, rect.width, rect.height, radii, ` fill="url(#${id})"`));
          }
        }
        // Its edge is drawn over what it shows (a picture, a drawing), as a browser draws it.
        const widths = [
          style.borderTopWidth,
          style.borderRightWidth,
          style.borderBottomWidth,
          style.borderLeftWidth,
        ].map((value) => Number.parseFloat(value) || 0);
        const borderColors = [
          style.borderTopColor,
          style.borderRightColor,
          style.borderBottomColor,
          style.borderLeftColor,
        ];
        const borderStyles = [
          style.borderTopStyle,
          style.borderRightStyle,
          style.borderBottomStyle,
          style.borderLeftStyle,
        ];
        if (
          widths.every((w) => w === widths[0]) &&
          widths[0]! > 0 &&
          borderColors.every((c) => c === borderColors[0]) &&
          borderStyles.every((each) => each === "solid") &&
          !clearColor(borderColors[0]!)
        ) {
          const w = widths[0]!;
          edges.push(
            boxShape(
              x + w / 2,
              y + w / 2,
              rect.width - w,
              rect.height - w,
              radii.map(
                ([across, down]) =>
                  [Math.max(0, across - w / 2), Math.max(0, down - w / 2)] as const,
              ),
              ` fill="none"${paint("stroke", borderColors[0]!)} stroke-width="${round(w)}"`,
            ),
          );
        } else {
          const sides: Array<[number, number, number, number]> = [
            [x, y + widths[0]! / 2, x + rect.width, y + widths[0]! / 2],
            [x + rect.width - widths[1]! / 2, y, x + rect.width - widths[1]! / 2, y + rect.height],
            [x, y + rect.height - widths[2]! / 2, x + rect.width, y + rect.height - widths[2]! / 2],
            [x + widths[3]! / 2, y, x + widths[3]! / 2, y + rect.height],
          ];
          // Inward from each side: a double rule is its two thirds, a dashed or dotted one dashes.
          const inward: ReadonlyArray<readonly [number, number]> = [
            [0, 1],
            [-1, 0],
            [0, -1],
            [1, 0],
          ];
          sides.forEach((side, index) => {
            const w = widths[index]!;
            const kind = borderStyles[index]!;
            if (w <= 0 || clearColor(borderColors[index]!) || kind === "none" || kind === "hidden")
              return;
            const line = (offset: number, width: number, extra = "") => {
              const [dx, dy] = inward[index]!;
              return `<line x1="${round(side[0] + dx * offset)}" y1="${round(side[1] + dy * offset)}" x2="${round(side[2] + dx * offset)}" y2="${round(side[3] + dy * offset)}" ${paint("stroke", borderColors[index]!)} stroke-width="${round(width)}"${extra}/>`;
            };
            // A solid side of a box with square corners is the trapeze CSS paints, its ends
            // mitred into its neighbours' widths: a box of no size and three edges is a triangle.
            if (kind === "solid" && radii.every(([across, down]) => across === 0 && down === 0)) {
              const [t, r, b, l] = widths as [number, number, number, number];
              const [x2, y2] = [x + rect.width, y + rect.height];
              const corners = [
                [x, y, x2, y, x2 - r, y + t, x + l, y + t],
                [x2, y, x2, y2, x2 - r, y2 - b, x2 - r, y + t],
                [x2, y2, x, y2, x + l, y2 - b, x2 - r, y2 - b],
                [x, y2, x, y, x + l, y + t, x + l, y2 - b],
              ][index]!;
              const points = [0, 2, 4, 6]
                .map((at) => `${round(corners[at]!)},${round(corners[at + 1]!)}`)
                .join(" ");
              edges.push(`<polygon points="${points}"${paint("fill", borderColors[index]!)}/>`);
              return;
            }
            if (kind === "double" && w >= 3) {
              edges.push(line(-w / 3, w / 3), line(w / 3, w / 3));
            } else if (kind === "dashed") {
              edges.push(line(0, w, ` stroke-dasharray="${round(w * 3)} ${round(w * 3)}"`));
            } else if (kind === "dotted") {
              edges.push(
                line(0, w, ` stroke-dasharray="0 ${round(w * 2)}" stroke-linecap="round"`),
              );
            } else edges.push(line(0, w));
          });
        }
        // What paint drew in the element's shadow root: a shader's still as a picture of the box,
        // a script's drawing as the drawing it made.
        const painted = element.shadowRoot;
        if (painted) {
          const shader = painted.querySelector("canvas.paint") as HTMLCanvasElement | null;
          if (shader && shader.style.display !== "none" && shader.width > 0) {
            const id = `p${++ids}`;
            defs.push(
              `<clipPath id="${id}">${boxShape(x, y, rect.width, rect.height, radii, "")}</clipPath>`,
            );
            out.push(
              `<image href="${shader.toDataURL()}" x="${round(x)}" y="${round(y)}" width="${round(rect.width)}" height="${round(rect.height)}" preserveAspectRatio="none" clip-path="url(#${id})"/>`,
            );
          }
          const drawing = painted.querySelector(".drawn svg");
          if (drawing) {
            out.push(placed(drawing, x, y, rect.width, rect.height));
          }
        }
        if (element instanceof HTMLImageElement && element.currentSrc) {
          const fit =
            style.objectFit === "cover"
              ? "xMidYMid slice"
              : style.objectFit === "contain"
                ? "xMidYMid meet"
                : "none";
          // Inside its border and padding: its frame stays visible around it.
          const inset = (side: "Top" | "Right" | "Bottom" | "Left") =>
            (Number.parseFloat(style[`border${side}Width`]) || 0) +
            (Number.parseFloat(style[`padding${side}`]) || 0);
          out.push(
            `<image href="${escapeXml(pictures.get(element.currentSrc) ?? element.currentSrc)}" x="${round(x + inset("Left"))}" y="${round(y + inset("Top"))}" width="${round(rect.width - inset("Left") - inset("Right"))}" height="${round(rect.height - inset("Top") - inset("Bottom"))}" preserveAspectRatio="${fit}"/>`,
          );
        }
        if (element instanceof HTMLInputElement || element instanceof HTMLTextAreaElement)
          out.push(fieldOf(element, style, x, y, rect.width, rect.height));
        out.push(...edges, ...columnRules(style, x, y, rect.width, rect.height));
        // Its outline, over its edge, at its offset (inward when that is negative), in its corners.
        const outline = Number.parseFloat(style.outlineWidth) || 0;
        if (
          outline > 0 &&
          style.outlineStyle !== "none" &&
          style.outlineStyle !== "hidden" &&
          !clearColor(style.outlineColor)
        ) {
          const away = (Number.parseFloat(style.outlineOffset) || 0) + outline / 2;
          const dashes =
            style.outlineStyle === "dashed"
              ? ` stroke-dasharray="${round(outline * 3)} ${round(outline * 3)}"`
              : style.outlineStyle === "dotted"
                ? ` stroke-dasharray="0 ${round(outline * 2)}" stroke-linecap="round"`
                : "";
          out.push(
            boxShape(
              x - away,
              y - away,
              rect.width + 2 * away,
              rect.height + 2 * away,
              radii.map(
                ([across, down]) => [Math.max(0, across + away), Math.max(0, down + away)] as const,
              ),
              ` fill="none"${paint("stroke", style.outlineColor)} stroke-width="${round(outline)}"${dashes}`,
            ),
          );
        }
      }
      if (visible && style.display === "list-item") out.push(markerOf(element, style, x));
      for (const child of element.childNodes) {
        if (child.nodeType === Node.TEXT_NODE) {
          if (visible) out.push(textOf(child as Text, style));
        } else if (child instanceof Element) out.push(draw(child));
      }
      let inner = out.join("");
      const clips = style.overflow !== "visible" && !targets.includes(element) && rect.width > 0;
      if (clips && inner !== "") {
        const id = `c${++ids}`;
        defs.push(
          `<clipPath id="${id}">${boxShape(x, y, rect.width, rect.height, radii, "")}</clipPath>`,
        );
        inner = `<g clip-path="url(#${id})">${inner}</g>`;
      }
      return turned(element, finish(style, x, y, rect.width, rect.height, own.join("") + inner));
    };
    /** An element's drawing turned, tilted or moved as CSS shows it, over its straight place. */
    const turned = (element: Element, drawn: string) => {
      const turn = turns.get(element);
      return turn === undefined || drawn === "" ? drawn : `<g transform="${turn}">${drawn}</g>`;
    };
    /**
     * An element's drawing as CSS paints it: its filter, then its clip, then its mask, then its
     * opacity. A clip or a mask SVG cannot say leaves the element out, so nothing stands whole
     * that the page cuts.
     */
    const finish = (
      style: CSSStyleDeclaration,
      x: number,
      y: number,
      w: number,
      h: number,
      drawn: string,
    ) => {
      let wrapped = drawn;
      if (wrapped === "") return "";
      if (style.filter !== "none") wrapped = filtered(style.filter, wrapped, x, y, w, h);
      if (style.clipPath !== "none") {
        const shape = clipShape(style.clipPath, x, y, w, h);
        if (shape === null) {
          lacks.add("masked layers");
          return "";
        }
        const id = `c${++ids}`;
        defs.push(`<clipPath id="${id}">${shape}</clipPath>`);
        wrapped = `<g clip-path="url(#${id})">${wrapped}</g>`;
      }
      if (style.maskImage !== "none") {
        const id = maskOf(style, x, y, w, h);
        if (id === null) {
          lacks.add("masked layers");
          return "";
        }
        wrapped = `<g mask="url(#${id})">${wrapped}</g>`;
      }
      if (style.backdropFilter !== "none") lacks.add("glass");
      const opacity = Number(style.opacity);
      if (opacity < 1) wrapped = `<g opacity="${round(opacity)}">${wrapped}</g>`;
      // Inks that mix (a print's two colours overprinted): SVG says it as CSS does.
      if (style.mixBlendMode !== "normal")
        wrapped = `<g style="mix-blend-mode:${escapeXml(style.mixBlendMode)}">${wrapped}</g>`;
      return wrapped;
    };
    /** Words' shadows (`text-shadow`, the first on top) as one filter under the words; null for none. */
    const textShadows = new Map<string, string | null>();
    const textShadow = (value: string) => {
      if (value === "none") return null;
      if (textShadows.has(value)) return textShadows.get(value)!;
      const shadows = value
        .split(/,(?![^(]*\))/u)
        .map((part) =>
          /^((?:rgba?|oklch|oklab|lab|lch|hsla?|hwb|color)\([^)]*\)|#\w+)\s+(-?[\d.]+)px\s+(-?[\d.]+)px(?:\s+([\d.]+)px)?/u.exec(
            part.trim(),
          ),
        )
        .filter((match): match is RegExpExecArray => match !== null && !clearColor(match[1]!));
      let id: string | null = null;
      if (shadows.length > 0) {
        id = `t${++ids}`;
        const layers = shadows.map(
          (shadow, index) =>
            `<feOffset in="SourceAlpha" dx="${shadow[2]}" dy="${shadow[3]}" result="o${index}"/><feGaussianBlur in="o${index}" stdDeviation="${round(Number(shadow[4] ?? 0) / 2)}" result="b${index}"/><feFlood${paint("flood-color", shadow[1]!)}/><feComposite operator="in" in2="b${index}" result="s${index}"/>`,
        );
        const merge = shadows
          .map((_, index) => `<feMergeNode in="s${shadows.length - 1 - index}"/>`)
          .join("");
        defs.push(
          `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%">${layers.join("")}<feMerge>${merge}<feMergeNode in="SourceGraphic"/></feMerge></filter>`,
        );
      }
      textShadows.set(value, id);
      return id;
    };
    /**
     * A list item's marker (a bullet, its number) where the browser puts one outside the item:
     * before its first line, on that line's baseline. A marker that is a picture is left out.
     */
    const markerOf = (element: Element, style: CSSStyleDeclaration, x: number) => {
      const kind = style.listStyleType;
      if (style.listStylePosition !== "outside" || style.listStyleImage !== "none") return "";
      let index = 1;
      const list = element.parentElement;
      if (list?.localName === "ol") {
        const start = Number.parseInt(list.getAttribute("start") ?? "1", 10);
        index = (Number.isFinite(start) ? start : 1) + [...list.children].indexOf(element);
      }
      const symbol =
        kind === "disc" || kind === "circle" || kind === "square"
          ? kind
          : kind === "decimal"
            ? `${index}.`
            : kind === "lower-alpha" || kind === "lower-latin"
              ? `${String.fromCodePoint(96 + Math.min(26, index))}.`
              : kind === "upper-alpha" || kind === "upper-latin"
                ? `${String.fromCodePoint(64 + Math.min(26, index))}.`
                : null;
      if (symbol === null) return "";
      // Its first line: where its first words stand, else its own top.
      const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
      let first: DOMRect | null = null;
      for (let node = walker.nextNode(); node && !first; node = walker.nextNode()) {
        if ((node.textContent ?? "").trim() === "") continue;
        range.selectNodeContents(node);
        const rects = range.getClientRects();
        if (rects.length > 0) first = rects[0]!;
      }
      const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const { ascent, descent } = fontMetrics(font);
      const top = first?.top ?? element.getBoundingClientRect().top;
      const height = first?.height ?? ascent + descent;
      const baseline = top + (height - (ascent + descent)) / 2 + ascent - origin.top;
      const start =
        x +
        (Number.parseFloat(style.borderLeftWidth) || 0) +
        (Number.parseFloat(style.paddingLeft) || 0);
      const em = Number.parseFloat(style.fontSize) || 16;
      // A bullet as Chrome draws one: a small shape three quarters of a letter before the item,
      // a third of one above its baseline.
      if (kind === "disc" || kind === "circle" || kind === "square") {
        const cx = start - 0.75 * em;
        const cy = baseline - 0.31 * em;
        const r = 0.185 * em;
        if (kind === "square")
          return `<rect x="${round(cx - r)}" y="${round(cy - r)}" width="${round(2 * r)}" height="${round(2 * r)}"${paint("fill", style.color)}/>`;
        return kind === "disc"
          ? `<circle cx="${round(cx)}" cy="${round(cy)}" r="${round(r)}"${paint("fill", style.color)}/>`
          : `<circle cx="${round(cx)}" cy="${round(cy)}" r="${round(r - 0.5)}" fill="none"${paint("stroke", style.color)} stroke-width="1"/>`;
      }
      measure.font = font;
      // A number as a browser sets it: it and a space, ending at the item's start.
      const width = measure.measureText(`${symbol} `).width;
      return `<text x="${round(start - width)}" y="${round(baseline)}" font-family="${escapeXml(style.fontFamily)}" font-size="${escapeXml(style.fontSize)}" font-weight="${escapeXml(style.fontWeight)}"${stretchOf(style)}${paint("fill", style.color)}>${escapeXml(symbol)}</text>`;
    };
    /** A face's width (a condensed cut) said on its words; nothing for its plain width. */
    const stretchOf = (look: CSSStyleDeclaration) =>
      look.fontStretch === "100%" || look.fontStretch === "normal"
        ? ""
        : ` font-stretch="${escapeXml(look.fontStretch)}"`;
    const range = document.createRange();
    /** The first words a block shows: what its `::first-letter` takes its letter from. */
    const firstTextOf = (block: Element): Text | null => {
      const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
      for (let at = walker.nextNode(); at; at = walker.nextNode())
        if ((at.textContent ?? "").trim() !== "") return at as Text;
      return null;
    };
    const textOf = (node: Text, style: CSSStyleDeclaration) => {
      const text = node.textContent ?? "";
      if (text.trim() === "" || clearColor(style.color)) return "";
      const font = `${style.fontStyle} ${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
      const { ascent, descent } = fontMetrics(font);
      const transform = style.textTransform;
      const words: string[] = [];
      // Each line's run of words, for an underline or a line through it.
      const runs = new Map<number, { left: number; right: number }>();
      const cased = (word: string) =>
        transform === "uppercase"
          ? word.toUpperCase()
          : transform === "lowercase"
            ? word.toLowerCase()
            : word;
      const rectOf = (from: number, to: number) => {
        range.setStart(node, from);
        range.setEnd(node, to);
        return range.getBoundingClientRect();
      };
      // A first letter its block draws apart (a drop cap): its own face and place, its own text.
      const block = node.parentElement?.closest(FIRST_LETTER_BLOCKS) ?? null;
      const capital = block ? getComputedStyle(block, "::first-letter") : null;
      let firstOwn = 0;
      let firstText = "";
      if (
        block &&
        capital &&
        capital.fontSize !== getComputedStyle(block).fontSize &&
        firstTextOf(block) === node
      ) {
        firstOwn = /^\s*[\p{P}]*[\p{L}\p{N}]/u.exec(text)?.[0].length ?? 0;
        if (firstOwn > 0) {
          const rect = rectOf(text.length - text.trimStart().length, firstOwn);
          const { ascent: up, descent: down } = fontMetrics(
            `${capital.fontStyle} ${capital.fontWeight} ${capital.fontSize} ${capital.fontFamily}`,
          );
          const baseline = rect.top + (rect.height - (up + down)) / 2 + up - origin.top;
          firstText = `<text x="${round(rect.left - origin.left)}" y="${round(baseline)}" font-family="${escapeXml(capital.fontFamily)}" font-size="${escapeXml(capital.fontSize)}" font-weight="${escapeXml(capital.fontWeight)}"${stretchOf(capital)}${capital.fontStyle === "normal" ? "" : ` font-style="${escapeXml(capital.fontStyle)}"`} ${paint("fill", capital.color)}>${escapeXml(cased(text.slice(0, firstOwn).trim()))}</text>`;
        }
      }
      for (const match of text.matchAll(/\S+/gu)) {
        const start = Math.max(match.index, firstOwn);
        const end = match.index + match[0].length;
        if (start >= end) continue;
        range.setStart(node, start);
        range.setEnd(node, end);
        // A word the browser broke over two lines (hyphenated) is drawn in its pieces, each on
        // its line, the break's hyphen with the first.
        const lineRects = [...range.getClientRects()].filter((each) => each.width > 0);
        const pieces: Array<{ from: number; to: number }> = [];
        if (lineRects.length > 1) {
          // Where each line begins: the first letter whose taking in gives the word one line more.
          const linesUpTo = (to: number) => {
            range.setStart(node, start);
            range.setEnd(node, to);
            const tops: number[] = [];
            for (const box of range.getClientRects()) {
              if (box.width > 0 && !tops.some((top) => Math.abs(top - box.top) < 2))
                tops.push(box.top);
            }
            return tops.length;
          };
          let from = start;
          let lines = 1;
          for (let at = start + 2; at <= end; at++) {
            const now = linesUpTo(at);
            if (now > lines) {
              pieces.push({ from, to: at - 1 });
              from = at - 1;
              lines = now;
            }
          }
          pieces.push({ from, to: end });
        } else pieces.push({ from: start, to: end });
        pieces.forEach((piece, index) => {
          // A piece's own box: its widest, never the empty one a break leaves at a line's end.
          rectOf(piece.from, piece.to);
          const rect = [...range.getClientRects()].toSorted((a, b) => b.width - a.width)[0];
          if (rect === undefined || rect.width === 0) return;
          const said = text.slice(piece.from, piece.to);
          const word = cased(
            index < pieces.length - 1 && !said.endsWith("-") && !said.endsWith("\u00ad")
              ? `${said}-`
              : said.replace(/\u00ad/gu, ""),
          );
          // The baseline sits where the line box puts the font's ascent above it.
          const baseline = rect.top + (rect.height - (ascent + descent)) / 2 + ascent - origin.top;
          words.push(
            `<tspan x="${round(rect.left - origin.left)}" y="${round(baseline)}">${escapeXml(word)}</tspan>`,
          );
          const line = round(baseline);
          const run = runs.get(line);
          runs.set(line, {
            left: Math.min(run?.left ?? Infinity, rect.left - origin.left),
            right: Math.max(run?.right ?? -Infinity, rect.right - origin.left),
          });
        });
      }
      if (words.length === 0) return firstText;
      // A line under or through the words, as the element or one around it draws it: a
      // decoration is no inherited style, so it is looked for on the way up.
      let decorated: CSSStyleDeclaration | null = null;
      for (
        let at: Element | null = node.parentElement;
        at && at !== document.body;
        at = at.parentElement
      ) {
        const look = getComputedStyle(at);
        if (look.textDecorationLine !== "none") {
          decorated = look;
          break;
        }
        if (look.display !== "inline") break;
      }
      const lines: string[] = [];
      if (decorated) {
        const size = Number.parseFloat(style.fontSize) || 16;
        const thickness = Math.max(
          1,
          Number.parseFloat(decorated.textDecorationThickness) || size / 14,
        );
        const color = decorated.textDecorationColor || style.color;
        for (const [baseline, run] of runs) {
          const at = [
            ...(decorated.textDecorationLine.includes("underline")
              ? [baseline + Math.max(1, size * 0.1)]
              : []),
            ...(decorated.textDecorationLine.includes("line-through")
              ? [baseline - size * 0.3]
              : []),
          ];
          for (const y of at)
            lines.push(
              `<line x1="${round(run.left)}" y1="${round(y)}" x2="${round(run.right)}" y2="${round(y)}"${paint("stroke", color)} stroke-width="${round(thickness)}"/>`,
            );
        }
      }
      const spacing =
        style.letterSpacing === "normal"
          ? ""
          : ` letter-spacing="${escapeXml(style.letterSpacing)}"`;
      const shadow = textShadow(style.textShadow);
      return `${firstText}<text font-family="${escapeXml(style.fontFamily)}" font-size="${escapeXml(style.fontSize)}" font-weight="${escapeXml(style.fontWeight)}"${stretchOf(style)}${style.fontStyle === "normal" ? "" : ` font-style="${escapeXml(style.fontStyle)}"`} ${paint("fill", style.color)}${spacing}${shadow ? ` filter="url(#${shadow})"` : ""}>${words.join(" ")}</text>${lines.join("")}`;
    };
    const body = targets.map(draw).join("");
    const width = Math.ceil(origin.width);
    const height = Math.ceil(origin.height);
    const style = faces ? `<style>${escapeXml(faces).replaceAll("&quot;", '"')}</style>` : "";
    const under = ground
      ? `<rect width="${width}" height="${height}"${paint("fill", ground)}/>`
      : "";
    return {
      svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}"><defs>${style}${defs.join("")}</defs>${under}${body}</svg>`,
      lacks: [...lacks],
    };
  };

  /**
   * Where an element paints: its box, and the outlines of the drawings in it that show past their
   * own box (half an outline lies outside the shape, a mitred corner a little more), so a shape
   * drawn alone keeps its whole outline.
   */
  const paintedRects = (element: Element): DOMRect[] => {
    const rects = [element.getBoundingClientRect()];
    const drawings = [
      ...(element instanceof SVGSVGElement ? [element] : []),
      ...element.querySelectorAll("svg"),
    ].filter((drawing) => drawing.parentElement?.closest("svg") == null);
    for (const drawing of drawings) {
      const look = getComputedStyle(drawing);
      if (look.overflowX !== "visible" || look.overflowY !== "visible") continue;
      for (const shape of drawing.querySelectorAll<SVGGraphicsElement>(
        "path, rect, circle, ellipse, line, polyline, polygon",
      )) {
        const paint = getComputedStyle(shape);
        if (paint.visibility === "hidden" || paint.stroke === "none") continue;
        const width = Number.parseFloat(paint.strokeWidth) || 0;
        if (width <= 0) continue;
        const matrix = shape.getScreenCTM();
        const scale =
          paint.vectorEffect === "non-scaling-stroke" || matrix === null
            ? 1
            : Math.sqrt(Math.abs(matrix.a * matrix.d - matrix.b * matrix.c));
        const corner =
          paint.strokeLinejoin === "miter" || paint.strokeLinecap === "square" ? Math.SQRT2 : 1;
        const out = (width * scale * corner) / 2;
        const own = shape.getBoundingClientRect();
        rects.push(
          new DOMRect(own.left - out, own.top - out, own.width + out * 2, own.height + out * 2),
        );
      }
    }
    return rects;
  };

  /** `nodes`: the elements drawn together, their union's box; null: the whole screen. */
  /** What of `shown` moves on the page: a shader, an effect whose filter moves (SMIL in it). */
  const movingOf = (shown: ReadonlyArray<Element>) => {
    let shaders = false;
    let effects = false;
    for (const each of shown.flatMap((element) => [element, ...element.querySelectorAll("*")])) {
      if (each.hasAttribute("data-shader")) shaders = true;
      for (const match of getComputedStyle(each).filter.matchAll(/url\("?#([^")]+)"?\)/gu)) {
        if (document.getElementById(match[1]!)?.querySelector("animate")) effects = true;
      }
    }
    return [...(shaders ? ["shaders"] : []), ...(effects ? ["effects"] : [])];
  };

  /** `shownHeight`: the height the canvas shows the screen at, which a whole screen is drawn at. */
  const draw = async (
    nodes: ReadonlyArray<string> | null,
    plain: boolean,
    vector: boolean,
    shownHeight: number | null,
  ) => {
    missing = new Set<string>();
    const node = nodes !== null && nodes.length > 0 ? nodes : null;
    const targets = node
      ? node.map((id) => document.querySelector(`[${nodeAttribute}="${CSS.escape(id)}"]`))
      : [document.body];
    if (targets.some((each) => each === null)) throw new Error("That element is not on the page.");
    const shown = targets as Element[];
    const page = document.documentElement;
    // A screen's file is exactly the frame the canvas shows: its width, and the height the canvas
    // gives it (the one it names, else what it holds, at least its device's height: things that all
    // stand free hold no height of their own). What sticks out (a picture a mask cuts, a layer over
    // the edge) widens nothing.
    const declared = /\bheight\s*=\s*\d/u.test(
      document.querySelector('meta[name="viewport"]')?.getAttribute("content") ?? "",
    );
    const pageWidth = window.innerWidth;
    const holds = Math.ceil(
      Math.max(document.body.scrollHeight, page.getBoundingClientRect().height),
    );
    const pageHeight = declared ? window.innerHeight : Math.max(Math.ceil(shownHeight ?? 0), holds);
    const unionOf = (rects: ReadonlyArray<DOMRect>) => {
      const left = Math.min(...rects.map((rect) => rect.left));
      const top = Math.min(...rects.map((rect) => rect.top));
      return new DOMRect(
        left,
        top,
        Math.max(...rects.map((rect) => rect.right)) - left,
        Math.max(...rects.map((rect) => rect.bottom)) - top,
      );
    };
    const box = node
      ? unionOf(shown.flatMap(paintedRects))
      : new DOMRect(0, 0, pageWidth, pageHeight);
    const origin = new DOMRect(box.left + scrollX, box.top + scrollY, box.width, box.height);

    const css = await pageCss();
    const clone = page.cloneNode(true) as HTMLElement;
    // What the page draws unseen (a mask's own shape, a hidden layer) stays unseen when one element
    // is drawn alone, though everything in it is then shown: marked before the copy grows.
    const originals = [...page.querySelectorAll("*")];
    const copies = [...clone.querySelectorAll("*")];
    originals.forEach((original, index) => {
      if (getComputedStyle(original).visibility === "hidden")
        copies[index]?.setAttribute("data-export-unseen", "");
    });
    withPaint(page, clone);
    for (const element of clone.querySelectorAll("script, style, link, meta, title"))
      element.remove();
    const marked = clone.querySelectorAll(`[${nodeAttribute}]`);
    const cloneTargets = node
      ? node.map((id) => clone.querySelector(`[${nodeAttribute}="${CSS.escape(id)}"]`))
      : [];
    // One element drawn alone: everything else hidden, the page's ground too.
    // A browser paints the page's ground (the root's, else the body's) over the whole window, and
    // white where neither has one; a drawing paints only boxes, so the whole screen is given it.
    // In a drawing the page is no root, so a body's margin would fold through it and leave a
    // see-through strip on top: it keeps its margins in, as a root does.
    const ground = (element: Element) => getComputedStyle(element).backgroundColor;
    const clear = (color: string) => color === "transparent" || color === "rgba(0, 0, 0, 0)";
    const pageGround = !clear(ground(page))
      ? ground(page)
      : !clear(ground(document.body))
        ? ground(document.body)
        : "#ffffff";
    let only = `html{display:flow-root;min-height:${pageHeight}px;background-color:${pageGround}}`;
    if (node) {
      for (const each of cloneTargets) each?.setAttribute("data-export-target", "");
      only =
        "html,body{background:transparent!important}body *{visibility:hidden!important}[data-export-target],[data-export-target] *{visibility:visible!important}[data-export-unseen]{visibility:hidden!important}";
    }
    for (const element of marked) element.removeAttribute(nodeAttribute);
    // A video stands at its poster in a picture of the page: a drawing shows no film.
    for (const video of clone.querySelectorAll("video")) {
      const poster = video.getAttribute("poster");
      if (!poster) continue;
      const image = document.createElement("img");
      for (const attribute of Array.from(video.attributes)) {
        if (
          !/^(?:src|poster|autoplay|muted|loop|playsinline|controls|preload)$/u.test(attribute.name)
        )
          image.setAttribute(attribute.name, attribute.value);
      }
      image.setAttribute("src", poster);
      video.replaceWith(image);
    }
    await inlinePictures(clone);
    const head =
      clone.querySelector("head") ??
      clone.insertBefore(document.createElement("head"), clone.firstChild);
    const style = document.createElement("style");
    style.textContent = `${css}\n${only}`;
    head.append(style);
    // An effect's filter is found from inside the picture only where the picture's own SVG holds
    // it: the page's holder moves to the drawing's defs.
    const serializer = new XMLSerializer();
    const effectDefs = [
      ...clone.querySelectorAll("[data-mate-effects] filter, [data-mate-masks] mask"),
    ]
      .map((filter) => serializer.serializeToString(filter))
      .join("");
    for (const holder of clone.querySelectorAll("[data-mate-effects], [data-mate-masks]"))
      holder.remove();
    const xhtml = serializer.serializeToString(clone);
    const width = Math.ceil(origin.width);
    const height = Math.ceil(origin.height);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${origin.left} ${origin.top} ${width} ${height}">${effectDefs === "" ? "" : `<defs>${effectDefs}</defs>`}<foreignObject x="0" y="0" width="${pageWidth}" height="${pageHeight}">${xhtml}</foreignObject></svg>`;

    const html = shown
      .map((each) => {
        const markup = each.cloneNode(true) as Element;
        withPaint(each, markup);
        for (const element of [markup, ...markup.querySelectorAll(`[${nodeAttribute}]`)]) {
          element.removeAttribute(nodeAttribute);
        }
        for (const script of markup.querySelectorAll("script")) script.remove();
        return markup.outerHTML + effectsFor(each);
      })
      .join("\n");
    const words = shown.flatMap((each) =>
      wordsOf(each, new DOMRect(box.left, box.top, box.width, box.height)),
    );
    const theme = page.getAttribute("data-theme");
    const pictured = vector
      ? new Map((await Promise.all(shown.map(picturesOf))).flatMap((each) => [...each]))
      : new Map<string, string>();
    const area = new DOMRect(box.left, box.top, box.width, box.height);
    const straight = vector ? straightened(shown, area) : null;
    const natural = vector ? await naturalSizes(shown, pictured) : new Map();
    const drawing = straight
      ? await groundPictures(shown, pictured)
          .then((grounds) =>
            vectorSvg(
              shown,
              area,
              facesOf(css),
              pictured,
              node ? null : pageGround,
              grounds,
              straight.turns,
              natural,
            ),
          )
          .finally(straight.restore)
      : null;
    return {
      svg,
      width,
      height,
      holds,
      words,
      html,
      plain: plain ? shown.map(plainHtml).join("\n") : null,
      vectorLacks: drawing?.lacks ?? [],
      moving: movingOf(shown),
      vector: drawing?.svg ?? null,
      css,
      theme,
      missing: [...missing],
      pictures: Object.fromEntries(
        (await Promise.all(shown.map(picturesOf))).flatMap((each) => [...each]),
      ),
    };
  };

  let ready: Promise<void> | null = null;
  addEventListener("message", (event) => {
    const data = event.data as {
      protocol?: string;
      message?: {
        id?: number;
        nodes?: ReadonlyArray<string> | null;
        plain?: boolean;
        vector?: boolean;
        height?: number;
      };
    };
    if (
      event.source !== parent ||
      data?.protocol !== protocol ||
      typeof data.message?.id !== "number"
    )
      return;
    const id = data.message.id;
    ready ??= settled();
    void ready
      .then(() =>
        draw(
          data.message?.nodes ?? null,
          data.message?.plain === true,
          data.message?.vector === true,
          typeof data.message?.height === "number" ? data.message.height : null,
        ),
      )
      .then(
        (drawn) => post({ id, drawn }),
        // The canvas words it (`failureWords`): only the reason crosses.
        (error: unknown) => post({ id, error: String(error) }),
      );
  });
  post({ ready: true });
}

/** A design file's bytes as a data address, for the export frame's page; null for one that will not come. */
export async function designFileAsData(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { credentials: "omit" });
    if (!response.ok) return null;
    // A photo's flat picture leaves without its state (its layers' names are a person's words).
    const read = await response.blob();
    const blob = new Blob([withoutState(new Uint8Array(await read.arrayBuffer())) as BlobPart], {
      type: read.type,
    });
    return await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.addEventListener("load", () => resolve(String(reader.result)));
      reader.addEventListener("error", () => reject(reader.error ?? new Error("unreadable")));
      reader.readAsDataURL(blob);
    });
  } catch {
    return null;
  }
}

/** A style sheet's words at another site, for a page brought in whole (`bringOutsideIn`); null when it will not come. */
export async function outsideText(url: string): Promise<string | null> {
  try {
    const response = await fetch(url, { credentials: "omit" });
    return response.ok ? await response.text() : null;
  } catch {
    return null;
  }
}

/** The runtime as a page's script. */
export const exportRuntimeScript = (nodeAttribute: string) =>
  `(${exportRuntime.toString()})(${JSON.stringify(EXPORT_PROTOCOL)}, ${JSON.stringify(nodeAttribute)}, ${JSON.stringify(INHERITED_LOOK)}, ${JSON.stringify(OWN_LOOK)});`;
