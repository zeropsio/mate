/**
 * The script that runs inside every screen's frame (`FRAME_RUNTIME`), put at the end of its page by
 * `composeScreen`. It changes the page in place when the screen's file changes, so a frame never
 * loads twice: new elements draw in, in reading order; moved ones ease to their place; a changed
 * colour eases. It answers what lies under a point, where elements stand and how they look, and
 * shows a dragged value before it is written. The frame never gets pointer events: the canvas owns
 * them and asks.
 *
 * `frameRuntime` is sent as its own source text: it must reference nothing outside itself.
 */
import { FRAME_PROTOCOL } from "./protocol";

/** Computed properties the inspector and the canvas read. */
const LOOK_PROPERTIES = [
  "display",
  "position",
  "flex-direction",
  "flex-wrap",
  "justify-content",
  "align-items",
  "align-self",
  "gap",
  "row-gap",
  "column-gap",
  "grid-template-columns",
  "grid-template-rows",
  "padding-top",
  "padding-right",
  "padding-bottom",
  "padding-left",
  "margin-top",
  "margin-right",
  "margin-bottom",
  "margin-left",
  "width",
  "height",
  "min-width",
  "max-width",
  "min-height",
  "max-height",
  "flex-grow",
  "flex-shrink",
  "flex-basis",
  "left",
  "top",
  "right",
  "bottom",
  "z-index",
  "overflow",
  "font-family",
  "font-size",
  "font-weight",
  "font-style",
  "line-height",
  "letter-spacing",
  "text-align",
  "text-transform",
  "text-decoration-line",
  "color",
  "background-color",
  "background-image",
  "background-size",
  "background-position",
  "border-top-width",
  "border-right-width",
  "border-bottom-width",
  "border-left-width",
  "border-top-color",
  "border-top-style",
  "border-top-left-radius",
  "border-top-right-radius",
  "border-bottom-right-radius",
  "border-bottom-left-radius",
  "box-shadow",
  "filter",
  "backdrop-filter",
  "opacity",
  "mix-blend-mode",
  "visibility",
  "rotate",
  "scale",
  "transform",
  "object-fit",
  "white-space",
  "justify-items",
];

