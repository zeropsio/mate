/**
 * The paint runtime: a page's script that draws its shaders, scripts and grain. The same script
 * runs on the canvas's sandboxed frames, in a page an agent looks at and in an exported page.
 *
 * Each element that names code gets a shadow root: a canvas behind its own content for a shader,
 * a tile of grain above that, what a script drew, then a `<slot>` for the element's own children.
 * The file's elements are never touched, so a frame's morph and the inspector see only them.
 *
 * Every shader of a page draws through ONE WebGL2 context, copied into each element's own canvas;
 * that canvas keeps its last picture, which is the still a page shows while it may not move. A
 * page in a frame starts still and moves only once its host says so (`{ paint: "budget" }`): the
 * host lets only a few pages move at once, because a browser keeps only so many contexts.
 */
import { CODE_SCRIPT_TYPE } from "./code.ts";
import { MOTION_KEY, type MotionControl } from "../motion.ts";
import type {
  PageCanvas,
  PageElement,
  PageNode,
  PageScope,
  PageShadowRoot,
  Pen2D,
} from "./page.ts";
import { makeShaderPainter } from "./painter.ts";
import { SHADER_PRELUDE } from "./prelude.ts";

/** What a page's host may tell its paint runtime, by `postMessage`. */
export type ToPaint =
  /** Whether the page's shaders move, and its device pixels per CSS pixel as it is shown. */
  | { readonly paint: "budget"; readonly live: boolean; readonly scale: number }
  /** The pointer in the page's own CSS pixels; null when it left. */
  | { readonly paint: "pointer"; readonly x: number | null; readonly y: number | null }
  /**
   * A value shown on the element `node` while it is scrubbed, never written: `attribute` set to
   * `value`, or back to the file's with `value` null; no `attribute` ends every preview of it.
   */
  | {
      readonly paint: "preview";
      readonly node: string;
      readonly attribute: string | null;
      readonly value: string | null;
    }
  /**
   * Asks what the runtime drew for the element `node` (its `data-node`): a script's drawing in it,
   * or the `<mask>` a mask group stands under; answered as `PaintDrawn`.
   */
  | { readonly paint: "drawn"; readonly id: number; readonly node: string };

/** The runtime's answer to `drawn`: the script's elements or the mask as markup, null for none. */
export interface PaintDrawn {
  readonly paint: "drawn";
  readonly id: number;
  readonly html: string | null;
}

