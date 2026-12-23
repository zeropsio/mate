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
  readonly words: ReadonlyArray<DrawnWords>;
  /** The element's own markup, the body's for a whole screen; no script, no node marks. */
  readonly html: string;
  /** Asked for a copy: the element with its look written on it as plain CSS, no class. */
  readonly plain: string | null;
  readonly css: string;
  /** The theme the page shows (`dark`); null for the base one. */
  readonly theme: string | null;
  /** The addresses of pictures, fonts and stylesheets that could not be put in: they draw as missing. */
  readonly missing: ReadonlyArray<string>;
}

function exportRuntime(protocol: string, nodeAttribute: string) {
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
      await Promise.all(styles.map((style) => expandImports(style.textContent, location.href, 0)))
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
        const data = await inline(url[2]!);
        return data ? `url("${data}")` : url[0];
      });
    });
    // Pictures the CSS names (`bg-[url(…)]`).
    return replaceAsync(css, URL_IN_CSS, async (match) => {
      const url = match[2]!;
      if (url.startsWith("data:") || url.startsWith("#") || !/^https?:/u.test(url)) return match[0];
      const data = await inline(url);
      return data ? `url("${data}")` : match[0];
    });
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
        inline(new URL(source, location.href).href).then((data) => {
          if (data) image.setAttribute("src", data);
        }),
      );
    }
    for (const image of root.querySelectorAll("image")) {
      const source = image.getAttribute("href") ?? image.getAttribute("xlink:href") ?? "";
      if (!source || source.startsWith("data:")) continue;
      jobs.push(
        inline(new URL(source, location.href).href).then((data) => {
          if (data) image.setAttribute("href", data);
        }),
      );
    }
    for (const element of root.querySelectorAll<HTMLElement>("[style*='url(']")) {
      const style = element.getAttribute("style") ?? "";
      jobs.push(
        replaceAsync(style, URL_IN_CSS, async (match) => {
          const data = await inline(new URL(match[2]!, location.href).href);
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
  const INHERITED = new Set([
    "color",
    "font-family",
    "font-size",
    "font-style",
    "font-weight",
    "font-variant",
    "line-height",
    "letter-spacing",
    "word-spacing",
    "text-align",
    "text-indent",
    "text-transform",
    "white-space",
    "visibility",
    "cursor",
    "list-style-type",
    "list-style-position",
    "direction",
    "font-feature-settings",
    "font-variation-settings",
    "-webkit-font-smoothing",
    "text-shadow",
    "tab-size",
    "hyphens",
    "quotes",
  ]);

  /**
   * The element with its look written on each element as plain CSS (`style`), no class and no
   * stylesheet: a page it is pasted into shows it as drawn here, and keeps its own look.
   */
  const plainHtml = (target: Element) => {
    const probeFrame = document.createElement("iframe");
    probeFrame.style.cssText = "position:fixed;width:0;height:0;border:0;visibility:hidden";
    document.body.append(probeFrame);
    const probe = probeFrame.contentDocument!;
    const defaults = new Map<string, CSSStyleDeclaration>();
    const defaultOf = (tag: string) => {
      let known = defaults.get(tag);
      if (!known) {
        const element = probe.createElementNS(
          tag === "svg" || tag === "path"
            ? "http://www.w3.org/2000/svg"
            : "http://www.w3.org/1999/xhtml",
          tag,
        );
        probe.body.append(element);
        known = probeFrame.contentWindow!.getComputedStyle(element);
        defaults.set(tag, known);
      }
      return known;
    };
    const clone = target.cloneNode(true) as Element;
    const originals = [target, ...target.querySelectorAll("*")];
    const copies = [clone, ...clone.querySelectorAll("*")];
    const written: Array<[Element, string]> = [];
    originals.forEach((original, index) => {
      const own = getComputedStyle(original);
      const parentStyle =
        original.parentElement && index > 0 ? getComputedStyle(original.parentElement) : null;
      const fallback = defaultOf(original.localName);
      const declarations: string[] = [];
      for (let at = 0; at < own.length; at++) {
        const name = own[at]!;
        if (name.startsWith("--") || name.startsWith("transition") || name.startsWith("animation"))
          continue;
        const value = own.getPropertyValue(name);
        if (INHERITED.has(name)) {
          if (
            parentStyle
              ? parentStyle.getPropertyValue(name) === value
              : fallback.getPropertyValue(name) === value
          )
            continue;
        } else if (fallback.getPropertyValue(name) === value) continue;
        // The box's own size only where the file sets it: words and children size the rest.
        if (
          (name === "width" ||
            name === "height" ||
            name === "inline-size" ||
            name === "block-size") &&
          !/^(img|svg|video|canvas|input|iframe)$/u.test(original.localName)
        )
          continue;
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
        declarations.push(`${name}: ${value}`);
      }
      written.push([copies[index]!, declarations.join("; ")]);
    });
    for (const [copy, style] of written) {
      copy.removeAttribute("class");
      copy.removeAttribute(nodeAttribute);
      if (style) copy.setAttribute("style", style);
      else copy.removeAttribute("style");
    }
    probeFrame.remove();
    return clone.outerHTML;
  };

  const draw = async (node: string | null, plain: boolean) => {
    missing = new Set<string>();
    const target = node
      ? document.querySelector(`[${nodeAttribute}="${CSS.escape(node)}"]`)
      : document.body;
    if (!target) throw new Error("That element is not on the screen.");
    const page = document.documentElement;
    const pageWidth = Math.max(page.scrollWidth, window.innerWidth);
    const pageHeight = Math.max(page.scrollHeight, document.body.scrollHeight);
    const box = node ? target.getBoundingClientRect() : new DOMRect(0, 0, pageWidth, pageHeight);
    const origin = new DOMRect(box.left + scrollX, box.top + scrollY, box.width, box.height);

    const css = await pageCss();
    const clone = page.cloneNode(true) as HTMLElement;
    for (const element of clone.querySelectorAll("script, style, link, meta, title"))
      element.remove();
    const marked = clone.querySelectorAll(`[${nodeAttribute}]`);
    const cloneTarget = node
      ? clone.querySelector(`[${nodeAttribute}="${CSS.escape(node)}"]`)
      : clone.querySelector("body");
    // One element drawn alone: everything else hidden, the page's ground too.
    // A browser paints the page's ground (the root's, else the body's) over the whole window, and
    // white where neither has one; a drawing paints only boxes, so the whole screen is given it.
    const ground = (element: Element) => getComputedStyle(element).backgroundColor;
    const clear = (color: string) => color === "transparent" || color === "rgba(0, 0, 0, 0)";
    const pageGround = !clear(ground(page))
      ? ground(page)
      : !clear(ground(document.body))
        ? ground(document.body)
        : "#ffffff";
    let only = `html{min-height:${pageHeight}px;background-color:${pageGround}}`;
    if (node && cloneTarget) {
      cloneTarget.setAttribute("data-export-target", "");
      only =
        "html,body{background:transparent!important}body *{visibility:hidden!important}[data-export-target],[data-export-target] *{visibility:visible!important}";
    }
    for (const element of marked) element.removeAttribute(nodeAttribute);
    await inlinePictures(clone);
    const head =
      clone.querySelector("head") ??
      clone.insertBefore(document.createElement("head"), clone.firstChild);
    const style = document.createElement("style");
    style.textContent = `${css}\n${only}`;
    head.append(style);
    const xhtml = new XMLSerializer().serializeToString(clone);
    const width = Math.ceil(origin.width);
    const height = Math.ceil(origin.height);
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="${origin.left} ${origin.top} ${width} ${height}"><foreignObject x="0" y="0" width="${pageWidth}" height="${pageHeight}">${xhtml}</foreignObject></svg>`;

    const markup = target.cloneNode(true) as Element;
    for (const element of [markup, ...markup.querySelectorAll(`[${nodeAttribute}]`)]) {
      element.removeAttribute(nodeAttribute);
    }
    for (const script of markup.querySelectorAll("script")) script.remove();
    const html = markup.outerHTML;
    const words = wordsOf(target, new DOMRect(box.left, box.top, box.width, box.height));
    const theme = page.getAttribute("data-theme");
    return {
      svg,
      width,
      height,
      words,
      html,
      plain: plain ? plainHtml(target) : null,
      css,
      theme,
      missing: [...missing],
    };
  };

  let ready: Promise<void> | null = null;
  addEventListener("message", (event) => {
    const data = event.data as {
      protocol?: string;
      message?: { id?: number; node?: string | null; plain?: boolean };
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
      .then(() => draw(data.message?.node ?? null, data.message?.plain === true))
      .then(
        (drawn) => post({ id, drawn }),
        // The canvas words it (`failureWords`): only the reason crosses.
        (error: unknown) => post({ id, error: String(error) }),
      );
  });
  post({ ready: true });
}

/** The runtime as a page's script. */
export const exportRuntimeScript = (nodeAttribute: string) =>
  `(${exportRuntime.toString()})(${JSON.stringify(EXPORT_PROTOCOL)}, ${JSON.stringify(nodeAttribute)});`;