function frameRuntime(protocol: string, lookProperties: ReadonlyArray<string>) {
  const own = document.currentScript;
  // Every message says which version of the screen's text the page was when it was sent.
  const post = (message: object) =>
    window.parent.postMessage({ protocol, message: { ...message, version } }, "*");
  const EASE = "cubic-bezier(0.2, 0.8, 0.2, 1)";
  const EASED_PROPERTIES = [
    "color",
    "backgroundColor",
    "borderTopColor",
    "borderRightColor",
    "borderBottomColor",
    "borderLeftColor",
    "opacity",
    "boxShadow",
    "borderTopLeftRadius",
    "borderTopRightRadius",
    "borderBottomRightRadius",
    "borderBottomLeftRadius",
  ] as const;
  type Eased = Partial<Record<(typeof EASED_PROPERTIES)[number], string>>;

  // The frame never gets real pointer events, so every element answers a hit test.
  // A component the design does not have draws as a named placeholder, so a typo is seen.
  const hitStyle = document.createElement("style");
  hitStyle.textContent =
    "*{pointer-events:auto!important}html{background:Canvas}" +
    "[data-mate-missing]{display:flex!important;align-items:center;justify-content:center;min-width:120px;min-height:40px;padding:8px 12px;border:1px dashed #e5267a;border-radius:6px;background:rgb(229 38 122/0.06);color:#c21d66;font:500 12px/16px ui-sans-serif,system-ui,sans-serif}" +
    "[data-mate-missing]>*{display:none!important}" +
    "[data-mate-missing]::before{content:attr(data-mate-missing)}" +
    "[data-mate-typing],[data-mate-typing] *{color:transparent!important;-webkit-text-fill-color:transparent!important}";
  document.head.append(hitStyle);

  let asleep = false;
  /** The version of the screen's text this page now is (0: the page it loaded). */
  let version = 0;
  let waiting: MorphMessage | null = null;
  let watched: string[] = [];
  let lastBoxes = "";
  let lastHeight = -1;
  let followUntil = 0;
  let boxesQueued = false;
  const previewed = new Map<Element, string | null>();
  let editing: { element: HTMLElement; html: string; typed: boolean } | null = null;

  interface MorphMessage {
    kind: "morph";
    imports: string;
    styles: string;
    bodyAttributes: Record<string, string>;
    body: string;
    theme: string | null;
    animate: boolean;
    version: number;
  }

  const elementsOf = (node: string) =>
    Array.from(document.querySelectorAll(`[data-node="${CSS.escape(node)}"]`));

  const boxOf = (elements: Element[]) => {
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const element of elements) {
      const rect = element.getBoundingClientRect();
      if (rect.width === 0 && rect.height === 0 && element.getClientRects().length === 0) continue;
      left = Math.min(left, rect.left);
      top = Math.min(top, rect.top);
      right = Math.max(right, rect.right);
      bottom = Math.max(bottom, rect.bottom);
    }
    if (left === Infinity) return null;
    return {
      x: left + window.scrollX,
      y: top + window.scrollY,
      width: right - left,
      height: bottom - top,
    };
  };

  const measure = () => {
    boxesQueued = false;
    const body = document.body;
    if (!body) return;
    // The root's own box holds the margins its last child lets through the body; the body's
    // scroll height holds what overflows it.
    const height = Math.ceil(
      Math.max(body.scrollHeight, document.documentElement.getBoundingClientRect().height),
    );
    if (height !== lastHeight) {
      lastHeight = height;
      post({ kind: "height", height });
    }
    if (watched.length > 0 || lastBoxes !== "") {
      const boxes: Record<string, object> = {};
      for (const node of watched) {
        const box = boxOf(elementsOf(node));
        if (box) boxes[node] = box;
      }
      const said = JSON.stringify(boxes);
      if (said !== lastBoxes) {
        lastBoxes = said;
        post({ kind: "boxes", boxes });
      }
    }
    // While things ease, the boxes move every frame.
    if (performance.now() < followUntil) queueMeasure();
  };
  // A frame out of view gets no animation frames, and still must say its height: a timer
  // answers when the frame does not.
  const queueMeasure = () => {
    if (boxesQueued) return;
    boxesQueued = true;
    let done = false;
    const once = () => {
      if (done) return;
      done = true;
      measure();
    };
    requestAnimationFrame(once);
    setTimeout(once, 50);
  };
  const followFor = (ms: number) => {
    followUntil = Math.max(followUntil, performance.now() + ms);
    queueMeasure();
  };

  // ── Morph ──────────────────────────────────────────────────────────────────────────────────

  const signature = (node: Node): string => {
    if (node.nodeType !== Node.ELEMENT_NODE) return `#${node.nodeType}`;
    const element = node as Element;
    const words = (element.textContent ?? "").replace(/\s+/g, " ").trim().slice(0, 32);
    return `${element.tagName}|${element.getAttribute("class") ?? ""}|${element.getAttribute("data-name") ?? ""}|${words}`;
  };
  const sameKind = (a: Node, b: Node) =>
    a.nodeType === b.nodeType &&
    (a.nodeType !== Node.ELEMENT_NODE || (a as Element).tagName === (b as Element).tagName);

  interface MorphLog {
    added: Element[];
    changed: Array<{ element: Element; before: Eased }>;
  }

  const easedOf = (element: Element): Eased => {
    const style = getComputedStyle(element);
    const out: Eased = {};
    for (const property of EASED_PROPERTIES) out[property] = style[property];
    return out;
  };

  const morphAttributes = (from: Element, to: Element, log: MorphLog | null) => {
    let changed = false;
    for (const attribute of Array.from(to.attributes)) {
      if (from.getAttribute(attribute.name) !== attribute.value) {
        if (attribute.name === "class" || attribute.name === "style") changed = true;
        else from.setAttribute(attribute.name, attribute.value);
      }
    }
    for (const attribute of Array.from(from.attributes)) {
      if (
        !to.hasAttribute(attribute.name) &&
        attribute.name !== "data-mate-missing" &&
        attribute.name !== "data-mate-typing"
      ) {
        if (attribute.name === "class" || attribute.name === "style") changed = true;
        else from.removeAttribute(attribute.name);
      }
    }
    if (!changed) return;
    if (log && log.changed.length < 400) log.changed.push({ element: from, before: easedOf(from) });
    for (const name of ["class", "style"]) {
      const value = to.getAttribute(name);
      if (value === null) from.removeAttribute(name);
      else from.setAttribute(name, value);
    }
  };

  const morphNode = (from: Node, to: Node, log: MorphLog | null) => {
    if (from.nodeType === Node.TEXT_NODE || from.nodeType === Node.COMMENT_NODE) {
      if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue;
      return;
    }
    morphAttributes(from as Element, to as Element, log);
    morphChildren(from, to, log);
  };

  const morphChildren = (fromParent: Node, toParent: Node, log: MorphLog | null) => {
    const skip = (node: Node | null): Node | null => {
      let current = node;
      while (current && (current === own || current === hitStyle)) current = current.nextSibling;
      return current;
    };
    const wanted = Array.from(toParent.childNodes);
    const signatures = wanted.map(signature);
    let cursor = skip(fromParent.firstChild);
    for (let index = 0; index < wanted.length; index += 1) {
      const next = wanted[index]!;
      const key = signatures[index]!;
      // The same element further on: what stands before it went away.
      let exact: Node | null = null;
      let probe = cursor;
      for (let look = 0; probe && look < 24; look += 1) {
        if (sameKind(probe, next) && signature(probe) === key) {
          exact = probe;
          break;
        }
        probe = skip(probe.nextSibling);
      }
      if (exact && exact !== cursor) {
        // Only drop what stands between when the element under the cursor is wanted nowhere later.
        const cursorKey = cursor ? signature(cursor) : "";
        if (signatures.indexOf(cursorKey, index + 1) !== -1) exact = null;
      }
      if (exact) {
        while (cursor && cursor !== exact) {
          const gone = cursor;
          cursor = skip(cursor.nextSibling);
          if (gone !== own && gone !== hitStyle) fromParent.removeChild(gone);
        }
        morphNode(exact, next, log);
        cursor = skip(exact.nextSibling);
        continue;
      }
      if (
        cursor &&
        sameKind(cursor, next) &&
        signatures.indexOf(signature(cursor), index + 1) === -1
      ) {
        morphNode(cursor, next, log);
        cursor = skip(cursor.nextSibling);
        continue;
      }
      const added = document.importNode(next, true);
      fromParent.insertBefore(added, cursor ?? (fromParent === document.body ? own : null));
      if (log && added.nodeType === Node.ELEMENT_NODE) log.added.push(added as Element);
    }
    while (cursor) {
      const gone = cursor;
      cursor = skip(cursor.nextSibling);
      if (gone !== own && gone !== hitStyle) fromParent.removeChild(gone);
    }
  };

  /** Instances left undrawn by compose are parts the design does not have. */
  const markMissing = () => {
    for (const element of Array.from(document.body.querySelectorAll("*"))) {
      const tag = element.tagName.toLowerCase();
      if (!tag.startsWith("x-")) continue;
      const words = `No component “${tag.slice(2)}”`;
      if (element.getAttribute("data-mate-missing") !== words) {
        element.setAttribute("data-mate-missing", words);
      }
    }
  };

  const tailwindStyle = () =>
    document.querySelector('style[type="text/tailwindcss"]') as HTMLStyleElement | null;

  const morph = (message: MorphMessage) => {
    version = message.version;
    clearPreview();
    clearArranged();
    const body = document.body;
    const animate = message.animate;
    const html = document.documentElement;
    if (message.theme) html.setAttribute("data-theme", message.theme);
    else html.removeAttribute("data-theme");
    const style = tailwindStyle();
    // Font imports change only with the theme: rewritten only then, or fonts would load again.
    // Tailwind's own output is a plain style too: the imports' one is known by its words.
    if (style) {
      let imports = Array.from(document.head.querySelectorAll("style:not([type])")).find(
        (element): element is HTMLStyleElement =>
          element instanceof HTMLStyleElement &&
          (element.hasAttribute("data-mate-imports") ||
            ((element.textContent ?? "").trimStart().startsWith("@import") &&
              element.nextElementSibling === style)),
      );
      if ((imports?.textContent ?? "") !== message.imports) {
        if (!imports) {
          imports = document.createElement("style");
          style.before(imports);
        }
        imports.setAttribute("data-mate-imports", "");
        imports.textContent = message.imports;
      }
    }
    if (style && style.textContent !== message.styles) style.textContent = message.styles;
    for (const [name, value] of Object.entries(message.bodyAttributes)) {
      if (body.getAttribute(name) !== value) body.setAttribute(name, value);
    }
    for (const attribute of Array.from(body.attributes)) {
      if (!(attribute.name in message.bodyAttributes)) body.removeAttribute(attribute.name);
    }
    const template = document.createElement("template");
    template.innerHTML = message.body;
    // Where every element stood, to ease the ones that move.
    const before = new Map<Element, DOMRect>();
    if (animate) {
      const all = body.querySelectorAll("[data-node]");
      for (let i = 0; i < all.length && i < 1500; i += 1) {
        before.set(all[i]!, all[i]!.getBoundingClientRect());
      }
    }
    const log: MorphLog | null = animate ? { added: [], changed: [] } : null;
    morphChildren(body, template.content, log);
    markMissing();
    if (editing && !editing.element.isConnected) editing = null;
    queueMeasure();
    // Tailwind writes its rules for new classes in this task's microtasks: the next frame's
    // callback sees the new look before it is painted, so nothing shows unstyled or jumps.
    requestAnimationFrame(() => {
      if (log) settle(log, before);
      followFor(animate ? 700 : 0);
    });
    // Tailwind built the new classes' rules in the change's own task: looks read now are true. A
    // frame out of view gets no animation frames, so this goes on a timer.
    setTimeout(() => {
      groundPage();
      post({ kind: "drawn" });
    }, 0);
  };

  // A screen stands at least its device's height: the room under a short page is the page's own
  // ground, never the browser's white.
  const groundPage = () => {
    const ground = getComputedStyle(document.body).backgroundColor;
    const clear = ground === "transparent" || ground === "rgba(0, 0, 0, 0)";
    document.documentElement.style.backgroundColor = clear ? "" : ground;
  };

  const settle = (log: MorphLog, before: Map<Element, DOMRect>) => {
    // New elements draw in, outermost only, in reading order.
    const added = new Set(log.added);
    let order = 0;
    for (const element of log.added) {
      let parent = element.parentElement;
      let nested = false;
      while (parent) {
        if (added.has(parent)) {
          nested = true;
          break;
        }
        parent = parent.parentElement;
      }
      if (nested || !(element instanceof HTMLElement || element instanceof SVGElement)) continue;
      const still = getComputedStyle(element).translate === "none";
      element.animate(
        still
          ? [
              { opacity: 0, translate: "0 6px" },
              { opacity: 1, translate: "0 0" },
            ]
          : [{ opacity: 0 }, { opacity: 1 }],
        {
          duration: 280,
          delay: Math.min(order * 28, 560),
          easing: EASE,
          fill: "backwards",
        },
      );
      order += 1;
    }
    // A changed look eases from the old values.
    for (const { element, before: was } of log.changed) {
      if (!element.isConnected) continue;
      const now = easedOf(element);
      const from: Record<string, string> = {};
      const to: Record<string, string> = {};
      for (const property of EASED_PROPERTIES) {
        if (was[property] !== now[property]) {
          from[property] = was[property]!;
          to[property] = now[property]!;
        }
      }
      if (Object.keys(from).length > 0) {
        element.animate([from, to], { duration: 220, easing: EASE });
      }
    }
    // Moved elements ease to their place; inside a moved one, only that one moves.
    const moved = new Map<Element, { dx: number; dy: number }>();
    let count = 0;
    for (const [element, was] of before) {
      if (count >= 240 || !element.isConnected || added.has(element)) continue;
      const now = element.getBoundingClientRect();
      const dx = was.left - now.left;
      const dy = was.top - now.top;
      if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
      let parent = element.parentElement;
      let carried = false;
      while (parent) {
        const shift = moved.get(parent);
        if (shift && Math.abs(shift.dx - dx) < 0.5 && Math.abs(shift.dy - dy) < 0.5) {
          carried = true;
          break;
        }
        parent = parent.parentElement;
      }
      moved.set(element, { dx, dy });
      if (carried || getComputedStyle(element).transform !== "none") continue;
      element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
        duration: 240,
        easing: EASE,
      });
      count += 1;
    }
  };

  // ── Previews and text editing ──────────────────────────────────────────────────────────────

  const clearPreview = () => {
    for (const [element, style] of previewed) {
      if (style === null) element.removeAttribute("style");
      else element.setAttribute("style", style);
    }
    previewed.clear();
  };

  // ── Arranging siblings while a hand drags ──────────────────────────────────────────────────
  // Elements a drag makes room among ease to their offsets; one left out eases back home. Their
  // own style returns when the file's change arrives, or once they are home.
  const arranged = new Map<Element, { style: string | null; timer: number | null }>();
  const ARRANGE = "translate 180ms cubic-bezier(0.2, 0.8, 0.2, 1)";
  const outermostOf = (node: string) =>
    elementsOf(node).filter(
      (element): element is HTMLElement | SVGElement =>
        (element instanceof HTMLElement || element instanceof SVGElement) &&
        !element.parentElement?.closest(`[data-node="${CSS.escape(node)}"]`),
    );
  const restoreArranged = (element: Element) => {
    const kept = arranged.get(element);
    if (!kept) return;
    if (kept.timer !== null) clearTimeout(kept.timer);
    if (kept.style === null) element.removeAttribute("style");
    else element.setAttribute("style", kept.style);
    arranged.delete(element);
  };
  const clearArranged = () => {
    for (const element of [...arranged.keys()]) restoreArranged(element);
  };
  const arrange = (moves: Record<string, readonly [number, number]>) => {
    const moving = new Set<Element>();
    for (const [node, [dx, dy]] of Object.entries(moves)) {
      for (const element of outermostOf(node)) {
        moving.add(element);
        const kept = arranged.get(element);
        if (kept?.timer != null) {
          clearTimeout(kept.timer);
          kept.timer = null;
        }
        if (!kept) arranged.set(element, { style: element.getAttribute("style"), timer: null });
        element.style.setProperty("transition", ARRANGE, "important");
        element.style.setProperty("translate", `${dx}px ${dy}px`, "important");
      }
    }
    for (const [element, kept] of arranged) {
      if (moving.has(element) || kept.timer !== null) continue;
      (element as HTMLElement).style.setProperty("translate", "0px 0px", "important");
      kept.timer = window.setTimeout(() => restoreArranged(element), 220);
    }
    followFor(260);
  };

  const preview = (nodes: string[], set: Record<string, string | null>) => {
    clearPreview();
    for (const node of nodes) {
      for (const element of elementsOf(node)) {
        if (!(element instanceof HTMLElement || element instanceof SVGElement)) continue;
        // A component's elements all answer for its instance: only the outermost take the
        // value, or a nested one would move twice.
        if (element.parentElement?.closest(`[data-node="${CSS.escape(node)}"]`)) continue;
        if (!previewed.has(element)) previewed.set(element, element.getAttribute("style"));
        for (const [name, value] of Object.entries(set)) {
          element.style.setProperty(name, value ?? "unset", "important");
        }
      }
    }
    queueMeasure();
  };

  // While the canvas's editor stands over an element, its words and its inline elements' are
  // hidden (the editor shows them) and follow what is typed, so the page reflows under it.
  const editText = (node: string | null, text: string | undefined) => {
    if (node === null) {
      if (editing) {
        // Given words stay until the file's change arrives; none puts the element back as it was.
        if (text === undefined && editing.typed) editing.element.innerHTML = editing.html;
        editing.element.removeAttribute("data-mate-typing");
      }
      editing = null;
      queueMeasure();
      return;
    }
    const element = elementsOf(node)[0];
    if (!(element instanceof HTMLElement)) return;
    if (!editing || editing.element !== element) {
      editText(null, undefined);
      editing = { element, html: element.innerHTML, typed: false };
      element.setAttribute("data-mate-typing", "");
    }
    if (text !== undefined && element.innerText !== text) {
      element.innerText = text;
      editing.typed = true;
    }
    queueMeasure();
  };

  // ── Questions ──────────────────────────────────────────────────────────────────────────────

  const hit = (x: number, y: number) => {
    const chain: Array<{ node: string; box: object }> = [];
    // What a hand drags travels under the pointer: the question is what lies beneath it.
    const dragged = [...previewed.keys()];
    const top = document
      .elementsFromPoint(x - window.scrollX, y - window.scrollY)
      .find(
        (element) =>
          element !== document.documentElement &&
          !dragged.some((carried) => carried.contains(element)),
      );
    let current = top ? top.closest("[data-node]") : null;
    while (current && current !== document.body) {
      const node = current.getAttribute("data-node")!;
      if (chain[0]?.node !== node) {
        const box = boxOf(elementsOf(node));
        if (box) chain.unshift({ node, box });
      }
      current = current.parentElement ? current.parentElement.closest("[data-node]") : null;
    }
    return chain;
  };

  const layoutOf = (element: Element | null): "row" | "column" | "grid" | "flow" => {
    if (!element) return "flow";
    const style = getComputedStyle(element);
    if (style.display.includes("grid")) return "grid";
    if (style.display.includes("flex")) {
      return style.flexDirection.startsWith("column") ? "column" : "row";
    }
    return "flow";
  };

  // Logical longhands read as the physical ones a left-to-right, top-to-bottom page means.
  const PHYSICAL: Record<string, string> = {
    "padding-inline-start": "padding-left",
    "padding-inline-end": "padding-right",
    "padding-block-start": "padding-top",
    "padding-block-end": "padding-bottom",
    "margin-inline-start": "margin-left",
    "margin-inline-end": "margin-right",
    "margin-block-start": "margin-top",
    "margin-block-end": "margin-bottom",
    "inset-inline-start": "left",
    "inset-inline-end": "right",
    "inset-block-start": "top",
    "inset-block-end": "bottom",
    "inline-size": "width",
    "block-size": "height",
    "min-inline-size": "min-width",
    "min-block-size": "min-height",
    "max-inline-size": "max-width",
    "max-block-size": "max-height",
    "border-start-start-radius": "border-top-left-radius",
    "border-start-end-radius": "border-top-right-radius",
    "border-end-end-radius": "border-bottom-right-radius",
    "border-end-start-radius": "border-bottom-left-radius",
  };
  const SHORTHANDS: ReadonlyArray<readonly [string, ReadonlyArray<string>]> = [
    ["padding", ["padding-top", "padding-right", "padding-bottom", "padding-left"]],
    ["margin", ["margin-top", "margin-right", "margin-bottom", "margin-left"]],
    ["gap", ["row-gap", "column-gap"]],
    [
      "border-radius",
      [
        "border-top-left-radius",
        "border-top-right-radius",
        "border-bottom-right-radius",
        "border-bottom-left-radius",
      ],
    ],
    ["inset", ["top", "right", "bottom", "left"]],
    ["background", []],
  ];
  const takeDeclarations = (style: CSSStyleDeclaration, into: Record<string, string>) => {
    for (let i = 0; i < style.length; i += 1) {
      const name = style.item(i);
      const value = style.getPropertyValue(name).trim();
      // A longhand of a shorthand written with var() reads empty: the shorthand says it.
      if (value === "" || name.startsWith("--tw-")) continue;
      into[PHYSICAL[name] ?? name] = value;
    }
    // Shorthands with var() keep their words only on the shorthand, whose longhands the CSSOM
    // leaves empty. One set by a single variable sets every longhand to it, so it wins over an
    // earlier rule's longhands as the cascade does (`rounded-sm` over a button's reset).
    for (const [shorthand, longhands] of SHORTHANDS) {
      const value = style.getPropertyValue(shorthand).trim();
      if (!value.includes("var(")) continue;
      into[shorthand] = value;
      if (/^var\([^()]*(?:\([^()]*\)[^()]*)*\)$/u.test(value)) {
        for (const longhand of longhands) into[longhand] = value;
      }
    }
  };
  const collectRules = (rules: CSSRuleList, element: Element, into: Record<string, string>) => {
    for (const rule of Array.from(rules)) {
      if (rule instanceof CSSStyleRule) {
        let matches = false;
        try {
          matches = element.matches(rule.selectorText);
        } catch {
          matches = false;
        }
        if (matches) takeDeclarations(rule.style, into);
        if (rule.cssRules.length > 0) collectRules(rule.cssRules, element, into);
      } else if (rule instanceof CSSMediaRule) {
        if (window.matchMedia(rule.media.mediaText).matches)
          collectRules(rule.cssRules, element, into);
      } else if (rule instanceof CSSSupportsRule) {
        if (CSS.supports(rule.conditionText)) collectRules(rule.cssRules, element, into);
      } else if (rule instanceof CSSLayerBlockRule || rule instanceof CSSContainerRule) {
        collectRules(rule.cssRules, element, into);
      }
    }
  };
  const declaredOf = (element: Element): Record<string, string> => {
    const into: Record<string, string> = {};
    for (const sheet of Array.from(document.styleSheets)) {
      if (sheet.ownerNode === hitStyle) continue;
      try {
        collectRules(sheet.cssRules, element, into);
      } catch {
        // A stylesheet of another origin cannot be read; its values stay computed only.
      }
    }
    if (element instanceof HTMLElement || element instanceof SVGElement) {
      // A previewed value is not the file's: read the style as the file wrote it.
      const written = previewed.has(element)
        ? previewed.get(element)
        : element.getAttribute("style");
      if (written) {
        const probe = document.createElement("div");
        probe.setAttribute("style", written);
        takeDeclarations(probe.style, into);
      }
    }
    return into;
  };

  // A look is the page's own: words hidden under the canvas's editor are read as they show.
  const looks = (nodes: string[]) => {
    const typing = editing?.element;
    typing?.removeAttribute("data-mate-typing");
    try {
      return looksNow(nodes);
    } finally {
      typing?.setAttribute("data-mate-typing", "");
    }
  };
  const looksNow = (nodes: string[]) =>
    nodes.flatMap((node) => {
      const elements = elementsOf(node);
      const element = elements[0];
      const box = boxOf(elements);
      if (!element || !box) return [];
      const computed = getComputedStyle(element);
      const style: Record<string, string> = {};
      for (const property of lookProperties) style[property] = computed.getPropertyValue(property);
      const parentElement = element === document.body ? null : element.parentElement;
      const parentStyle = parentElement ? getComputedStyle(parentElement) : null;
      const parentBox = parentElement ? boxOf([parentElement]) : null;
      return [
        {
          node,
          box,
          parentLayout: layoutOf(parentElement),
          position: computed.position,
          style,
          declared: declaredOf(element),
          parent:
            parentElement && parentStyle && parentBox
              ? {
                  box: parentBox,
                  display: parentStyle.display,
                  flexDirection: parentStyle.flexDirection,
                  alignItems: parentStyle.alignItems,
                  position: parentStyle.position,
                }
              : null,
        },
      ];
    });

  // ── Wiring ─────────────────────────────────────────────────────────────────────────────────

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const data = event.data as { protocol?: unknown; message?: Record<string, unknown> } | null;
    if (!data || data.protocol !== protocol || !data.message) return;
    const message = data.message;
    switch (message.kind) {
      case "morph":
        if (asleep) waiting = { ...(message as unknown as MorphMessage), animate: false };
        else morph(message as unknown as MorphMessage);
        break;
      case "hit":
        post({ kind: "hit", id: message.id, chain: hit(message.x as number, message.y as number) });
        break;
      case "watch":
        watched = (message.nodes as string[]).slice(0, 400);
        lastBoxes = "";
        queueMeasure();
        break;
      case "styles":
        post({ kind: "styles", id: message.id, looks: looks(message.nodes as string[]) });
        break;
      case "preview":
        preview(message.nodes as string[], message.set as Record<string, string | null>);
        break;
      case "arrange":
        arrange(message.moves as Record<string, readonly [number, number]>);
        break;
      case "text-edit":
        editText(message.node as string | null, message.text as string | undefined);
        break;
      case "sleep":
        asleep = message.asleep === true;
        for (const animation of document.getAnimations()) {
          if (asleep) animation.pause();
          else animation.play();
        }
        if (!asleep && waiting) {
          const next = waiting;
          waiting = null;
          morph(next);
        }
        break;
    }
  });

  window.addEventListener(
    "error",
    (event) => {
      const target = event.target as Element | null;
      if (!target || target === (window as unknown)) return;
      const url =
        (target as HTMLImageElement).currentSrc ||
        target.getAttribute("src") ||
        target.getAttribute("href") ||
        "";
      if (url) post({ kind: "asset-error", url });
    },
    true,
  );

  markMissing();
  setTimeout(groundPage, 0);
  window.addEventListener("load", groundPage);
  const observer = new ResizeObserver(() => queueMeasure());
  observer.observe(document.documentElement);
  if (document.body) observer.observe(document.body);
  void document.fonts.ready.then(() => queueMeasure());
  window.addEventListener("load", () => queueMeasure());
  post({ kind: "ready" });
  queueMeasure();
}

/** The runtime as a page's script. */
export const FRAME_RUNTIME = `(${frameRuntime.toString()})(${JSON.stringify(FRAME_PROTOCOL)}, ${JSON.stringify(LOOK_PROPERTIES)});`;