function paintRuntime(
  page: PageScope,
  makePainter: typeof makeShaderPainter,
  prelude: string,
  codeType: string,
  moving: boolean,
  motionKey: string,
): void {
  const flag = page as unknown as { __matePaint?: boolean };
  if (flag.__matePaint) return;
  flag.__matePaint = true;
  const { document, CSS, performance } = page;
  // Drawn by the browser's own frames even while the page is held (`pageMotion`): a held page's
  // shader still draws its still; its time is the page's, which stands while it is held.
  const pageMotion = (page as unknown as Record<symbol, MotionControl | undefined>)[
    Symbol.for(motionKey)
  ];
  const requestAnimationFrame = (callback: (now: number) => void) =>
    pageMotion
      ? pageMotion.native.requestAnimationFrame(callback)
      : page.requestAnimationFrame(callback);
  const isNode = (value: unknown): value is PageNode =>
    typeof value === "object" && value !== null && "nodeType" in value;

  interface InputSpec {
    name: string;
    kind: "number" | "color" | "text" | "choice";
    fallback: string;
    choices: string[];
  }
  interface Code {
    text: string;
    inputs: InputSpec[];
  }
  interface Target {
    host: PageElement;
    root: PageShadowRoot;
    shader: PageCanvas;
    pen: Pen2D | null;
    grain: PageElement;
    drawn: PageElement;
    notice: PageElement;
    width: number;
    height: number;
    visible: boolean;
    /** Whether its picture shows what it is now: a still is drawn again only when it does not. */
    still: boolean;
    scriptKey: string;
    values: Record<string, number | number[]> | null;
  }

  const inFrame = page.parent !== page;
  let live = !inFrame || moving;
  let sleeping = false;
  let scale = Math.min(page.devicePixelRatio || 1, 2);
  const motion = page.matchMedia("(prefers-reduced-motion: reduce)");
  const began = performance.now();
  /** The time a still shows: far enough in that every shader has its shape. */
  const STILL_TIME = 7.3;
  /** The most device pixels one element's shader draws: a big ground stays cheap. */
  const MAX_PIXELS = 1_100_000;
  /** The fewest device pixels per CSS pixel a shader draws at: a screen seen from far is small. */
  const MIN_SCALE = 1 / 16;

  const targets = new Map<PageElement, Target>();
  const ATTRIBUTES = ["data-shader", "data-script", "data-grain"];
  const SELECTOR = ATTRIBUTES.map((name) => `[${name}]`).join(",");

  // ── Code ─────────────────────────────────────────────────────────────────────────────────

  const codeOf = (file: string | null): Code | null => {
    if (file === null) return null;
    const script = document.querySelector(
      `script[type="${codeType}"][data-file="${CSS.escape(file.trim())}"]`,
    );
    if (script === null) return null;
    let inputs: InputSpec[] = [];
    try {
      inputs = JSON.parse(script.getAttribute("data-inputs") ?? "[]") as InputSpec[];
    } catch {
      inputs = [];
    }
    return { text: script.textContent ?? "", inputs };
  };

  const attributeOf = (name: string) =>
    `data-${name.replace(/[A-Z]/g, (upper) => `-${upper.toLowerCase()}`)}`;
  /** Values a host shows while one is scrubbed, by attribute; the file's next change ends them. */
  const previews = new Map<PageElement, Record<string, string>>();
  const attributeValue = (host: PageElement, attribute: string) =>
    previews.get(host)?.[attribute] ?? host.getAttribute(attribute);
  const rawValue = (host: PageElement, input: InputSpec) =>
    attributeValue(host, attributeOf(input.name)) ?? input.fallback;

  // Any CSS colour, a variable of the theme included, as straight RGBA 0–1.
  const probe = document.createElement("canvas");
  probe.width = 1;
  probe.height = 1;
  const probePen = probe.getContext("2d", { willReadFrequently: true });
  const colours = new Map<string, number[]>();
  const colourOf = (host: PageElement, value: string): number[] => {
    let css = value.trim();
    for (let depth = 0; depth < 4 && css.startsWith("var("); depth += 1) {
      const match = /^var\(\s*(--[\w-]+)\s*(?:,\s*(.+))?\)$/s.exec(css);
      if (match === null) break;
      const resolved = page.getComputedStyle(host).getPropertyValue(match[1]!).trim();
      css = resolved !== "" ? resolved : (match[2] ?? "transparent").trim();
    }
    const known = colours.get(css);
    if (known) return known;
    let rgba = [0, 0, 0, 0];
    if (probePen) {
      probePen.globalCompositeOperation = "copy";
      probePen.fillStyle = "#00000000";
      probePen.fillStyle = css;
      probePen.fillRect(0, 0, 1, 1);
      const data = probePen.getImageData(0, 0, 1, 1).data;
      rgba = [data[0]! / 255, data[1]! / 255, data[2]! / 255, data[3]! / 255];
    }
    if (colours.size > 400) colours.clear();
    colours.set(css, rgba);
    return rgba;
  };

  const valuesOf = (target: Target, code: Code): Record<string, number | number[]> => {
    const values: Record<string, number | number[]> = {};
    for (const input of code.inputs) {
      const raw = rawValue(target.host, input);
      if (input.kind === "number") {
        const number = Number.parseFloat(raw);
        values[input.name] = Number.isFinite(number)
          ? number
          : Number.parseFloat(input.fallback) || 0;
      } else if (input.kind === "color") values[input.name] = colourOf(target.host, raw);
      else if (input.kind === "choice")
        values[input.name] = Math.max(0, input.choices.indexOf(raw));
    }
    return values;
  };

  // ── Elements ─────────────────────────────────────────────────────────────────────────────

  const sizes = new page.ResizeObserver((entries) => {
    for (const entry of entries) {
      const target = targets.get(entry.target as PageElement);
      if (!target) continue;
      target.width = target.host.clientWidth;
      target.height = target.host.clientHeight;
      target.still = false;
    }
    wake();
  });
  const seen = new page.IntersectionObserver((entries) => {
    for (const entry of entries) {
      const target = targets.get(entry.target as PageElement);
      if (target) target.visible = entry.isIntersecting === true;
    }
    wake();
  });

  const SHADOW_STYLE =
    ":host{position:relative;isolation:isolate}" +
    ".paint{position:absolute;inset:0;width:100%;height:100%;border-radius:inherit;pointer-events:none;z-index:-1;display:none}" +
    ".grain{mix-blend-mode:overlay;background-size:160px 160px}" +
    ".drawn{display:contents}" +
    ".notice{position:absolute;left:6px;bottom:6px;z-index:2;max-width:calc(100% - 12px);padding:3px 6px;border-radius:4px;background:#b4235a;color:#fff;font:500 11px/15px ui-monospace,monospace;white-space:pre-wrap;display:none;pointer-events:none}";

  const adopt = (host: PageElement): Target | null => {
    let root = host.shadowRoot;
    if (root === null) {
      try {
        root = host.attachShadow({ mode: "open" });
      } catch {
        return null;
      }
    }
    root.innerHTML = `<style>${SHADOW_STYLE}</style><canvas class="paint" part="shader"></canvas><div class="paint grain" part="grain"></div><div class="drawn" part="drawn"></div><slot></slot><div class="notice" role="status"></div>`;
    const shader = root.querySelector("canvas") as PageCanvas;
    const target: Target = {
      host,
      root,
      shader,
      pen: null,
      grain: root.querySelector(".grain") as PageElement,
      drawn: root.querySelector(".drawn") as PageElement,
      notice: root.querySelector(".notice") as PageElement,
      width: host.clientWidth,
      height: host.clientHeight,
      visible: !inFrame,
      still: false,
      scriptKey: "",
      values: null,
    };
    sizes.observe(host);
    seen.observe(host);
    return target;
  };

  /** Takes in elements that came, lets go of ones that left; `all` reads every one again. */
  const scan = (all: boolean) => {
    const now = new Set(Array.from(document.querySelectorAll(SELECTOR)));
    for (const [host, target] of targets) {
      if (now.has(host) && host.isConnected) continue;
      sizes.unobserve(host);
      seen.unobserve(host);
      // An element that keeps standing but names no code any more shows only its own children.
      if (host.isConnected) target.root.innerHTML = "<slot></slot>";
      targets.delete(host);
    }
    for (const host of now) {
      if (targets.has(host)) continue;
      const target = adopt(host);
      if (!target) continue;
      targets.set(host, target);
      refresh(target);
    }
    if (all) for (const target of targets.values()) refresh(target);
    wake();
  };

  const say = (target: Target, text: string | null) => {
    target.notice.textContent = text ?? "";
    target.notice.style.display = text === null ? "none" : "block";
  };

  /** Reads an element's grain and script again; its shader's values are read when it draws. */
  const refresh = (target: Target) => {
    const { host } = target;
    target.values = null;
    target.still = false;
    const grain = Number.parseFloat(attributeValue(host, "data-grain") ?? "");
    target.grain.style.display = Number.isFinite(grain) && grain > 0 ? "block" : "none";
    if (Number.isFinite(grain) && grain > 0) {
      target.grain.style.backgroundImage = `url("${grainTile()}")`;
      target.grain.style.opacity = String(Math.min(1, grain));
    }
    target.shader.style.display = host.hasAttribute("data-shader") ? "block" : "none";
    runScript(target);
  };

  let tile = "";
  const grainTile = () => {
    if (tile !== "") return tile;
    const canvas = document.createElement("canvas");
    canvas.width = 160;
    canvas.height = 160;
    const pen = canvas.getContext("2d");
    if (!pen) return "";
    const image = pen.createImageData(160, 160);
    let seed = 1234567;
    for (let index = 0; index < image.data.length; index += 4) {
      seed = (seed * 1103515245 + 12345) & 0x7fffffff;
      const grey = 128 + ((seed >> 8) % 128) - 64;
      image.data[index] = grey;
      image.data[index + 1] = grey;
      image.data[index + 2] = grey;
      image.data[index + 3] = 255;
    }
    pen.putImageData(image, 0, 0);
    tile = canvas.toDataURL();
    return tile;
  };

  // ── Scripts ──────────────────────────────────────────────────────────────────────────────

  const scripts = new Map<string, (input: unknown, size: unknown) => unknown>();
  const runScript = (target: Target) => {
    const file = target.host.getAttribute("data-script");
    if (file === null) {
      if (target.scriptKey !== "") target.drawn.replaceChildren();
      target.scriptKey = "";
      return;
    }
    const code = codeOf(file);
    if (code === null) {
      say(target, `No script “${file}” in this design`);
      return;
    }
    const input: Record<string, string | number> = {};
    for (const spec of code.inputs) {
      const raw = rawValue(target.host, spec);
      input[spec.name] = spec.kind === "number" ? Number.parseFloat(raw) || 0 : raw;
    }
    const usesSize = /\bsize\b/.test(code.text);
    const key = `${file}\u0000${code.text}\u0000${JSON.stringify(input)}\u0000${usesSize ? `${target.width}x${target.height}` : ""}`;
    if (key === target.scriptKey) return;
    target.scriptKey = key;
    let run = scripts.get(code.text);
    try {
      if (!run) {
        // eslint-disable-next-line no-new-func
        run = new Function("input", "size", code.text) as (
          input: unknown,
          size: unknown,
        ) => unknown;
        scripts.set(code.text, run);
      }
      const out = run(
        Object.freeze(input),
        Object.freeze({ width: target.width, height: target.height }),
      );
      if (typeof out === "string") target.drawn.innerHTML = out;
      else if (isNode(out)) target.drawn.replaceChildren(out);
      else if (Array.isArray(out))
        target.drawn.replaceChildren(...out.filter((each): each is PageNode => isNode(each)));
      else target.drawn.replaceChildren();
      say(target, null);
    } catch (error) {
      say(target, `${file}: ${String((error as { message?: unknown } | null)?.message ?? error)}`);
    }
  };

  // ── Shaders ──────────────────────────────────────────────────────────────────────────────

  const painter = makePainter(page, prelude);

  // Where the pointer is, for a shader that follows it: a page of its own sees real pointer
  // events; a frame on the canvas is told by its host (`{ paint: "pointer" }`).
  let client: { x: number; y: number } | null = null;
  page.addEventListener("pointermove", (event) => {
    client = { x: event.clientX, y: event.clientY };
  });
  document.documentElement.addEventListener("pointerleave", () => {
    client = null;
  });
  const pointerOver = (target: Target): [number, number] | null => {
    if (client === null) return null;
    const box = target.host.getBoundingClientRect();
    if (box.width === 0 || box.height === 0) return null;
    return [(client.x - box.left) / box.width, (client.y - box.top) / box.height];
  };

  /** Draws one element's shader at `time`; false when it has none or it cannot draw. */
  const drawShader = (target: Target, time: number): boolean => {
    const file = target.host.getAttribute("data-shader");
    const code = codeOf(file);
    if (code === null) {
      say(target, file === null ? null : `No shader “${file}” in this design`);
      return false;
    }
    const cssWidth = Math.max(1, target.width);
    const cssHeight = Math.max(1, target.height);
    let density = Math.max(MIN_SCALE, Math.min(scale, 2));
    const pixels = cssWidth * cssHeight * density * density;
    if (pixels > MAX_PIXELS) density *= Math.sqrt(MAX_PIXELS / pixels);
    const width = Math.max(1, Math.round(cssWidth * density));
    const height = Math.max(1, Math.round(cssHeight * density));
    target.values ??= valuesOf(target, code);
    const canvas = target.shader;
    if (canvas.width !== width || canvas.height !== height) {
      canvas.width = width;
      canvas.height = height;
      target.pen = null;
    }
    target.pen ??= canvas.getContext("2d");
    if (!target.pen) return false;
    const failed = painter.draw(code, target.values, {
      pen: target.pen,
      width: cssWidth,
      height: cssHeight,
      pixels: [width, height],
      time,
      pointer: pointerOver(target),
    });
    say(target, failed === null ? null : `${file}: ${failed}`);
    return failed === null;
  };

  // ── The loop ─────────────────────────────────────────────────────────────────────────────

  let frame = 0;
  /**
   * The motion of the page's effects (SMIL in their filters, `effects.ts`) follows the shaders':
   * moving only while the page may move, held at their first moment otherwise. Written out here,
   * as this function is sent as its own text: `data-mate-effects` is `EFFECTS_HOLDER_ATTRIBUTE`.
   */
  let effectsMoving: boolean | null = null;
  const holdEffects = () => {
    const moving = live && !sleeping && !motion.matches;
    const holders = Array.from(
      document.querySelectorAll("[data-mate-effects]"),
    ) as unknown as ReadonlyArray<{
      pauseAnimations(): void;
      unpauseAnimations(): void;
      setCurrentTime(seconds: number): void;
      dataset: Record<string, string | undefined>;
    }>;
    if (moving === effectsMoving && holders.every((holder) => holder.dataset.held !== undefined))
      return;
    effectsMoving = moving;
    for (const holder of holders) {
      holder.dataset.held = "";
      if (moving) holder.unpauseAnimations();
      else {
        holder.pauseAnimations();
        holder.setCurrentTime(0);
      }
    }
  };

  // ── Masks a text or a drawing makes ──────────────────────────────────────────────────────────
  // A group's first child that says `data-mask` (naming.ts's MASK_ATTRIBUTE) masks its group by its
  // own outline: each word as SVG text in its own font where the page set it, a drawing as a copy
  // of itself. They stand in one hidden `<svg data-mate-masks>`; the group's mask points there.
  // Drawn again only when what they would draw changed, so a page's own edits cost one compare.
  interface MaskNode {
    readonly isConnected: boolean;
    readonly parentElement: MaskNode | null;
    readonly textContent: string | null;
    readonly outerHTML: string;
    readonly style: {
      getPropertyValue(name: string): string;
      setProperty(name: string, value: string): void;
      visibility: string;
    };
    getBoundingClientRect(): { left: number; top: number; width: number; height: number };
    cloneNode(deep: boolean): MaskNode;
    closest(selector: string): MaskNode | null;
    setAttribute(name: string, value: string): void;
    removeAttribute(name: string): void;
    readonly localName: string;
    innerHTML: string;
    append(node: MaskNode): void;
  }
  const pageDocument = document as unknown as {
    readonly body: MaskNode;
    createElementNS(namespace: string, tag: string): MaskNode;
    createRange(): {
      setStart(node: MaskNode, at: number): void;
      setEnd(node: MaskNode, at: number): void;
      getBoundingClientRect(): { left: number; top: number; width: number };
    };
    createTreeWalker(root: MaskNode, show: number): { nextNode(): MaskNode | null };
    querySelectorAll(selector: string): ArrayLike<MaskNode>;
    readonly fonts?: { addEventListener(type: string, listener: () => void): void };
  };
  const styleOf = page.getComputedStyle as unknown as (node: MaskNode) => Record<string, string>;
  const escapeXml = (text: string) =>
    text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
  const maskIds = new WeakMap<MaskNode, string>();
  let maskDrawn = new WeakMap<MaskNode, string>();
  let maskHolder: MaskNode | null = null;
  let maskCount = 0;
  const outlineOf = (source: MaskNode, at: { left: number; top: number }): string => {
    const box = source.getBoundingClientRect();
    if (source.localName === "svg") {
      const copy = source.cloneNode(true);
      copy.removeAttribute("class");
      copy.removeAttribute("data-node");
      copy.removeAttribute("data-mask");
      copy.setAttribute("x", String(box.left - at.left));
      copy.setAttribute("y", String(box.top - at.top));
      copy.setAttribute("width", String(box.width));
      copy.setAttribute("height", String(box.height));
      copy.style.visibility = "visible";
      return copy.outerHTML;
    }
    const out: string[] = [];
    const walker = pageDocument.createTreeWalker(source, 4);
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const holder = node.parentElement;
      if (holder === null) continue;
      const look = styleOf(holder);
      const font = `font-family="${escapeXml(look.fontFamily ?? "")}" font-size="${look.fontSize}" font-weight="${look.fontWeight}" font-style="${look.fontStyle}" letter-spacing="${look.letterSpacing === "normal" ? "0" : look.letterSpacing}"`;
      const text = node.textContent ?? "";
      const cased = (word: string) =>
        look.textTransform === "uppercase"
          ? word.toUpperCase()
          : look.textTransform === "lowercase"
            ? word.toLowerCase()
            : word;
      for (const match of text.matchAll(/\S+/gu)) {
        const range = pageDocument.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const word = range.getBoundingClientRect();
        if (word.width === 0) continue;
        out.push(
          `<text x="${Math.round((word.left - at.left) * 10) / 10}" y="${Math.round((word.top - at.top) * 10) / 10}" dominant-baseline="text-before-edge" ${font} fill="#fff">${escapeXml(cased(match[0]))}</text>`,
        );
      }
    }
    return out.join("");
  };
  const drawMasks = () => {
    const sources = Array.from(pageDocument.querySelectorAll("[data-mask]"));
    if (sources.length === 0) return;
    if (maskHolder === null || !maskHolder.isConnected) {
      // A page's own edits may take the holder away (a frame's morph keeps only the file's
      // elements): every mask is drawn again into the new one.
      maskDrawn = new WeakMap();
      maskHolder = pageDocument.createElementNS("http://www.w3.org/2000/svg", "svg");
      maskHolder.setAttribute("data-mate-masks", "");
      maskHolder.setAttribute("aria-hidden", "true");
      maskHolder.setAttribute("width", "0");
      maskHolder.setAttribute("height", "0");
      maskHolder.setAttribute("style", "position:absolute;width:0;height:0;overflow:hidden");
      pageDocument.body.append(maskHolder);
    }
    for (const source of sources) {
      const group = source.parentElement;
      if (group === null || source.closest("[data-mate-masks]") !== null) continue;
      let id = maskIds.get(group);
      if (id === undefined) maskIds.set(group, (id = `mate-mask-${(maskCount += 1)}`));
      const at = group.getBoundingClientRect();
      const markup = `<mask id="${id}" style="mask-type:alpha" maskUnits="userSpaceOnUse" maskContentUnits="userSpaceOnUse" x="0" y="0" width="${at.width}" height="${at.height}">${outlineOf(source, at)}</mask>`;
      if (maskDrawn.get(group) !== markup) {
        maskDrawn.set(group, markup);
        const old = Array.from(
          (
            maskHolder as unknown as {
              querySelectorAll(selector: string): ArrayLike<{ remove(): void }>;
            }
          ).querySelectorAll(`#${id}`),
        );
        for (const each of old) each.remove();
        maskHolder.innerHTML += markup;
      }
      const wanted = `url("#${id}")`;
      if (group.style.getPropertyValue("mask-image") !== wanted) {
        group.style.setProperty("mask-image", wanted);
        group.style.setProperty("-webkit-mask-image", wanted);
      }
    }
  };
  pageDocument.fonts?.addEventListener("loadingdone", () => {
    drawMasks();
  });

  const wake = () => {
    holdEffects();
    drawMasks();
    if (frame === 0 && !sleeping) frame = requestAnimationFrame(tick);
  };

  const tick = (now: number) => {
    frame = 0;
    if (sleeping) return;
    const moving = live && !motion.matches;
    const time = moving ? (now - began) / 1000 : STILL_TIME;
    let animated = false;
    for (const target of targets.values()) {
      if (!target.host.hasAttribute("data-shader")) continue;
      if (moving) {
        if (!target.visible) continue;
        if (drawShader(target, time)) {
          animated = true;
          target.still = true;
        }
        continue;
      }
      // Still: drawn once for what it shows now, then left as it is.
      if (!target.still && drawShader(target, time)) target.still = true;
    }
    if (animated) frame = requestAnimationFrame(tick);
    // A page that may not move gives its context back: the browser keeps only a few at once.
    else if (!moving) painter.release();
  };

  // ── Watching the page ────────────────────────────────────────────────────────────────────

  const isCode = (node: PageNode | null) =>
    node !== null &&
    node.nodeName === "SCRIPT" &&
    (node as PageElement).getAttribute("type") === codeType;
  let scanQueued = false;
  const changes = new page.MutationObserver((records) => {
    let structure = false;
    let everything = false;
    for (const record of records) {
      const node = record.target;
      if (record.type === "attributes") {
        const name = record.attributeName ?? "";
        const target = targets.get(node as PageElement);
        if (target && name.startsWith("data-")) previews.delete(target.host);
        if (ATTRIBUTES.includes(name)) structure = true;
        if (name === "data-theme") everything = true;
        else if (target && name.startsWith("data-")) refresh(target);
        continue;
      }
      // A code file's new text, or the theme's styles: every element reads its values again.
      if (isCode(node) || isCode(node.parentNode) || document.head.contains(node))
        everything = true;
      else if (record.type === "childList") structure = true;
    }
    if ((structure || everything) && !scanQueued) {
      scanQueued = true;
      const all = everything;
      page.queueMicrotask(() => {
        scanQueued = false;
        if (all) {
          colours.clear();
          scripts.clear();
          for (const target of targets.values()) target.scriptKey = "";
        }
        scan(all);
      });
    }
    wake();
  });
  const watch = () => {
    changes.observe(document.documentElement, {
      subtree: true,
      childList: true,
      attributes: true,
      characterData: true,
    });
    scan(false);
  };
  motion.addEventListener("change", () => {
    for (const target of targets.values()) target.still = false;
    wake();
  });

  page.addEventListener("message", (event) => {
    if (event.source !== page.parent || inFrame === false) return;
    const data = event.data as {
      paint?: string;
      live?: boolean;
      scale?: number;
      id?: number;
      node?: string;
      attribute?: string | null;
      value?: string | null;
      x?: number;
      y?: number;
      message?: { kind?: string; asleep?: boolean };
    } | null;
    if (!data || typeof data !== "object") return;
    if (data.message?.kind === "sleep") {
      sleeping = data.message.asleep === true;
      if (!sleeping) wake();
      else holdEffects();
      return;
    }
    if (data.paint === "budget") {
      const asked = Number(data.scale);
      const nextScale = Number.isFinite(asked) ? Math.min(Math.max(asked, MIN_SCALE), 2) : scale;
      if (nextScale !== scale) for (const target of targets.values()) target.still = false;
      scale = nextScale;
      live = data.live === true;
      wake();
      return;
    }
    if (data.paint === "preview" && typeof data.node === "string") {
      const host = document.querySelector(`[data-node="${CSS.escape(data.node)}"]`);
      const target = host === null ? undefined : targets.get(host);
      if (!host || !target) return;
      if (typeof data.attribute !== "string") previews.delete(host);
      else {
        const shown = { ...previews.get(host) };
        if (typeof data.value === "string") shown[data.attribute] = data.value;
        else delete shown[data.attribute];
        previews.set(host, shown);
      }
      refresh(target);
      wake();
      return;
    }
    if (data.paint === "pointer") {
      client =
        typeof data.x === "number" && typeof data.y === "number" ? { x: data.x, y: data.y } : null;
      return;
    }
    if (data.paint === "drawn" && typeof data.node === "string") {
      const host = document.querySelector(`[data-node="${CSS.escape(data.node)}"]`);
      const target = host === null ? undefined : targets.get(host);
      const html =
        target && target.scriptKey !== ""
          ? target.drawn.innerHTML
          : host === null
            ? null
            : (maskDrawn.get(host as unknown as MaskNode) ?? null);
      (page.parent as { postMessage(message: unknown, origin: string): void }).postMessage(
        { paint: "drawn", id: data.id, html },
        "*",
      );
    }
  });

  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", watch);
  else watch();
}

/**
 * The runtime as a page's script. `moving`: its shaders move from the start even in a frame, where
 * otherwise they show stills until the host says they may move.
 */
export const paintRuntimeScript = (moving: boolean): string =>
  `(${paintRuntime.toString()})(window, ${makeShaderPainter.toString()}, ${JSON.stringify(SHADER_PRELUDE)}, ${JSON.stringify(CODE_SCRIPT_TYPE)}, ${moving}, ${JSON.stringify(MOTION_KEY)});`;
