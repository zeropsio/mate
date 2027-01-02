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
import { deviceHeight } from "@t3tools/shared/design/format";
import { MOTION_KEY, type MotionControl } from "@t3tools/shared/design/motion";
import { choosesWhole } from "./fieldChoice";
import { heardWords } from "./heardWords";
import { newIn } from "./newIn";
import { walkQueue } from "./walkQueue";
import * as pictures from "./pictures";
import { FRAME_PROTOCOL } from "./protocol";

/** Computed properties the inspector and the canvas read, by what they say of an element. */
const LOOK_PROPERTIES = Object.values({
  layout: [
    "display",
    "position",
    "flex-direction",
    "flex-wrap",
    "justify-content",
    "align-items",
    "align-self",
    "justify-items",
    "gap",
    "row-gap",
    "column-gap",
    "grid-template-columns",
    "grid-template-rows",
    "flex-grow",
    "flex-shrink",
    "flex-basis",
    "overflow",
    "stroke",
    "stroke-width",
    "stroke-dasharray",
    "fill",
    "z-index",
    "visibility",
    "white-space",
  ],
  box: [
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
    "left",
    "top",
    "right",
    "bottom",
    "rotate",
    "aspect-ratio",
    "scale",
    "transform",
    "transform-origin",
    "object-fit",
  ],
  type: [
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
  ],
  paint: [
    "background-color",
    "background-image",
    "background-size",
    "background-position",
    "background-repeat",
    "background-blend-mode",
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
    "clip-path",
    "mask-image",
  ],
}).flat();

function frameRuntime(
  protocol: string,
  lookProperties: ReadonlyArray<string>,
  picturesFirst: typeof pictures.picturesFirst,
  classLook: typeof pictures.classLook,
  heardOver: typeof heardWords,
  deviceHeightOf: typeof deviceHeight,
  wholeChosen: typeof choosesWhole,
  drawnAnew: typeof newIn,
  queueWalks: typeof walkQueue,
  motionKey: string,
) {
  // The page's own timers and clock stand still while it is held (`pageMotion`, first in its
  // head); the runtime's never do: it answers the canvas while the page stands.
  const motion = (window as unknown as Record<symbol, MotionControl | undefined>)[
    Symbol.for(motionKey)
  ];
  const setTimeout = motion?.native.setTimeout ?? window.setTimeout.bind(window);
  const clearTimeout = motion?.native.clearTimeout ?? window.clearTimeout.bind(window);
  const requestAnimationFrame =
    motion?.native.requestAnimationFrame ?? window.requestAnimationFrame.bind(window);
  const cancelAnimationFrame =
    motion?.native.cancelAnimationFrame ?? window.cancelAnimationFrame.bind(window);
  const performance = {
    now: motion?.native.now ?? window.performance.now.bind(window.performance),
  };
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

  // A hit test answers as the page would: what the page lets presses through (a style's grain or
  // shade laid over everything, `pointer-events-none`) is passed through to what lies under it.
  // A component the design does not have draws as a named placeholder, so a typo is seen.
  const hitStyle = document.createElement("style");
  hitStyle.textContent =
    // A loose thing's page (`data-loose`) stands on no ground: the canvas shows through it.
    "html:not([data-loose]){background:Canvas}" +
    "[data-mate-missing]{display:flex!important;align-items:center;justify-content:center;min-width:120px;min-height:40px;padding:8px 12px;border:1px dashed #e5267a;border-radius:6px;background:rgb(229 38 122/0.06);color:#c21d66;font:500 12px/16px ui-sans-serif,system-ui,sans-serif}" +
    "[data-mate-missing]>*{display:none!important}" +
    "[data-mate-missing]::before{content:attr(data-mate-missing)}" +
    // While somebody draws, a component not drawn yet is a calm empty place in the page's own
    // tone, as tall as such a thing stands: no words, no alarm. Drawn, it takes its place.
    // Its colour is the page's ink, never the missing mark's; words written inside it stay unseen.
    "html[data-mate-drawing] [data-mate-missing]{display:block!important;min-width:0;min-height:120px;padding:0;border:0;border-radius:8px;color:inherit;font-size:0;-webkit-text-fill-color:transparent;background:color-mix(in srgb,currentColor 5%,transparent)}" +
    "html[data-mate-drawing] [data-mate-missing]::before{content:none}" +
    'html[data-mate-drawing] :is([data-mate-missing*="header" i],[data-mate-missing*="nav" i],[data-mate-missing*="bar" i]){min-height:64px}' +
    'html[data-mate-drawing] :is([data-mate-missing*="footer" i]){min-height:160px}' +
    'html[data-mate-drawing] :is([data-mate-missing*="card" i],[data-mate-missing*="tile" i]){min-height:280px}' +
    'html[data-mate-drawing] :is([data-mate-missing*="button" i],[data-mate-missing*="btn" i],[data-mate-missing*="badge" i],[data-mate-missing*="chip" i],[data-mate-missing*="tag" i]){display:inline-block!important;min-width:120px;min-height:40px;border-radius:999px}' +
    // While an agent is at work, a named block of a page with nothing in it yet (a frame's) has a
    // calm veil over it with its name, in the page's own ink, light or dark: over the block's own
    // look (its colour, its picture), never instead of it, out of its layout; never in the file,
    // nor in a picture or a copy of the page (`data-mate-frames` is the live page's alone); gone
    // the moment the block holds something. Every second block's veil is twice as strong, so a
    // frame reads as its bands far out too, where a line or a name is under a pixel.
    "html[data-mate-frames] :is(section,header,footer,main,article,aside,nav,form)[data-name]:empty{contain:layout}" +
    "html[data-mate-frames] :is(section,header,footer,main,article,aside,nav,form)[data-name]:empty::before{content:attr(data-name);position:absolute;inset:0;pointer-events:none;padding:24px 32px;font:500 24px/32px ui-sans-serif,system-ui,sans-serif;color:color-mix(in srgb,currentColor 40%,transparent);background:color-mix(in srgb,currentColor 5%,transparent);box-shadow:inset 0 0 0 1px color-mix(in srgb,currentColor 8%,transparent);border-radius:inherit}" +
    "html[data-mate-frames] :is(section,header,footer,main,article,aside,nav,form)[data-name]:empty:nth-child(even)::before{background:color-mix(in srgb,currentColor 10%,transparent)}" +
    "[data-mate-editing]{outline:none!important;cursor:text}" +
    // What she chose in a text open for writing, while the keys are beside it (`markChosen`).
    "::highlight(mate-chosen){background-color:Highlight;color:HighlightText}" +
    // The browser breaks long words of what is written in (`overflow-wrap: break-word` for every
    // contenteditable): words typed stand as they will stand after, by the page's own rule.
    ":where([data-mate-editing],[data-mate-editing] *){overflow-wrap:inherit}" +
    // A page loaded before its fonts are in shows its ground only, never its words in another face.
    "html[data-mate-fonts-wait] body *{visibility:hidden!important}" +
    // The page shows whole, never scrolled: no scrollbar takes its width where the system draws
    // one, so a frame a screen tall (one taking pictures) lays words out as one as tall as the page.
    ":root{scrollbar-width:none!important}" +
    // A component's empty places, shown as spots while one is dragged or its instance selected.
    // Tailwind's base hides `[hidden]` with a layered `!important` no rule here outranks: a shown
    // spot loses its `hidden` instead (`showPlaces`).
    "[data-mate-place-shown]{display:inline-block;min-width:32px;min-height:24px;outline:1px dashed #0077cc;outline-offset:-1px;border-radius:4px;background:rgb(0 119 204/0.06);vertical-align:middle}";
  document.head.append(hitStyle);

  /** Held: it stands still until the canvas lets it move (`sleep`), once it has run in. */
  let asleep = false;
  /** The canvas's word: the page moves (`sleep` false); until it says, it stands once run in. */
  let mayMove = false;
  /** How many of the page's own timers had run as it was let go (`MotionControl.ran`). */
  let ranAtWake = motion?.ran() ?? 0;
  /** What it held as it was held, played again as it is let go. */
  const stood = new Set<Animation>();
  const stoodVideos = new Set<HTMLVideoElement>();
  /**
   * Everything that moves for good stands where it is: an endless animation, a playing video. One
   * that ends (an easing, a fade in) ends by itself: what stands is its settled look.
   */
  const standStill = () => {
    for (const animation of document.getAnimations()) {
      if (animation.playState !== "running") continue;
      if (animation.effect?.getComputedTiming().endTime !== Infinity) continue;
      animation.pause();
      stood.add(animation);
    }
    for (const video of document.querySelectorAll("video")) {
      if (video.paused || video.ended) continue;
      video.pause();
      stoodVideos.add(video);
    }
  };
  // Held, an animation the page's styles start (its sheet built late, an element come in) stands
  // as it starts.
  document.addEventListener(
    "animationstart",
    () => {
      if (asleep) standStill();
    },
    true,
  );
  const moveOn = () => {
    for (const animation of stood) animation.play();
    stood.clear();
    for (const video of stoodVideos) void video.play().catch(() => undefined);
    stoodVideos.clear();
  };
  /**
   * A page runs in before it stands: from its load it runs free (what a timer or a frame lets in
   * comes in), and after a change while held what the change starts runs (`MotionControl.admit`),
   * until nothing of its own ran and no animation that ends was under way for `SETTLE_MS`, at most
   * `RUN_IN_MS` after it began; a slider never settles and stands where it is then. A picture is
   * taken once it has (`drawStill`).
   */
  const RUN_IN_MS = 2000;
  const SETTLE_MS = 300;
  const RUN_IN_LOOK_MS = 50;
  let runIn: {
    end: number;
    quiet: number;
    ran: number;
    readonly change: boolean;
    readonly done: () => void;
  } | null = null;
  let runInDone: Promise<void> = Promise.resolve();
  const easingUnderWay = () =>
    document.getAnimations().some((animation) => {
      if (animation.playState !== "running") return false;
      return animation.effect?.getComputedTiming().endTime !== Infinity;
    });
  const runInFor = (change: boolean) => {
    const now = performance.now();
    if (runIn) {
      runIn.end = now + RUN_IN_MS;
      runIn.quiet = now;
      return;
    }
    let done = () => {};
    runInDone = new Promise<void>((resolve) => (done = resolve));
    runIn = { end: now + RUN_IN_MS, quiet: now, ran: motion?.ran() ?? 0, change, done };
    if (change) motion?.admit();
    setTimeout(lookRunIn, RUN_IN_LOOK_MS);
  };
  const endRunIn = () => {
    const ended = runIn;
    if (!ended) return;
    runIn = null;
    if (ended.change) motion?.close();
    // Run in from its load, it stands now, unless the canvas lets it move.
    if (!ended.change && !mayMove) {
      asleep = true;
      motion?.hold();
    }
    if (asleep) standStill();
    void tellMoves();
    ended.done();
  };
  const lookRunIn = () => {
    if (!runIn) return;
    const now = performance.now();
    const ran = motion?.ran() ?? 0;
    if (ran !== runIn.ran || easingUnderWay()) {
      runIn.ran = ran;
      runIn.quiet = now;
    }
    if (now - runIn.quiet >= SETTLE_MS || now >= runIn.end) endRunIn();
    else setTimeout(lookRunIn, RUN_IN_LOOK_MS);
  };
  // A canvas's page (`pageMotion` before its scripts) runs in from its load.
  if (motion) runInFor(false);
  /** The version of the screen's text this page now is (0: the page it loaded). */
  let version = 0;
  let watched: string[] = [];
  let lastBoxes = "";
  let lastHeight = -1;
  let followUntil = 0;
  let boxesQueued = false;
  const previewed = new Map<Element, string | null>();
  /**
   * The element written in, in place: its own words in its own look, the caret the browser's.
   * `version`: the page it began on, whose names its inline elements keep while it is written in.
   */
  let editing: {
    element: HTMLElement;
    version: number;
    twins: HTMLElement[];
    /** Words of a drawing written in by the field laid over them (`fieldOverWords`). */
    drawn: SVGTextElement | null;
  } | null = null;
  /** The last page drawn, to draw the element written in anew from once it is left. */
  let lastMorph: MorphMessage | null = null;

  interface MorphMessage {
    kind: "morph";
    imports: string;
    styles: string;
    bodyAttributes: Record<string, string>;
    body: string;
    viewport?: string;
    html: Record<string, string>;
    animate: boolean;
    marked?: boolean;
    /** Whose change it is, said back with its walk. */
    hand?: string;
    version: number;
    editing?: string | null;
    landing?: true;
  }
  /**
   * A page a drag was let go into is drawn and not yet said: the watch the canvas sends right after
   * every page measures it and says so (`landed`) before the frame paints it: what the canvas draws
   * around it on its boxes comes along.
   */
  let landing = false;

  /**
   * What a morph took away while it holds the element written in (somebody deleted the line or
   * its box): it stands where it stood, out of every later morph, until the writing is left, so
   * the person types on with the caret where it was.
   */
  const orphans = new Set<Node>();
  /** While a page is morphed: the element written in, as it names it (`MorphMessage.editing`). */
  let fieldAs: string | null | undefined;
  /**
   * While a page is morphed: the design id of the element written in, where both it and the page
   * coming in carry ids. It goes on as the element of that id alone, never as one that reads like
   * it or stands at its place (two new texts side by side read alike until typed in).
   */
  let fieldById: string | null = null;
  let fieldSelector = ":not(*)";
  // An element inside an instance is named by both: the instance, and its node in the component.
  const selectorOf = (node: string) => {
    const [instance, inner] = node.split("/");
    return inner === undefined
      ? `[data-node="${CSS.escape(node)}"]`
      : `[data-node="${CSS.escape(instance!)}"][data-part-node="${CSS.escape(inner)}"]`;
  };
  // What stands only for the field written in (`orphans`) is named as an older page named it:
  // no element of the page now.
  const elementsOf = (node: string, named?: ReadonlyMap<string, ReadonlyArray<Element>>) => {
    const found = named
      ? [...(named.get(node) ?? [])]
      : Array.from(document.querySelectorAll(selectorOf(node)));
    return orphans.size === 0
      ? found
      : found.filter((element) => ![...orphans].some((orphan) => orphan.contains(element)));
  };
  /**
   * Every element by each name `selectorOf` finds it by, in one walk of the page, in its order: a
   * question naming many elements (each child of a box a drop is judged in) finds each at once,
   * never by a search of the whole page per element.
   */
  const elementsByName = (): ReadonlyMap<string, ReadonlyArray<Element>> => {
    const named = new Map<string, Element[]>();
    const add = (name: string, element: Element) => {
      const known = named.get(name);
      if (known) known.push(element);
      else named.set(name, [element]);
    };
    for (const element of Array.from(document.querySelectorAll("[data-node]"))) {
      const node = element.getAttribute("data-node")!;
      add(node, element);
      const inner = element.getAttribute("data-part-node");
      if (inner !== null) add(`${node}/${inner}`, element);
    }
    return named;
  };
  // Every element a component draws answers for its use: the use stands where the outermost
  // stand, never where something inside reaches out (a joined shape's unseen parts, 1.23).
  const outerElementsOf = (node: string, named?: ReadonlyMap<string, ReadonlyArray<Element>>) => {
    const selector = selectorOf(node);
    return elementsOf(node, named).filter((element) => !element.parentElement?.closest(selector));
  };

  // A picture cropped in place is scaled round a point and clipped back to its own box: it is
  // seen in that box, so it is measured as laid out, never at its scaled extent.
  const seenRect = (element: Element) => {
    const rect = element.getBoundingClientRect();
    const style = getComputedStyle(element);
    const scale = Number.parseFloat(style.scale);
    if (!(scale > 0) || scale === 1 || !style.clipPath.startsWith("inset(")) return rect;
    const [x = 0, y = 0] = style.transformOrigin.split(" ").map(Number.parseFloat);
    const left = rect.left - x * (1 - scale);
    const top = rect.top - y * (1 - scale);
    return {
      left,
      top,
      right: left + rect.width / scale,
      bottom: top + rect.height / scale,
      width: rect.width / scale,
      height: rect.height / scale,
    };
  };

  const boxOf = (elements: Element[]) => {
    let left = Infinity;
    let top = Infinity;
    let right = -Infinity;
    let bottom = -Infinity;
    for (const element of elements) {
      const rect = seenRect(element);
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

  // An element turned in the page's plane by its own `rotate`: the turn in degrees and its own
  // border box, which turns round its middle.
  const turnedOf = (element: Element) => {
    const style = getComputedStyle(element);
    const turn = /^(?:z\s+|0\s+0\s+1\s+)?(-?[\d.]+)(deg|rad|turn|grad)$/u.exec(style.rotate.trim());
    if (!turn) return null;
    const amount = Number(turn[1]);
    const angle =
      turn[2] === "rad"
        ? (amount * 180) / Math.PI
        : turn[2] === "turn"
          ? amount * 360
          : turn[2] === "grad"
            ? amount * 0.9
            : amount;
    if (!Number.isFinite(angle) || Math.abs(angle % 360) < 0.01) return null;
    const html = element instanceof HTMLElement;
    const width = html ? element.offsetWidth : Number.parseFloat(style.width);
    const height = html ? element.offsetHeight : Number.parseFloat(style.height);
    if (!Number.isFinite(width) || !Number.isFinite(height)) return null;
    return { angle, width, height };
  };

  // ── The device's height ────────────────────────────────────────────────────────────────────
  // A page is laid out as on its device: what it sizes by the viewport's height (`100vh`,
  // `min-h-screen`, `h-screen`, a root's `h-full`) takes the device's height, or the one the page
  // names, never the height of the box it stands in on the canvas. Else a page at least a screen
  // tall fills whatever box it stands in and says that box is what it holds: it could never
  // stand shorter, and a section a screen tall would grow with its box. Each such rule, and each
  // element's own style, is said again in a style of the runtime's own, the viewport's height
  // read as the device's. A media query on the viewport's height still reads the box's.
  const VIEWPORT_HEIGHT = /(-?(?:\d+\.?\d*|\.\d+))(?:d|s|l)?vh\b/giu;
  /** The root's percentages of height are of the viewport's. */
  const ROOT_PERCENT = /(-?(?:\d+\.?\d*|\.\d+))%/gu;
  const ROOT_SIZES = new Set(["height", "min-height", "max-height"]);
  const ofDevice = (_: string, amount: string) => `calc(${amount} * var(--mate-device-vh))`;
  /** Read first, whole: a sheet's rules are thousands, and few size by the viewport. */
  const SIZED_BY_VIEWPORT = /\d(?:d|s|l)?vh\b/iu;
  const SIZED_BY_PERCENT = /(?:^|[\s;])(?:min-|max-)?height:[^;]*%/u;
  /** A rule's declarations said at the device's height; `selector`, a top rule's, may be the root's. */
  const deviceDeclarations = (style: CSSStyleDeclaration, selector?: string) => {
    const all = style.cssText;
    let root = false;
    if (selector !== undefined && SIZED_BY_PERCENT.test(all))
      try {
        root = document.documentElement.matches(selector);
      } catch {
        // A selector only its nesting reads.
      }
    if (!root && !SIZED_BY_VIEWPORT.test(all)) return "";
    let text = "";
    for (let at = 0; at < style.length; at += 1) {
      const name = style.item(at);
      const value = style.getPropertyValue(name);
      let sized = value.replace(VIEWPORT_HEIGHT, ofDevice);
      if (root && ROOT_SIZES.has(name)) sized = sized.replace(ROOT_PERCENT, ofDevice);
      if (sized !== value) text += `${name}:${sized} !important;`;
    }
    return text;
  };
  const deviceRuleOf = (rule: CSSRule, top: boolean): string => {
    if (rule instanceof CSSStyleRule) {
      const own = deviceDeclarations(rule.style, top ? rule.selectorText : undefined);
      const inner =
        rule.cssRules.length === 0
          ? ""
          : Array.from(rule.cssRules, (child) => deviceRuleOf(child, false)).join("");
      return own === "" && inner === "" ? "" : `${rule.selectorText}{${own}${inner}}`;
    }
    // Declarations nested in a rule's condition (`md:min-h-screen`).
    if (rule.constructor.name === "CSSNestedDeclarations")
      return deviceDeclarations((rule as CSSRule & { style: CSSStyleDeclaration }).style);
    if (
      !(rule instanceof CSSMediaRule) &&
      !(rule instanceof CSSSupportsRule) &&
      !(rule instanceof CSSLayerBlockRule)
    )
      return "";
    const inner = Array.from(rule.cssRules, (child) => deviceRuleOf(child, top)).join("");
    if (inner === "") return "";
    // Said outside its layer: the page's last word either way.
    if (rule instanceof CSSLayerBlockRule) return inner;
    return rule instanceof CSSMediaRule
      ? `@media ${rule.media.mediaText}{${inner}}`
      : `@supports ${rule.conditionText}{${inner}}`;
  };
  /** Each sheet's rules said at the device's height, by the count of rules they were read at. */
  const deviceRules = new WeakMap<
    CSSStyleSheet,
    { readonly count: number; readonly text: string }
  >();
  const deviceStyle = document.createElement("style");
  deviceStyle.setAttribute("data-mate-device", "");
  let deviceText = "";
  /** Lays the page out at its device's height, as its rules stand now. */
  const deviceSized = () => {
    if (innerWidth < 1) return;
    const named = /\bheight\s*=\s*(\d+)/u.exec(
      document.querySelector('meta[name="viewport"]')?.getAttribute("content") ?? "",
    );
    let rules = "";
    for (const sheet of Array.from(document.styleSheets)) {
      if (sheet.ownerNode === deviceStyle) continue;
      let list: CSSRuleList;
      try {
        list = sheet.cssRules;
      } catch {
        // Another site's sheet: its faces, never its sizes.
        continue;
      }
      let said = deviceRules.get(sheet);
      if (said?.count !== list.length) {
        // A sheet whose text sizes nothing by the viewport's height is not walked at all.
        const source =
          sheet.ownerNode instanceof HTMLStyleElement ? sheet.ownerNode.textContent : null;
        const sizes =
          source === null || SIZED_BY_VIEWPORT.test(source) || /height\s*:[^;}]*%/u.test(source);
        said = {
          count: list.length,
          text: sizes ? Array.from(list, (rule) => deviceRuleOf(rule, true)).join("") : "",
        };
        deviceRules.set(sheet, said);
      }
      rules += said.text;
    }
    // An element's own style, by its whole text: the page's elements are left as they are.
    for (const element of Array.from(document.body?.querySelectorAll('[style*="vh" i]') ?? [])) {
      if (!(element instanceof HTMLElement)) continue;
      const own = deviceDeclarations(element.style);
      if (own !== "")
        rules += `[style="${CSS.escape(element.getAttribute("style") ?? "")}"]{${own}}`;
    }
    const height = named ? Number(named[1]) : deviceHeightOf(innerWidth);
    const text = rules === "" ? "" : `:root{--mate-device-vh:${height / 100}px}${rules}`;
    if (text !== deviceText) {
      deviceText = text;
      deviceStyle.textContent = text;
    }
    if (text !== "" && !deviceStyle.isConnected) document.head.append(deviceStyle);
  };

  /**
   * How tall the page is as laid out now, at its device's height: the root's own box holds the
   * margins its last child lets through the body; the body's scroll height what overflows it.
   */
  const laidHeight = () => {
    deviceSized();
    return Math.ceil(
      Math.max(
        document.body?.scrollHeight ?? 0,
        document.documentElement.getBoundingClientRect().height,
      ),
    );
  };

  const measure = () => {
    boxesQueued = false;
    const body = document.body;
    if (!body) return;
    const height = laidHeight();
    if (height !== lastHeight) {
      lastHeight = height;
      post({ kind: "height", height });
    }
    if (watched.length > 0 || lastBoxes !== "") {
      const boxes: Record<string, object> = {};
      for (const node of watched) {
        // A copy on its way is where its outline goes.
        const elements = outerElementsOf(node).map((element) => standIns.get(element) ?? element);
        const box = boxOf(elements);
        if (!box) continue;
        const turned = elements.length === 1 ? turnedOf(elements[0]!) : null;
        boxes[node] = turned ? { ...box, turned } : box;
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
    /** Words changed in place: typed in at the walk's pointer. */
    typed: Array<{ text: Text; before: string }>;
    /** Elements taken away, for where they stood. */
    gone: Element[];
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
        !(
          editing?.element === from &&
          (attribute.name === "contenteditable" ||
            attribute.name === "spellcheck" ||
            attribute.name === "data-mate-editing")
        )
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
      if (from.nodeValue !== to.nodeValue) {
        if (
          log &&
          from.nodeType === Node.TEXT_NODE &&
          log.typed.length < 40 &&
          (to.nodeValue ?? "").trim() !== "" &&
          !insideHeard(from)
        ) {
          log.typed.push({ text: from as Text, before: from.nodeValue ?? "" });
        }
        from.nodeValue = to.nodeValue;
      }
      return;
    }
    morphAttributes(from as Element, to as Element, log);
    // What is being written in keeps its words and its caret whoever writes the page meanwhile:
    // it is drawn anew from the page once it is left. The look of what stands among its words (a
    // bold, a link) follows the page as it comes, by design id; their names and words stay the field's.
    if (editing?.element === from || editing?.drawn === from) {
      if (editing.element !== from || !(from instanceof Element) || !(to instanceof Element))
        return;
      const there = new Map(
        Array.from(to.querySelectorAll("[data-node-id]")).map((one) => [idOf(one), one] as const),
      );
      for (const inner of Array.from(from.querySelectorAll("[data-node-id]"))) {
        const now = there.get(idOf(inner));
        if (now === undefined || inner.hasAttribute("data-mate-kept")) continue;
        for (const name of ["class", "style"]) {
          const value = now.getAttribute(name);
          if (value === null) inner.removeAttribute(name);
          else if (inner.getAttribute(name) !== value) inner.setAttribute(name, value);
        }
      }
      return;
    }
    morphChildren(from, to, log);
  };

  /**
   * The page's elements by their design id as the page stood before this change (`data-node-id`): the
   * morph pairs by them, so a thing that went elsewhere is the same node moved there, and only an
   * id not there before enters, only one gone leaves. Pairing by look is for elements without ids.
   */
  let byId = new Map<string, Element>();
  /** The ids the page holds after this change: one of them left over somewhere is moved later. */
  let idsWanted = new Set<string>();
  const idOf = (node: Node) => (node instanceof Element ? node.getAttribute("data-node-id") : null);
  /** Dropped where it stands, unless it is wanted elsewhere in the page: then it is moved there. */
  const letGo = (parent: Node, gone: Node, log: MorphLog | null) => {
    const id = idOf(gone);
    if (id !== null && idsWanted.has(id) && byId.get(id) === gone) return;
    drop(parent, gone, log);
  };
  const drop = (parent: Node, gone: Node, log: MorphLog | null) => {
    if (editing && (gone === editing.element || gone.contains(editing.element))) {
      orphans.add(gone);
      return;
    }
    if (log && gone instanceof Element && gone.hasAttribute("data-node") && log.gone.length < 40) {
      log.gone.push(gone);
    }
    parent.removeChild(gone);
  };

  const morphChildren = (fromParent: Node, toParent: Node, log: MorphLog | null) => {
    const skip = (node: Node | null): Node | null => {
      let current = node;
      while (current && (current === own || current === hitStyle || orphans.has(current)))
        current = current.nextSibling;
      return current;
    };
    const wanted = Array.from(toParent.childNodes);
    const signatures = wanted.map(signature);
    // The element written in is drawn on by the one element the page names it as, never by
    // another that reads like it; named as none, it is gone (an orphan, where it stood).
    const field = fieldAs === undefined ? null : (editing?.element ?? null);
    const named = (next: Node) =>
      next instanceof Element &&
      (fieldById !== null
        ? next.getAttribute("data-node-id") === fieldById
        : next.getAttribute("data-node") === fieldAs);
    const ownField = (node: Node, next: Node) => {
      if (field === null || (node !== field && !node.contains(field))) return true;
      if (node === field) return fieldAs !== null && named(next);
      // What holds it goes on as what holds it now; it gone, what held it goes on as before.
      return (
        fieldAs === null || (next instanceof Element && next.querySelector(fieldSelector) !== null)
      );
    };
    let cursor = skip(fromParent.firstChild);
    // What stood next may have moved into what was just put here (a table wrapped in a new box):
    // the page goes on with what follows that.
    const goOnAfter = (put: Node) => {
      if (cursor !== null && cursor.parentNode !== fromParent) cursor = skip(put.nextSibling);
    };
    // One not there before enters, and what it holds is paired in turn: a thing put into it is
    // moved in, never copied, whether it has an id itself or not (words put into a component).
    const enter = (next: Node) => {
      const added = document.importNode(next, false);
      fromParent.insertBefore(added, cursor ?? (fromParent === document.body ? own : null));
      if (log && added.nodeType === Node.ELEMENT_NODE) log.added.push(added as Element);
      morphChildren(added, next, null);
      goOnAfter(added);
    };
    for (let index = 0; index < wanted.length; index += 1) {
      const next = wanted[index]!;
      const key = signatures[index]!;
      if (cursor !== null && cursor === field && fieldAs === null) {
        orphans.add(cursor);
        cursor = skip(cursor.nextSibling);
      }
      const id = idOf(next);
      if (id !== null) {
        const same = byId.get(id);
        byId.delete(id);
        // An element of another kind is made anew (a box that became a link): what it holds moves in.
        if (
          same !== undefined &&
          sameKind(same, next) &&
          ownField(same, next) &&
          !same.contains(fromParent)
        ) {
          if (same === cursor) cursor = skip(cursor.nextSibling);
          else if (
            field !== null &&
            cursor !== null &&
            (same === field || same.contains(field)) &&
            same.parentNode === fromParent &&
            (cursor.compareDocumentPosition(same) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0
          ) {
            // The element written in never leaves the page, which would take the keys from it
            // (a text she just made, put elsewhere in the page by her Mate's answer): what stands
            // before it goes after it, in its order.
            const after = same.nextSibling;
            for (let node: Node | null = cursor; node !== null && node !== same;) {
              const moving: Node = node;
              node = node.nextSibling;
              fromParent.insertBefore(moving, after);
            }
          } else
            fromParent.insertBefore(same, cursor ?? (fromParent === document.body ? own : null));
          morphNode(same, next, log);
          goOnAfter(same);
          continue;
        }
        enter(next);
        // The element of another kind it was before, passed by already as one to be moved (a blank
        // came before what takes its place): it goes now, what it holds has moved in.
        if (
          same !== undefined &&
          same !== cursor &&
          same.parentNode !== null &&
          !sameKind(same, next) &&
          !same.contains(fromParent)
        )
          drop(same.parentNode, same, log);
        continue;
      }
      // The same element further on: what stands before it went away.
      let exact: Node | null = null;
      let probe = cursor;
      for (let look = 0; probe && look < 24; look += 1) {
        if (
          idOf(probe) === null &&
          ownField(probe, next) &&
          sameKind(probe, next) &&
          (signature(probe) === key || (probe === field && named(next)))
        ) {
          exact = probe;
          break;
        }
        probe = skip(probe.nextSibling);
      }
      if (exact && exact !== cursor) {
        // Only drop what stands between when the element under the cursor is wanted nowhere later.
        const cursorKey = cursor ? signature(cursor) : "";
        if (signatures.indexOf(cursorKey, index + 1) !== -1) exact = null;
        // The element written in (or what holds it) goes on as an element the page names later.
        else if (
          cursor !== null &&
          field !== null &&
          fieldAs !== null &&
          (cursor === field || cursor.contains(field)) &&
          wanted
            .slice(index + 1)
            .some(
              (later) =>
                named(later) ||
                (later instanceof Element && later.querySelector(fieldSelector) !== null),
            )
        )
          exact = null;
      }
      if (exact) {
        while (cursor && cursor !== exact) {
          const gone = cursor;
          cursor = skip(cursor.nextSibling);
          if (gone !== own && gone !== hitStyle) letGo(fromParent, gone, log);
        }
        morphNode(exact, next, log);
        cursor = skip(exact.nextSibling);
        continue;
      }
      if (
        cursor &&
        idOf(cursor) === null &&
        ownField(cursor, next) &&
        sameKind(cursor, next) &&
        signatures.indexOf(signature(cursor), index + 1) === -1
      ) {
        morphNode(cursor, next, log);
        cursor = skip(cursor.nextSibling);
        continue;
      }
      enter(next);
    }
    while (cursor) {
      const gone = cursor;
      cursor = skip(cursor.nextSibling);
      if (gone !== own && gone !== hitStyle) letGo(fromParent, gone, log);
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

  /** Tailwind's browser build writes its rules into a style of its own, a moment after the page loads. */
  const built = () =>
    Array.from(document.querySelectorAll("style")).some(
      (style) => style.type !== "text/tailwindcss" && /tailwindcss/u.test(style.textContent ?? ""),
    );

  /** A still page shows a shader's drawing as a picture this wide at most: it is shown small. */
  const STILL_PAINT_WIDTH = 320;

  /**
   * The page as it stands, still: its elements and its built rules, without its scripts and the
   * source the rules were built from. A shader's drawing rides as a small picture, since a copy of
   * the markup carries no shadow root.
   */
  const still = () => {
    const copy = document.documentElement.cloneNode(true) as HTMLElement;
    copy.removeAttribute("data-mate-fonts-wait");
    copy.removeAttribute("data-mate-frames");
    const originals = document.documentElement.querySelectorAll("*");
    const copies = copy.querySelectorAll("*");
    originals.forEach((element, index) => {
      const paint = element.shadowRoot?.querySelector("canvas.paint") as HTMLCanvasElement | null;
      const into = copies[index];
      if (!paint || !into || paint.style.display === "none" || paint.width === 0) return;
      const small = document.createElement("canvas");
      small.width = Math.min(paint.width, STILL_PAINT_WIDTH);
      small.height = Math.max(1, Math.round((paint.height * small.width) / paint.width));
      small.getContext("2d")?.drawImage(paint, 0, 0, small.width, small.height);
      const picture = document.createElement("img");
      picture.alt = "";
      picture.src = small.toDataURL();
      picture.style.cssText =
        "position:absolute;inset:0;width:100%;height:100%;object-fit:fill;border-radius:inherit;z-index:-1;pointer-events:none";
      into.prepend(picture);
    });
    for (const gone of Array.from(
      copy.querySelectorAll('script, style[type="text/tailwindcss"], [data-mate-still]'),
    ))
      gone.remove();
    return `<!doctype html>${copy.outerHTML}`;
  };

  /** How long a page that never builds its rules is waited for before it is said as it stands. */
  const BUILD_WAIT_MS = 4000;

  /** Says the still page once its rules are built: asked for while it loads, it answers then. */
  const sayPage = (id: unknown) => {
    const say = () => post({ kind: "page", id, page: still() });
    if (built()) {
      say();
      return;
    }
    const done = () => {
      observer.disconnect();
      clearTimeout(limit);
      say();
    };
    const observer = new MutationObserver(() => {
      if (built()) done();
    });
    const limit = setTimeout(done, BUILD_WAIT_MS);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
  };

  // ── Fonts ──────────────────────────────────────────────────────────────────────────────────
  // A page never shows its words in a fallback face for a moment. A style's faces are made anew
  // each time its text is set, and a face made anew draws in the fallback until its file comes
  // again (a file not kept by the browser comes from the network). So each font import is a style
  // of its own, kept while the page keeps the import; and the faces the theme declares itself go
  // through Tailwind's style, which it writes whole on every new class, so each is also held in
  // the font set, where it stays loaded and the browser takes it before the style's (a face added
  // later wins). A change that brings faces is drawn once those its words use are in: meanwhile
  // the page stands as it was.

  /** The longest a change waits for its fonts: a file that never comes shows it as it stands. */
  const FONTS_WAIT_MS = 3000;
  /** An `@import` statement, quoted or `url(…)`, with its media and layers (as compose has it). */
  const IMPORT = /@import\s+(?:url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)|"[^"]*"|'[^']*')[^;]*;/gu;
  /**
   * A page's imports as the styles they stand in: each `@import` its own, and the sheets the app
   * read and wrote in their place (`pageBytes`), their faces among them, together in one.
   */
  const importsOf = (imports: string) => {
    const statements = imports.match(IMPORT) ?? [];
    const written = imports.replace(IMPORT, "").trim();
    return written === "" ? statements : [...statements, written];
  };
  /** Each import statement the page stands on, and the style it stands in. */
  const importStyles = new Map<string, HTMLStyleElement>();
  /** Each face the theme declares itself, by its descriptors, as held in the font set. */
  const heldFaces = new Map<string, FontFace>();
  /** The imports and the theme's faces the page stands on, and the texts they were read from. */
  let fontsKey: string | null = null;
  let fontsStyles: string | null = null;
  let fontsImports: string | null = null;

  const facesIn = (css: string) => {
    const faces = new Map<
      string,
      { family: string; src: string; descriptors: FontFaceDescriptors }
    >();
    const sheet = new CSSStyleSheet();
    try {
      sheet.replaceSync(css.replace(IMPORT, ""));
    } catch {
      return faces;
    }
    const walk = (rules: CSSRuleList) => {
      for (const rule of Array.from(rules)) {
        if (rule instanceof CSSFontFaceRule) {
          const read = (name: string) => rule.style.getPropertyValue(name).trim();
          const family = read("font-family").replace(/^(["'])(.*)\1$/u, "$2");
          const src = read("src");
          if (!family || !src) continue;
          const descriptors: FontFaceDescriptors = {};
          if (read("font-weight")) descriptors.weight = read("font-weight");
          if (read("font-style")) descriptors.style = read("font-style");
          if (read("font-stretch")) descriptors.stretch = read("font-stretch");
          if (read("unicode-range")) descriptors.unicodeRange = read("unicode-range");
          if (read("font-display")) descriptors.display = read("font-display") as FontDisplay;
          if (read("font-feature-settings"))
            descriptors.featureSettings = read("font-feature-settings");
          faces.set(JSON.stringify([family, src, descriptors]), { family, src, descriptors });
        } else if ("cssRules" in rule) {
          walk((rule as CSSGroupingRule).cssRules);
        }
      }
    };
    walk(sheet.cssRules);
    return faces;
  };

  /** The letters a page's words are drawn with, as code points: the faces that cover them load. */
  const lettersOf = (root: Node) => {
    const letters = new Set<number>();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode(); node && letters.size < 400; node = walker.nextNode()) {
      const parent = node.parentElement?.tagName;
      if (parent === "SCRIPT" || parent === "STYLE") continue;
      for (const letter of node.nodeValue ?? "") {
        const code = letter.codePointAt(0)!;
        if (code > 32) letters.add(code);
      }
    }
    return letters;
  };

  const covers = (range: string, letters: Set<number>) =>
    range.split(",").some((part) => {
      const [from, to] = part.trim().replace(/^u\+/iu, "").split("-");
      if (!from) return false;
      const low = parseInt(from.replaceAll("?", "0"), 16);
      const high = parseInt((to ?? from).replaceAll("?", "F"), 16);
      for (const letter of letters) if (letter >= low && letter <= high) return true;
      return false;
    });

  /** The faces of the page that draw some of its letters and are not in yet. */
  const facesToCome = (letters: Set<number>) =>
    Array.from(document.fonts).filter(
      (face) =>
        face.status !== "loaded" && face.status !== "error" && covers(face.unicodeRange, letters),
    );

  /**
   * Whether every face the page's words are set in is in. A face not yet asked for is not in
   * (the font set says it has nothing loading then), nor one asked for and on its way.
   */
  const wordsFacesIn = () => {
    const body = document.body;
    if (!body) return true;
    const fonts = new Map<string, Set<string>>();
    const seen = new Map<Element, string>();
    const words = document.createTreeWalker(body, NodeFilter.SHOW_TEXT);
    for (let node = words.nextNode(); node; node = words.nextNode()) {
      const parent = node.parentElement;
      const text = node.nodeValue?.trim();
      if (!parent || !text || /^(SCRIPT|STYLE|NOSCRIPT)$/u.test(parent.tagName)) continue;
      let font = seen.get(parent);
      if (font === undefined) {
        const style = getComputedStyle(parent);
        font = `${style.fontStyle} ${style.fontWeight} 16px ${style.fontFamily}`;
        seen.set(parent, font);
      }
      let letters = fonts.get(font);
      if (!letters) fonts.set(font, (letters = new Set()));
      for (const letter of text) letters.add(letter);
    }
    for (const [font, letters] of fonts) {
      try {
        if (!document.fonts.check(font, [...letters].join(""))) return false;
      } catch {
        // A font the set cannot read is no face of the page's.
      }
    }
    return true;
  };

  const within = (work: Promise<unknown>) =>
    Promise.race([work, new Promise((done) => setTimeout(done, FONTS_WAIT_MS))]);

  /**
   * Styles whose imports are asked for and not come yet: a page drawn while one of them stands
   * stands on faces still to come. One taken away before they came (the page moved on) never
   * says so, and holds nothing up.
   */
  const importsComing = new Set<HTMLStyleElement>();
  /** When a style's imports have come (or failed). */
  const importsIn = (style: HTMLStyleElement) => {
    importsComing.add(style);
    const come = importsCome(style);
    void come.then(() => importsComing.delete(style));
    return come;
  };
  const importsCome = (style: HTMLStyleElement) =>
    new Promise((done) => {
      let rules: CSSRule[] = [];
      try {
        rules = Array.from(style.sheet?.cssRules ?? []);
      } catch {
        // Unreadable: waited for as not come.
      }
      if (rules.length > 0 && rules.every((rule) => (rule as CSSImportRule).styleSheet !== null))
        return done(undefined);
      style.addEventListener("load", done, { once: true });
      style.addEventListener("error", done, { once: true });
    });

  /** What the page drawn next no longer stands on, taken away once it is drawn. */
  let fontsLeaving: { statements: Set<string>; faces: Set<string> } | null = null;

  /**
   * Puts in the fonts a page to come stands on, beside those standing: null when it brings none,
   * else when those its letters use are in.
   */
  const bringFonts = (
    imports: string,
    styles: string,
    letters: () => Set<number>,
    imported: Promise<unknown>[] = [],
  ): Promise<void> | null => {
    const tailwind = tailwindStyle();
    // A page handed on with its rules built changes nothing of its styles.
    if (!tailwind || (styles === fontsStyles && imports === fontsImports)) return null;
    fontsStyles = styles;
    fontsImports = imports;
    const statements = importsOf(imports);
    const faces = facesIn(styles);
    const key = `${imports}\u0000${[...faces.keys()].join("\n")}`;
    if (key === fontsKey) return null;
    fontsKey = key;
    const wanted = new Set(statements);
    // A style that also holds an import the page no longer has goes: those it keeps get their own.
    const torn = new Set<HTMLStyleElement>();
    for (const [statement, style] of importStyles) if (!wanted.has(statement)) torn.add(style);
    for (const statement of statements) {
      const standing = importStyles.get(statement);
      if (standing && !torn.has(standing)) continue;
      const style = document.createElement("style");
      style.setAttribute("data-mate-imports", "");
      style.textContent = statement;
      tailwind.before(style);
      imported.push(importsIn(style));
      importStyles.set(statement, style);
    }
    for (const [face, { family, src, descriptors }] of faces) {
      if (heldFaces.has(face)) continue;
      const held = new FontFace(family, src, descriptors);
      document.fonts.add(held);
      heldFaces.set(face, held);
    }
    fontsLeaving = { statements: wanted, faces: new Set(faces.keys()) };
    return within(
      Promise.all(imported).then(() =>
        Promise.allSettled(facesToCome(letters()).map((face) => face.load())),
      ),
    ).then(() => undefined);
  };

  /** Takes away the imports and held faces the page just drawn no longer stands on. */
  const leaveFonts = () => {
    if (!fontsLeaving) return;
    const { statements, faces } = fontsLeaving;
    fontsLeaving = null;
    for (const statement of importStyles.keys())
      if (!statements.has(statement)) importStyles.delete(statement);
    const standing = new Set(importStyles.values());
    for (const style of Array.from(document.head.querySelectorAll("style[data-mate-imports]")))
      if (!standing.has(style as HTMLStyleElement)) style.remove();
    for (const [face, held] of heldFaces) {
      if (faces.has(face)) continue;
      document.fonts.delete(held);
      heldFaces.delete(face);
    }
  };

  /** The fonts of the page it loaded with, taken as the runtime's own; its words wait for them. */
  const adoptFonts = () => {
    const tailwind = tailwindStyle();
    // The style compose marked as the page's imports and the sheets read in their place.
    const first = document.head.querySelector<HTMLStyleElement>("style[data-mate-imports]");
    const imports = first?.textContent ?? "";
    const imported: Promise<unknown>[] = [];
    if (first) {
      for (const statement of importsOf(imports)) importStyles.set(statement, first);
      imported.push(importsIn(first));
    }
    const letters = () => (document.body ? lettersOf(document.body) : new Set<number>());
    const ready = bringFonts(imports, tailwind?.textContent ?? "", letters, imported) ?? null;
    const html = document.documentElement;
    const waiting = ready !== null || facesToCome(letters()).length > 0;
    if (!waiting) return;
    html.setAttribute("data-mate-fonts-wait", "");
    // Tailwind's own faces stand once it has built its rules: those load as the page draws.
    void within(
      Promise.all([ready, ...imported]).then(() =>
        Promise.allSettled(facesToCome(letters()).map((face) => face.load())),
      ),
    ).then(() => {
      html.removeAttribute("data-mate-fonts-wait");
      queueMeasure();
    });
  };

  /** A change waiting for its fonts and pictures; the last one asked for, drawn once they are in. */
  let fontsWaiting: MorphMessage | null = null;
  let fontsComing = false;
  /** How long a page to come waits for a new picture: what somebody draws is never held longer. */
  const PICTURES_WAIT_MS = 1000;
  /** Pictures a page waited for once: a later page waits for none of them again. */
  const picturesTried = new Set<string>();
  const loadPicture = (address: string) => {
    const picture = new Image();
    picture.src = address;
    return picture.decode();
  };

  /**
   * Draws a page to come once the fonts it stands on are in, and the pictures it names anew: a
   * picture written anew or at a renewed address is loaded in this frame (of no origin, it keeps
   * nothing across documents) while the one before stays painted, so a ground never blanks. At
   * once when it brings neither. A picture the frame read for its stills (`readable`) is none to
   * wait for: a frame that draws one screen after another for stills waits for none of their own.
   */
  /** A press's look is set and not painted yet: the page that comes meanwhile waits for it. */
  let pressedPainting = false;
  let pressedPage: MorphMessage | null = null;
  const morphWhenFonts = (message: MorphMessage) => {
    if (fontsComing) {
      fontsWaiting = message;
      return;
    }
    const template = document.createElement("template");
    template.innerHTML = message.body;
    const fonts = bringFonts(message.imports, message.styles, () => lettersOf(template.content));
    const shown = picturesIn(document.body, tailwindStyle()?.textContent ?? "");
    const loading = picturesFirst(
      picturesIn(template.content, message.styles),
      (address) => shown.has(address) || readable.has(address),
      picturesTried,
      loadPicture,
      () => new Promise((done) => setTimeout(done, PICTURES_WAIT_MS)),
    );
    const ready =
      fonts === null ? loading : loading === null ? fonts : Promise.all([fonts, loading]);
    if (ready === null) {
      morph(message);
      return;
    }
    fontsComing = true;
    void ready.then(() => {
      fontsComing = false;
      const next = fontsWaiting ?? message;
      fontsWaiting = null;
      morphWhenFonts(next);
    });
  };

  const morph = (message: MorphMessage) => {
    version = message.version;
    lastMorph = message;
    const body = document.body;
    const animate = message.animate;
    // Somebody else's change: the walk says where it landed, drawn in or (less motion) still.
    const marked = message.marked === true;
    // Where every element stood, as shown (what a hand drags with it), to ease the ones that
    // move: what stands where it was shown does not move.
    const before = new Map<Element, DOMRect>();
    if (marked) {
      const all = body.querySelectorAll("[data-node]");
      for (let i = 0; i < all.length && i < 1500; i += 1) {
        before.set(all[i]!, all[i]!.getBoundingClientRect());
      }
    }
    const heldWas = heldNow();
    clearPreview();
    clearStandIns();
    clearArranged();
    const carriedAgain = followCarried();
    clearCarried(true);
    // Somebody's words heard on this page are named by its elements: a new page renames them, so
    // the canvas sends them again on the new names (or not, where gone). Till then they stand on
    // the very elements the change keeps, never the page's own words for a frame.
    const stillHeard = [...heard.values()].flatMap((one) =>
      outermostOf(one.node).flatMap((element) =>
        editing?.element === element || editing?.drawn === element
          ? []
          : [{ element, words: one.words }],
      ),
    );
    overHeard.clear();
    heard.clear();
    // A new save while the last is still drawn in is drawn after it, paced to the saves' own beat,
    // so pieces landing at once come one after the other; one that would wait too long, or a
    // change of the person's, has what is drawn stand at once.
    const now = performance.now();
    const cadence = marked && lastMarkedAt > 0 ? now - lastMarkedAt : Infinity;
    if (marked) lastMarkedAt = now;
    const queued = walks.change(now, marked);
    if (queued.settle) settleWalk();
    else finishTyping();
    walkAfter = queued.after;
    walkHand = marked ? message.hand : undefined;
    paceBudget = Math.max(WALK_MIN_MS, cadence * WALK_CADENCE_SHARE);
    // The page's theme and other axes stand on <html>: those it has now, and no others.
    const html = document.documentElement;
    for (const attribute of Array.from(html.attributes)) {
      const name = attribute.name;
      if (name.startsWith("data-") && !name.startsWith("data-mate-") && !(name in message.html)) {
        html.removeAttribute(name);
      }
    }
    for (const [name, value] of Object.entries(message.html)) {
      if (html.getAttribute(name) !== value) html.setAttribute(name, value);
    }
    // Its own viewport: a frame that drew another page first (a picture's) would hold that one's
    // height, and draw a phone page that names none as tall as the desktop page that did.
    const viewport = document.querySelector('meta[name="viewport"]');
    if (
      typeof message.viewport === "string" &&
      viewport?.getAttribute("content") !== message.viewport
    )
      viewport?.setAttribute("content", message.viewport);
    const style = tailwindStyle();
    if (style && style.textContent !== message.styles) style.textContent = message.styles;
    for (const [name, value] of Object.entries(message.bodyAttributes)) {
      if (body.getAttribute(name) !== value) body.setAttribute(name, value);
    }
    for (const attribute of Array.from(body.attributes)) {
      if (!(attribute.name in message.bodyAttributes)) body.removeAttribute(attribute.name);
    }
    landing = message.landing === true;
    const template = document.createElement("template");
    template.innerHTML = message.body;
    const log: MorphLog | null = marked ? { added: [], changed: [], typed: [], gone: [] } : null;
    byId = new Map(
      Array.from(body.querySelectorAll("[data-node-id]"), (element) => [
        element.getAttribute("data-node-id")!,
        element,
      ]),
    );
    idsWanted = new Set(
      Array.from(template.content.querySelectorAll("[data-node-id]"), (element) =>
        element.getAttribute("data-node-id")!,
      ),
    );
    // The element written in, by its design id where the page coming in names its elements so:
    // there or gone by it; by the name the canvas gives it only where the page has no ids.
    const fieldId = editing?.element.getAttribute("data-node-id") ?? null;
    fieldById = editing && fieldId !== null && idsWanted.size > 0 ? fieldId : null;
    fieldAs = !editing
      ? undefined
      : fieldById === null
        ? message.editing
        : idsWanted.has(fieldById)
          ? fieldById
          : null;
    fieldSelector =
      fieldById !== null && fieldAs !== null
        ? `[data-node-id="${CSS.escape(fieldById)}"]`
        : typeof fieldAs === "string"
          ? `[data-node="${CSS.escape(fieldAs)}"]`
          : ":not(*)";
    morphChildren(body, template.content, log);
    byId = new Map();
    idsWanted = new Set();
    fieldAs = undefined;
    fieldById = null;
    for (const { element, words } of stillHeard)
      if (element.isConnected) overHeard.lay(element, words);
    // What stands under heard words is not typed in by the walk: the words over it stand.
    if (log && stillHeard.length > 0)
      for (let at = log.typed.length - 1; at >= 0; at -= 1)
        if (insideHeard(log.typed[at]!.text)) log.typed.splice(at, 1);
    // What a hand holds stays where it was shown.
    if (heldWas) holdAgain(heldWas, log, before);
    // What others carry stays on the elements they carry, whatever this page renamed.
    carriedAgain();
    applyCarried();
    // A page drawn again while the next one waits for its fonts keeps what it stands on.
    if (!fontsComing) leaveFonts();
    markMissing();
    if (editing && (!editing.element.isConnected || editing.drawn?.isConnected === false)) {
      // The field's element went with this page: the field is over, and said so, as a field left
      // is (what was typed is kept): the canvas takes the keys back.
      sayTyped("left");
      if (editing.drawn) editing.element.remove();
      editing = null;
    }
    showPlaces();
    watchSizes();
    queueMeasure();
    // Tailwind writes its rules for new classes in this task's microtasks: the next frame's
    // callback sees the new look before it is painted, so nothing shows unstyled or jumps.
    requestAnimationFrame(() => {
      if (log && animate) settle(log, before);
      followFor(animate ? WALK_MS + 300 : 0);
    });
    // Tailwind built the new classes' rules in the change's own task: looks read now are true. A
    // frame out of view gets no animation frames, so this goes on a timer.
    setTimeout(() => {
      groundPage();
      // A field that waited for an element this change brings opens on it now.
      openWaiting();
      // Held, what the change starts runs in, and what moves for good stands then.
      if (asleep) runInFor(true);
      post({ kind: "drawn" });
      // Its fonts came before it was drawn (\`morphWhenFonts\`): as tall as it stands.
      post({ kind: "laid", height: laidHeight() });
      void tellMoves();
      // Less motion, or asleep: the walk is said still, where the change ends.
      if (log && !animate) {
        const steps = stepsOf(walkPlan(log, before), false);
        if (steps.length > 0) tellWalk(false, steps);
      }
    }, 0);
  };

  // A screen stands at least its device's height: the room under a short page is the page's own
  // ground, never the browser's white.
  const groundPage = () => {
    const ground = getComputedStyle(document.body).backgroundColor;
    const clear = ground === "transparent" || ground === "rgba(0, 0, 0, 0)";
    document.documentElement.style.backgroundColor = clear ? "" : ground;
  };

  // ── The walk ───────────────────────────────────────────────────────────────────────────────
  // Somebody else's change is walked by its writer's pointer on the canvas: the elements it added
  // or changed, in reading order, each drawing in as the pointer reaches it, changed words typed
  // at its tip. This runtime owns the schedule, so the two are one motion; the canvas's pointer
  // travels the steps it is told. A walk is paced for a person to watch: a step's time each, a
  // whole section over a few seconds, never longer than the beat of the saves coming in.

  /** When the pointer reaches the first step: its travel from where it rested. */
  const WALK_FIRST_MS = 420;
  /** One step's time: an element drawn in, a line typed takes a few. */
  const WALK_STEP_MS = 210;
  /**
   * The longest a walk takes: a whole page written at once is drawn part by part, section after
   * section, as a person would draw it, in what a person watches without waiting.
   */
  const WALK_SPAN_MAX_MS = 9000;
  /** The most places a walk visits: a page's blocks, their parts and theirs, the first first. */
  const WALK_STOPS_MAX = 40;
  /** How deep in a new block the walk goes for its parts. */
  const WALK_DEPTH = 4;
  /** The hand's pause where one section of a page ends and the next begins, and all of them. */
  const WALK_SECTION_PAUSE_MS = 450;
  const WALK_PAUSES_MAX_MS = 2400;
  /** The shortest a walk is squeezed to when saves come fast. */
  const WALK_MIN_MS = 700;
  /** Of the time since the last save, how much the next walk may take: it ends before the next. */
  const WALK_CADENCE_SHARE = 0.85;
  const WALK_MS = WALK_FIRST_MS + WALK_SPAN_MAX_MS + WALK_PAUSES_MAX_MS;
  const WALK_STEPS_MAX = 120;
  /** When the last marked save came, and how long its walk may take. */
  let lastMarkedAt = 0;
  let paceBudget = Infinity;
  /** What the walk draws in now: it stands at once on a change it does not go on with. */
  let walkAnimations: Animation[] = [];
  /** The longest a save's walk waits for the walk before it to end: past it, that one stands. */
  const WALK_BEHIND_MAX_MS = 3000;
  /** The walks of saves landing one on another (`walkQueue`). */
  const walks = queueWalks(WALK_BEHIND_MAX_MS);
  /** How long this change's walk waits for the one drawn, and whose hand it is. */
  let walkAfter = 0;
  let walkHand: string | undefined;
  const settleWalk = () => {
    finishTyping();
    for (const animation of walkAnimations) {
      if (animation.playState !== "finished") animation.finish();
    }
    walkAnimations = [];
  };
  /** Tells a walk with its hand, its hand's steps still to come of the walks before it first. */
  const tellWalk = (
    animated: boolean,
    steps: ReadonlyArray<{ readonly at: number; readonly span: number }>,
  ) =>
    post({
      kind: "walk",
      animated,
      steps: walks.tell(performance.now(), walkHand, steps),
      ...(walkHand === undefined ? {} : { hand: walkHand }),
    });

  type WalkKind = "add" | "change" | "colour" | "type" | "remove";
  interface WalkPlan {
    kind: WalkKind;
    element: Element | null;
    /** Drawn in with the first of its children, which the pointer visits instead. */
    quiet?: boolean;
    box: { x: number; y: number; width: number; height: number };
    /** Typed words: the text node, its words before and after, and the lines the new ones fill. */
    typing?: {
      text: Text;
      prefix: string;
      middle: string;
      suffix: string;
      /** The words it replaces: they stand until the pointer gets there. */
      was: string;
      lines: object[];
    };
    weight: number;
    at: number;
    span: number;
  }

  const pageBox = (rect: DOMRect) => ({
    x: rect.left + window.scrollX,
    y: rect.top + window.scrollY,
    width: rect.width,
    height: rect.height,
  });

  /** Words typed in now, by the walk: each is finished at once when the page changes again. */
  let typing: Array<{
    text: Text;
    prefix: string;
    middle: string;
    suffix: string;
    start: number;
    span: number;
  }> = [];
  let typingFrame = 0;
  const finishTyping = () => {
    for (const one of typing) {
      if (one.text.isConnected) one.text.nodeValue = one.prefix + one.middle + one.suffix;
    }
    typing = [];
    if (typingFrame) cancelAnimationFrame(typingFrame);
    typingFrame = 0;
  };
  const typeOn = () => {
    typingFrame = 0;
    const now = performance.now();
    typing = typing.filter((one) => {
      if (!one.text.isConnected) return false;
      if (now < one.start) return true;
      const share = Math.min(1, (now - one.start) / one.span);
      const shown = one.middle.slice(0, Math.round(one.middle.length * share));
      const value = one.prefix + shown + one.suffix;
      if (one.text.nodeValue !== value) one.text.nodeValue = value;
      return share < 1;
    });
    if (typing.length > 0) typingFrame = requestAnimationFrame(typeOn);
  };

  /** What changed, in reading order, measured as it now stands, with when the pointer gets there. */
  const walkPlan = (log: MorphLog, before: Map<Element, DOMRect>): WalkPlan[] => {
    const added = new Set(log.added);
    const inAdded = (element: Element) => {
      let parent = element.parentElement;
      while (parent) {
        if (added.has(parent)) return true;
        parent = parent.parentElement;
      }
      return false;
    };
    const plans: WalkPlan[] = [];
    // What stood and did not change never goes: an element moved in, or made again as one that
    // went, comes at once; only what is new in it is drawn in.
    const { fresh, remade } = drawnAnew(
      log.added.filter((element) => !inAdded(element)),
      log.gone,
      (element) => before.has(element),
    );
    if (remade.size > 0) log.gone = log.gone.filter((element) => !remade.has(element));
    for (const element of fresh) {
      if (!(element instanceof HTMLElement || element instanceof SVGElement)) continue;
      const box = boxOf([element]);
      if (box) plans.push({ kind: "add", element, box, weight: 1, at: 0, span: 0 });
    }
    // A new block of a few parts is drawn part by part, as a hand would: the pointer visits its
    // children in order, the block itself comes with the first.
    for (let depth = 0; depth < WALK_DEPTH; depth += 1) {
      for (let index = 0; index < plans.length; index += 1) {
        const plan = plans[index]!;
        if (plan.kind !== "add" || plan.quiet || !plan.element) continue;
        const parts = Array.from(plan.element.children).flatMap((child) => {
          const box = boxOf([child]);
          return box && box.width > 0 && box.height > 0 ? [{ child, box }] : [];
        });
        const stops = plans.filter((one) => !one.quiet).length;
        if (parts.length < 2 || parts.length > 6 || stops + parts.length - 1 > WALK_STOPS_MAX)
          continue;
        plan.quiet = true;
        plans.splice(
          index + 1,
          0,
          ...parts.map(({ child, box }) => ({
            kind: "add" as const,
            element: child,
            box,
            weight: 1,
            at: 0,
            span: 0,
          })),
        );
        index += parts.length;
      }
    }
    for (const { element, before: was } of log.changed) {
      if (!element.isConnected || inAdded(element)) continue;
      const now = easedOf(element);
      const colour = EASED_PROPERTIES.some((property) => was[property] !== now[property]);
      const box = boxOf([element]);
      if (box) {
        plans.push({ kind: colour ? "colour" : "change", element, box, weight: 1, at: 0, span: 0 });
      }
    }
    for (const { text, before: was } of log.typed) {
      const element = text.parentElement;
      const now = text.nodeValue ?? "";
      if (!element || !text.isConnected || inAdded(element)) continue;
      if (editing && editing.element.contains(text)) continue;
      let start = 0;
      while (start < was.length && start < now.length && was[start] === now[start]) start += 1;
      let end = 0;
      while (
        end < was.length - start &&
        end < now.length - start &&
        was[was.length - 1 - end] === now[now.length - 1 - end]
      ) {
        end += 1;
      }
      const middle = now.slice(start, now.length - end);
      const box = boxOf([element]);
      if (!box) continue;
      if (middle.trim() === "") {
        plans.push({ kind: "change", element, box, weight: 1, at: 0, span: 0 });
        continue;
      }
      // The lines the new words fill, as they will stand once typed.
      const range = document.createRange();
      range.setStart(text, start);
      range.setEnd(text, start + middle.length);
      const lines: Array<{ x: number; y: number; width: number; height: number }> = [];
      for (const rect of Array.from(range.getClientRects())) {
        if (rect.width < 1) continue;
        const last = lines.at(-1);
        const box = pageBox(rect);
        if (last && Math.abs(last.y - box.y) < 2) {
          const right = Math.max(last.x + last.width, box.x + box.width);
          last.x = Math.min(last.x, box.x);
          last.width = right - last.x;
        } else lines.push(box);
      }
      plans.push({
        kind: "type",
        element,
        box,
        typing: {
          text,
          prefix: now.slice(0, start),
          middle,
          suffix: now.slice(now.length - end),
          was: was.slice(start, was.length - end),
          lines: lines.slice(0, 12),
        },
        weight: Math.min(5, Math.max(1, middle.length / 10)),
        at: 0,
        span: 0,
      });
    }
    plans.sort((a, b) =>
      a.element && b.element && a.element !== b.element
        ? a.element.compareDocumentPosition(b.element) & Node.DOCUMENT_POSITION_FOLLOWING
          ? -1
          : 1
        : 0,
    );
    // A change that only takes away: the pointer goes where it stood.
    if (plans.length === 0) {
      for (const element of log.gone) {
        const rect = before.get(element);
        if (rect)
          plans.push({
            kind: "remove",
            element: null,
            box: pageBox(rect),
            weight: 1,
            at: 0,
            span: 0,
          });
      }
      plans.sort((a, b) => a.box.y - b.box.y || a.box.x - b.box.x);
    }
    const kept = plans.slice(0, WALK_STEPS_MAX);
    const weights = kept.reduce((sum, plan) => sum + (plan.quiet ? 0 : plan.weight), 0);
    // A step's time each, up to a page's, and squeezed to the saves' beat.
    const span = Math.min(weights * WALK_STEP_MS, WALK_SPAN_MAX_MS, paceBudget - WALK_FIRST_MS);
    const first = Math.min(WALK_FIRST_MS, paceBudget / 3);
    const unit = weights === 0 ? 0 : Math.max(0, span) / weights;
    // The page's sections the walk goes through: where one ends the hand pauses, as the saves'
    // beat leaves time for it.
    const sections = kept.map((plan) => sectionOf(plan.element));
    let turns = 0;
    let was: Element | null = null;
    for (const one of sections) {
      if (one === null) continue;
      if (was !== null && one !== was) turns += 1;
      was = one;
    }
    const pause =
      turns === 0
        ? 0
        : Math.min(
            WALK_SECTION_PAUSE_MS,
            WALK_PAUSES_MAX_MS / turns,
            Math.max(0, paceBudget - first - span) / turns,
          );
    let at = first;
    let section: Element | null = null;
    for (const [index, plan] of kept.entries()) {
      const own = sections[index] ?? null;
      if (own !== null && section !== null && own !== section) at += pause;
      if (own !== null) section = own;
      plan.at = Math.round(at);
      if (plan.quiet) continue;
      plan.span = Math.round(plan.weight * unit);
      at += plan.weight * unit;
    }
    return kept;
  };

  /**
   * The section of the page an element is drawn in: its block under the body, or under the page's
   * one main part; null for none.
   */
  const sectionOf = (element: Element | null): Element | null => {
    let top = element;
    while (top?.parentElement && top.parentElement !== document.body) top = top.parentElement;
    if (!top || top === element || top.tagName !== "MAIN") return top ?? null;
    let inMain: Element | null = element;
    while (inMain?.parentElement && inMain.parentElement !== top) inMain = inMain.parentElement;
    return inMain;
  };

  /** The walk as the canvas reads it (`WalkStep`); a still one has no times. */
  const stepsOf = (plans: WalkPlan[], animated: boolean) =>
    plans
      .filter((plan) => !plan.quiet)
      .map((plan) => ({
        kind: plan.kind,
        at: animated ? plan.at : 0,
        span: animated ? plan.span : 0,
        box: plan.box,
        ...(plan.typing ? { lines: plan.typing.lines } : {}),
      }));

  /**
   * What the change took away stands where it stood until the walk reaches its place, then goes
   * as what is drawn there comes: an outline's empty blocks give way part by part, never all at
   * once before the hand is there. A stand-in names no element; the next change
   * takes it away with the walk.
   */
  const standUntilReached = (
    log: MorphLog,
    before: Map<Element, DOMRect>,
    plans: ReadonlyArray<WalkPlan>,
  ) => {
    const steps = plans.filter((plan) => !plan.quiet && plan.kind !== "remove");
    if (steps.length === 0) return;
    for (const element of log.gone) {
      const rect = before.get(element);
      if (!rect || !(element instanceof HTMLElement)) continue;
      const box = pageBox(rect);
      const reached = steps.find(
        (plan) =>
          plan.box.x < box.x + box.width &&
          box.x < plan.box.x + plan.box.width &&
          plan.box.y < box.y + box.height &&
          box.y < plan.box.y + plan.box.height,
      );
      const at = reached?.at ?? steps[0]!.at;
      if (at <= 0) continue;
      const stand = element.cloneNode(true) as HTMLElement;
      // The runtime's own while it fades: no element of the page by name or by id (a change that
      // comes meanwhile pairs the page's elements by their ids, never this copy).
      for (const one of [
        stand,
        ...Array.from(stand.querySelectorAll("[data-node], [data-node-id]")),
      ]) {
        one.removeAttribute("data-node");
        one.removeAttribute("data-node-id");
      }
      stand.setAttribute("data-mate-leaving", "");
      stand.setAttribute("aria-hidden", "true");
      Object.assign(stand.style, {
        position: "absolute",
        left: `${String(box.x)}px`,
        top: `${String(box.y)}px`,
        width: `${String(box.width)}px`,
        height: `${String(box.height)}px`,
        margin: "0",
        pointerEvents: "none",
      });
      document.body.append(stand);
      const going = stand.animate([{ opacity: 1 }, { opacity: 0 }], {
        delay: at,
        duration: 200,
        easing: EASE,
        fill: "forwards",
      });
      const away = () => stand.remove();
      going.finished.then(away, away);
      walkAnimations.push(going);
    }
  };

  const settle = (log: MorphLog, before: Map<Element, DOMRect>) => {
    const added = new Set(log.added);
    const plans = walkPlan(log, before);
    // After the walk before it, where one is drawn still.
    for (const plan of plans) plan.at += walkAfter;
    const planned = new Set(plans.map((plan) => plan.element));
    const start = performance.now();
    for (const plan of plans) {
      const element = plan.element;
      if (!element) continue;
      if (plan.kind === "add") {
        // A new element draws in as the pointer reaches it, as its kind would: a box opens from
        // the corner the pointer holds, a picture or a shape settles in, a line rises into place.
        const options = { delay: plan.at, easing: EASE, fill: "backwards" } as const;
        const still = getComputedStyle(element).translate === "none";
        const picture =
          /^(?:IMG|SVG|PICTURE|VIDEO|CANVAS)$/iu.test(element.tagName) ||
          ((element.textContent ?? "").trim() === "" && plan.box.height > 24);
        walkAnimations.push(
          picture
            ? element.animate(
                [
                  { opacity: 0, scale: "0.96" },
                  { opacity: 1, scale: "1" },
                ],
                { ...options, duration: 420 },
              )
            : plan.box.height > 64
              ? element.animate(
                  [
                    { clipPath: "inset(0 calc(100% - 28px) calc(100% - 24px) 0)", opacity: 0.4 },
                    { clipPath: "inset(0 0 0 0)", opacity: 1 },
                  ],
                  { ...options, duration: Math.min(640, Math.max(360, plan.span * 2)) },
                )
              : element.animate(
                  still
                    ? [
                        { opacity: 0, translate: "0 6px" },
                        { opacity: 1, translate: "0 0" },
                      ]
                    : [{ opacity: 0 }, { opacity: 1 }],
                  { ...options, duration: 300 },
                ),
        );
      } else if (plan.typing) {
        const { text, prefix, middle, suffix, was } = plan.typing;
        text.nodeValue = prefix + was + suffix;
        typing.push({
          text,
          prefix,
          middle,
          suffix,
          start: start + plan.at,
          span: Math.max(80, plan.span),
        });
      }
    }
    if (typing.length > 0 && !typingFrame) typingFrame = requestAnimationFrame(typeOn);
    // A changed look eases from the old values, when the pointer gets there.
    const when = new Map(plans.map((plan) => [plan.element, plan.at]));
    for (const { element, before: was } of log.changed) {
      if (!element.isConnected || carriedStyle.has(element) || landedOn.has(element)) continue;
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
        // A colour washes over, slower than a move: the eye follows it.
        walkAnimations.push(
          element.animate([from, to], {
            duration: 420,
            delay: planned.has(element) ? (when.get(element) ?? 0) : 0,
            easing: EASE,
            fill: "backwards",
          }),
        );
      }
    }
    if (plans.length > 0) tellWalk(true, stepsOf(plans, true));
    standUntilReached(log, before, plans);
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
      // Somebody's hand shows it (`carried`): it stands where they hold it, no easing of its own.
      if (
        carried ||
        carriedStyle.has(element) ||
        landedOn.has(element) ||
        getComputedStyle(element).transform !== "none"
      )
        continue;
      element.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: "none" }], {
        duration: 240,
        easing: EASE,
      });
      count += 1;
    }
  };

  // ── Previews and text editing ──────────────────────────────────────────────────────────────

  // Attributes a preview set (a joined shape's outline following its part), with what they were.
  const previewedAttributes = new Map<Element, Map<string, string | null>>();
  const clearPreview = () => {
    for (const [element, style] of previewed) {
      if (style === null) element.removeAttribute("style");
      else element.setAttribute("style", style);
    }
    previewed.clear();
    for (const [element, was] of previewedAttributes) {
      for (const [name, value] of was) {
        if (value === null) element.removeAttribute(name);
        else element.setAttribute(name, value);
      }
    }
    previewedAttributes.clear();
  };
  const previewAttributes = (attributes: Record<string, Record<string, string>>) => {
    for (const [node, set] of Object.entries(attributes)) {
      for (const element of elementsOf(node)) {
        const was = previewedAttributes.get(element) ?? new Map<string, string | null>();
        previewedAttributes.set(element, was);
        for (const [name, value] of Object.entries(set)) {
          if (!was.has(name)) was.set(name, element.getAttribute(name));
          element.setAttribute(name, value);
        }
      }
    }
  };

  // ── Arranging siblings while a hand drags ──────────────────────────────────────────────────
  // Elements a drag makes room among ease to their offsets; one left out eases back home. Their
  // own style returns when the file's change arrives, or once they are home.
  const arranged = new Map<Element, { style: string | null; timer: number | null }>();
  const ARRANGE = "translate 180ms cubic-bezier(0.2, 0.8, 0.2, 1)";
  const outermostOf = (node: string) =>
    outerElementsOf(node).filter(
      (element): element is HTMLElement | SVGElement =>
        element instanceof HTMLElement || element instanceof SVGElement,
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
      kept.timer = setTimeout(() => restoreArranged(element), 220);
    }
    followFor(260);
  };

  // A copy dragged with ⌥: its element stays, and a stand-in of it, nameless and out of the
  // flow where it stood, travels in its place.
  const standIns = new Map<Element, HTMLElement | SVGElement>();
  const clearStandIns = () => {
    for (const standIn of standIns.values()) standIn.remove();
    standIns.clear();
  };
  const standInOf = (element: HTMLElement | SVGElement) => {
    const known = standIns.get(element);
    if (known) return known;
    const box = element.getBoundingClientRect();
    const standIn = element.cloneNode(true) as HTMLElement | SVGElement;
    for (const named of [standIn, ...standIn.querySelectorAll("[data-node], [data-part-node]")]) {
      named.removeAttribute("data-node");
      named.removeAttribute("data-part-node");
    }
    standIn.setAttribute("aria-hidden", "true");
    standIn.setAttribute("data-mate-stand-in", "");
    for (const [name, value] of Object.entries({
      position: "fixed",
      left: `${box.left}px`,
      top: `${box.top}px`,
      width: `${box.width}px`,
      height: `${box.height}px`,
      margin: "0",
      "box-sizing": "border-box",
      "pointer-events": "none",
    })) {
      standIn.style.setProperty(name, value, "important");
    }
    element.before(standIn);
    // In front of the whole page: the top layer, where no later section and no parent's clip
    // reaches it. What the top layer would give it of its own, it takes from the element.
    if (standIn instanceof HTMLElement && typeof standIn.showPopover === "function") {
      const look = getComputedStyle(element);
      for (const name of ["background-color", "color", "overflow", "padding", "border"])
        standIn.style.setProperty(name, look.getPropertyValue(name), "important");
      standIn.style.setProperty("right", "auto", "important");
      standIn.style.setProperty("bottom", "auto", "important");
      standIn.setAttribute("popover", "manual");
      standIn.showPopover();
    }
    standIns.set(element, standIn);
    return standIn;
  };

  /**
   * The preview last asked for, drawn again after a change of the page; `held`: how far each
   * element's own place moved under it since the drag began, which its `translate` makes good, so
   * what a hand holds stays under it whoever moves it meanwhile.
   */
  let lastPreview: {
    set: Record<string, string | null>;
    copy: boolean;
    lift: boolean;
    held: Map<Element, readonly [number, number]>;
  } | null = null;
  const pixels = /^(-?[\d.]+)px (-?[\d.]+)px$/u;
  /** What an element is to the eye: the same one after a change that named it anew. */
  const lookOf = (element: Element) =>
    `${element.tagName}\u0000${classLook(element.getAttribute("class") ?? "")}\u0000${element.childElementCount}\u0000${(element.textContent ?? "").slice(0, 400)}`;
  const previewElements = (
    elements: Element[],
    set: Record<string, string | null>,
    copy: boolean,
    lift: boolean,
  ) => {
    clearPreview();
    const held = lastPreview?.held ?? new Map<Element, readonly [number, number]>();
    lastPreview = elements.length === 0 ? null : { set, copy, lift, held };
    const by = pixels.exec(set.translate ?? "");
    const moving = new Set<Element>();
    for (const element of elements) {
      if (!(element instanceof HTMLElement || element instanceof SVGElement)) continue;
      const shift = held.get(element);
      const translate =
        by && shift ? `${Number(by[1]) - shift[0]}px ${Number(by[2]) - shift[1]}px` : null;
      if (copy || lift) {
        moving.add(element);
        const standIn = standInOf(element);
        // Held, the element keeps its room unseen while its stand-in travels; a copy's stays.
        if (!copy) {
          if (!previewed.has(element)) previewed.set(element, element.getAttribute("style"));
          element.style.setProperty("visibility", "hidden", "important");
        }
        for (const [name, value] of Object.entries(set)) {
          // Out of the flow already: only how it travels and shows.
          if (name === "position") continue;
          standIn.style.setProperty(name, value ?? "unset", "important");
        }
        if (translate && standIn instanceof HTMLElement)
          standIn.style.setProperty("translate", translate, "important");
        continue;
      }
      if (!previewed.has(element)) previewed.set(element, element.getAttribute("style"));
      for (const [name, value] of Object.entries(set)) {
        element.style.setProperty(name, value ?? "unset", "important");
      }
      if (translate && element instanceof HTMLElement)
        element.style.setProperty("translate", translate, "important");
    }
    for (const [element, standIn] of standIns) {
      if (moving.has(element)) continue;
      standIn.remove();
      standIns.delete(element);
    }
    queueMeasure();
  };
  const preview = (
    nodes: string[],
    set: Record<string, string | null>,
    copy: boolean,
    lift: boolean,
  ) =>
    previewElements(
      // A component's elements all answer for its instance: only the outermost take the value,
      // or a nested one would move twice.
      nodes.flatMap((node) => outerElementsOf(node)),
      set,
      copy,
      lift,
    );

  /** What a hand holds, as it stands, before a change of the page. */
  const heldNow = () => {
    const holding = lastPreview;
    if (!holding) return null;
    const elements = holding.copy || holding.lift ? [...standIns.keys()] : [...previewed.keys()];
    return {
      holding,
      held: elements.map((element) => ({
        element,
        look: lookOf(element),
        rect: (standIns.get(element) ?? element).getBoundingClientRect(),
        shift: holding.held.get(element) ?? ([0, 0] as const),
      })),
    };
  };
  /**
   * After a change of the page, what the hand held is held again where it was shown: the same
   * element, or the one that now looks as it did, its preview making good how far its place moved.
   */
  const holdAgain = (
    was: NonNullable<ReturnType<typeof heldNow>>,
    log: MorphLog | null,
    before: Map<Element, DOMRect>,
  ) => {
    const used = new Set<Element>();
    let pool: Element[] | null = null;
    const found = was.held.flatMap((one) => {
      let element: Element | null =
        one.element.isConnected && lookOf(one.element) === one.look ? one.element : null;
      if (!element) {
        pool ??= Array.from(document.body.querySelectorAll("[data-node]"));
        element = pool.find((other) => !used.has(other) && lookOf(other) === one.look) ?? null;
      }
      if (!element || used.has(element)) return [];
      used.add(element);
      if (log) {
        const index = log.added.indexOf(element);
        if (index >= 0) log.added.splice(index, 1);
        before.set(element, one.rect);
      }
      return [{ ...one, element }];
    });
    const held = new Map<Element, readonly [number, number]>(
      found.map((one) => [one.element, one.shift]),
    );
    const elements = found.map((one) => one.element);
    lastPreview = { ...was.holding, held };
    previewElements(elements, was.holding.set, was.holding.copy, was.holding.lift);
    for (const one of found) {
      const rect = (standIns.get(one.element) ?? one.element).getBoundingClientRect();
      held.set(one.element, [
        one.shift[0] + rect.left - one.rect.left,
        one.shift[1] + rect.top - one.rect.top,
      ]);
    }
    previewElements(elements, was.holding.set, was.holding.copy, was.holding.lift);
  };

  // ── Others' hands ──────────────────────────────────────────────────────────────────────────
  // What somebody else drags, by how far, and the words they type, as their room says it: shown
  // here until their change arrives, never written. What this person's own hand holds wins.
  const carried = new Map<
    string,
    {
      moves: Record<string, readonly [number, number]>;
      /** Values they are changing by hand (a size, a radius, a colour dragged), by element. */
      looks: Record<string, Record<string, string | null>>;
      landing: boolean;
      /**
       * Where each moved element stood in the page when their hand took it, in the page's pixels:
       * let go, it stands at that place moved by their offset, wherever the page puts it meanwhile
       * (the page holding the move already, it stands as the page has it).
       */
      from: Map<string, readonly [number, number]>;
    }
  >();
  /** How long what somebody's hand showed, broken off, takes to go back. */
  const LOOK_BACK_MS = 300;
  /** Elements carried, with their own style and how far they stand off it. */
  const carriedStyle = new Map<
    Element,
    { style: string | null; by: readonly [number, number]; landing: boolean }
  >();
  /** Elements a hand let go into this page: they stand as shown, never eased from before. */
  let landedOn = new Set<Element>();
  const clearCarried = (landed: boolean) => {
    if (landed)
      landedOn = new Set(
        [...carriedStyle].flatMap(([element, one]) => (one.landing ? [element] : [])),
      );
    for (const [element, { style }] of carriedStyle) {
      // Set, then taken away: an attribute the page's own script took away meanwhile is otherwise
      // written back from what was set by hand, empty (`style=""` on an element that has none).
      element.setAttribute("style", style ?? "");
      if (style === null) element.removeAttribute("style");
    }
    carriedStyle.clear();
    if (landed) glides.clear();
    // A drag let go stood where it was dropped until the page that holds the change came.
    if (landed) for (const [who, one] of carried) if (one.landing) carried.delete(who);
  };
  /** Whether this person's own hand is on it: what she drags or scrubs, or writes in. */
  const ownHandOn = (element: Element) =>
    previewed.has(element) ||
    (editing !== null && (editing.element === element || editing.element.contains(element)));
  // Another hand's value of a variable (a theme's colour or number) glides from the value shown to
  // the value heard over about the time between two of its values, as their pointer does between
  // the points said: it paints at the page's own pace and is never more than one value behind; a
  // value it cannot glide to (another kind, a word) is set at once. Only while a glide runs.
  /** By element and variable: the value heard last, and the glide to it from what was shown. */
  const glides = new Map<
    HTMLElement | SVGElement,
    Map<string, { to: string; from: string | null; start: number; span: number; at: number }>
  >();
  let glideFrame = 0;
  const GLIDE_MOST_MS = 150;
  const GLIDE_FIRST_MS = 90;
  const NUMBER = /^(-?\d*\.?\d+)([a-z%]*)$/u;
  /** What a glide shows `share` of the way: a colour mixed, a number of one unit stepped. */
  const glideAt = (from: string, to: string, share: number): string => {
    if (share >= 1) return to;
    const a = NUMBER.exec(from.trim());
    const b = NUMBER.exec(to.trim());
    if (a && b && a[2] === b[2]) {
      const value = Number(a[1]) + (Number(b[1]) - Number(a[1])) * share;
      return `${String(Math.round(value * 1000) / 1000)}${b[2]}`;
    }
    return `color-mix(in srgb, ${to} ${String(Math.round(share * 1000) / 10)}%, ${from})`;
  };
  /** A colour as the page resolves it now, for a glide to set out from; null for none. */
  const colourNow = (element: Element, value: string): string | null => {
    if (!(element instanceof HTMLElement)) return null;
    if (!CSS.supports("color", value) && !value.includes("var(")) return null;
    const probe = document.createElement("i");
    probe.style.setProperty("color", value);
    probe.style.setProperty("display", "none");
    element.appendChild(probe);
    const colour = getComputedStyle(probe).color;
    probe.remove();
    return colour === "" ? null : colour;
  };
  /** The value to set now for a variable another hand holds, its glide begun where it changed. */
  const glided = (
    element: HTMLElement | SVGElement,
    name: string,
    value: string,
    now: number,
  ): string => {
    const by = glides.get(element) ?? new Map();
    glides.set(element, by);
    const was = by.get(name);
    if (was === undefined) {
      // Its first value glides in from the page's own.
      const from = CSS.supports("color", value) ? colourNow(element, `var(${name})`) : null;
      by.set(name, { to: value, from, start: now, span: GLIDE_FIRST_MS, at: now });
      if (from !== null && !glideFrame) glideFrame = requestAnimationFrame(glideOn);
      return from === null ? value : glideAt(from, value, 0);
    }
    if (was.to !== value) {
      const shown =
        was.from === null ? was.to : glideAt(was.from, was.to, (now - was.start) / was.span);
      const number = NUMBER.test(shown.trim()) && NUMBER.test(value.trim());
      const from = number ? shown : colourNow(element, shown);
      by.set(name, {
        to: value,
        from:
          from !== null && (number || CSS.supports("color", value) || value.includes("var("))
            ? from
            : null,
        start: now,
        span: Math.min(GLIDE_MOST_MS, Math.max(16, now - was.at)),
        at: now,
      });
      if (!glideFrame) glideFrame = requestAnimationFrame(glideOn);
    }
    const one = by.get(name)!;
    return one.from === null ? one.to : glideAt(one.from, one.to, (now - one.start) / one.span);
  };
  const glideOn = (time: number) => {
    glideFrame = 0;
    const now = Math.max(time, performance.now());
    let more = false;
    for (const [element, by] of glides) {
      if (!element.isConnected || !carriedStyle.has(element)) {
        glides.delete(element);
        continue;
      }
      for (const [name, one] of by) {
        if (one.from === null) continue;
        const share = (now - one.start) / one.span;
        element.style.setProperty(name, glideAt(one.from, one.to, share), "important");
        if (share < 1) more = true;
        else one.from = null;
      }
    }
    if (more) glideFrame = requestAnimationFrame(glideOn);
  };
  const applyCarried = () => {
    clearCarried(false);
    const now = performance.now();
    const held = new Map<Element, Set<string>>();
    // In the order they were told: a later gesture's values over an earlier one's that still stands.
    for (const { looks, landing } of carried.values()) {
      for (const [node, set] of Object.entries(looks)) {
        for (const element of outermostOf(node)) {
          if (ownHandOn(element)) continue;
          if (!carriedStyle.has(element))
            carriedStyle.set(element, {
              style: element.getAttribute("style"),
              by: [0, 0],
              landing,
            });
          for (const [name, value] of Object.entries(set)) {
            const variable = name.startsWith("--") && value !== null;
            if (variable) held.set(element, (held.get(element) ?? new Set()).add(name));
            element.style.setProperty(
              name,
              variable ? glided(element, name, value, now) : (value ?? "unset"),
              "important",
            );
          }
        }
      }
    }
    // A variable no hand holds any more glides no more.
    for (const [element, by] of glides)
      for (const name of by.keys()) if (!held.get(element)?.has(name)) by.delete(name);
    for (const [who, { moves, looks, landing, from }] of carried) {
      const placed = Object.entries(moves).flatMap(([node, [dx, dy]]) =>
        outermostOf(node).flatMap((element) => {
          if (previewed.has(element) || carriedStyle.has(element)) return [];
          const box = element.getBoundingClientRect();
          const at = from.get(node);
          if (!at && !landing) from.set(node, [box.left + scrollX, box.top + scrollY]);
          const by: readonly [number, number] =
            landing && at
              ? [at[0] + dx - box.left - scrollX, at[1] + dy - box.top - scrollY]
              : [dx, dy];
          return [{ element, by }];
        }),
      );
      // Let go onto a page that holds it already: nothing of it is left to show.
      if (
        landing &&
        Object.keys(looks).length === 0 &&
        placed.every(({ by }) => Math.abs(by[0]) < 0.5 && Math.abs(by[1]) < 0.5)
      ) {
        carried.delete(who);
        continue;
      }
      for (const { element, by } of placed) {
        carriedStyle.set(element, { style: element.getAttribute("style"), by, landing });
        element.style.setProperty("translate", `${by[0]}px ${by[1]}px`, "important");
        element.style.setProperty("z-index", "2147483646", "important");
        if (getComputedStyle(element).position === "static")
          element.style.setProperty("position", "relative", "important");
      }
    }
    queueMeasure();
  };
  /**
   * Others' hands name what they carry as this page named it when they said it. A page that comes
   * names its elements anew (a write before them renumbers them): what they carry is named anew
   * with it, by the very elements, so it stays beside their hand and never moves what took its
   * old name. Read before the page changes; what it gives back, run after.
   */
  const followCarried = () => {
    const held = new Map<string, Element>();
    for (const one of carried.values())
      for (const node of [
        ...Object.keys(one.moves),
        ...Object.keys(one.looks),
        ...one.from.keys(),
      ]) {
        const element = held.has(node) ? undefined : outerElementsOf(node)[0];
        if (element) held.set(node, element);
      }
    const nameNow = (node: string) => {
      const element = held.get(node);
      const now = element?.isConnected ? element.getAttribute("data-node") : null;
      const part = element?.getAttribute("data-part-node") ?? null;
      return now === null ? null : node.includes("/") && part !== null ? `${now}/${part}` : now;
    };
    const renamed = <T>(entries: Iterable<readonly [string, T]>) =>
      [...entries].flatMap(([node, value]) => {
        const now = nameNow(node);
        return now === null ? [] : [[now, value] as const];
      });
    return () => {
      for (const one of carried.values()) {
        one.moves = Object.fromEntries(renamed(Object.entries(one.moves)));
        one.looks = Object.fromEntries(renamed(Object.entries(one.looks)));
        one.from = new Map(renamed(one.from));
      }
    };
  };
  /** How far an element stands off its own place for somebody else's drag. */
  const carriedBy = (element: Element) => carriedStyle.get(element)?.by ?? null;

  /** Words others type, by line: one an element, its typists' words laid together by the canvas. */
  const heard = new Map<string, { node: string; words: string }>();
  /** The words of an element's text, changed only between what stays the same before and after. */
  const putWords = (element: Element, words: string) => {
    const texts: Text[] = [];
    const walker = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    for (let next = walker.nextNode(); next; next = walker.nextNode()) texts.push(next as Text);
    const now = texts.map((text) => text.nodeValue ?? "").join("");
    if (now === words) return;
    let start = 0;
    while (start < now.length && start < words.length && now[start] === words[start]) start += 1;
    let end = 0;
    while (
      end < now.length - start &&
      end < words.length - start &&
      now[now.length - 1 - end] === words[words.length - 1 - end]
    ) {
      end += 1;
    }
    if (texts.length === 0) {
      element.append(words);
      return;
    }
    const at = (offset: number): [Text, number] => {
      let left = offset;
      for (const text of texts) {
        const length = text.nodeValue?.length ?? 0;
        if (left <= length) return [text, left];
        left -= length;
      }
      const last = texts.at(-1)!;
      return [last, last.nodeValue?.length ?? 0];
    };
    const [from, fromAt] = at(start);
    const [to, toAt] = at(now.length - end);
    const range = document.createRange();
    range.setStart(from, fromAt);
    range.setEnd(to, toAt);
    range.deleteContents();
    range.insertNode(document.createTextNode(words.slice(start, words.length - end)));
    element.normalize();
  };
  const overHeard = heardOver(putWords, finishTyping);
  const insideHeard = (node: Node) => {
    for (let parent = node.parentElement; parent; parent = parent.parentElement)
      if (overHeard.over(parent)) return true;
    return false;
  };
  const applyHeard = () => {
    for (const one of heard.values()) {
      for (const element of outermostOf(one.node)) {
        if (editing?.element === element || editing?.drawn === element) continue;
        overHeard.lay(element, one.words);
      }
    }
    watchSizes();
    queueMeasure();
  };

  // ── Writing in place ─────────────────────────────────────────────────────────────────────
  // The canvas asks for an element to be written in: it becomes editable where it stands, so
  // its words keep their face, size, breaks, colours and width to the pixel. What it holds goes
  // back to the canvas as tags and words (`typed`), its inline elements named by the page it
  // began on, at every change and once it is left.
  const INLINE = new Set([
    "a",
    "abbr",
    "b",
    "code",
    "em",
    "i",
    "kbd",
    "mark",
    "q",
    "s",
    "small",
    "span",
    "strong",
    "sub",
    "sup",
    "time",
    "u",
  ]);
  const isThing = (element: Element) => {
    const tag = element.tagName.toLowerCase();
    return (
      tag === "svg" ||
      tag === "img" ||
      tag === "picture" ||
      (tag.startsWith("x-") && tag !== "x-set")
    );
  };
  const escapeText = (text: string) =>
    text.replace(/&/gu, "&amp;").replace(/</gu, "&lt;").replace(/>/gu, "&gt;");
  const nameOf = (element: Element) =>
    element.getAttribute("data-part-node") ?? element.getAttribute("data-node");
  /**
   * The break a browser puts in a field emptied of its words, so that it still stands a line high:
   * no letter of the words, never written out, so the element is as if none had been written. A
   * break a person typed stays: words before or after it, or another break beside it.
   */
  const fillerOf = (element: Element): Node | null => {
    if ((element.textContent ?? "") !== "") return null;
    const breaks = element.querySelectorAll("br");
    if (breaks.length !== 1) return null;
    for (const one of Array.from(element.querySelectorAll("*"))) if (isThing(one)) return null;
    return breaks[0]!;
  };
  /** Tags and words only: never the page's own attributes; `filler` left out (`fillerOf`). */
  const serialize = (parent: Node, filler: Node | null = null): string =>
    Array.from(parent.childNodes)
      .map((child) => {
        if (child === filler) return "";
        if (child.nodeType === Node.TEXT_NODE) return escapeText(child.nodeValue ?? "");
        if (!(child instanceof Element)) return "";
        const tag = child.tagName.toLowerCase();
        const name = nameOf(child);
        const named =
          name === null ? "" : ` data-node="${escapeText(name).replace(/"/gu, "&quot;")}"`;
        if (tag === "br") return `<br${named}>`;
        if (isThing(child)) return name === null ? "" : `<span${named} data-kept></span>`;
        const kept = name !== null && INLINE.has(tag) ? tag : "span";
        return `<${kept}${named}>${serialize(child, filler)}</${kept}>`;
      })
      .join("");
  /** Letters (a line break one, a thing none) before a place in the element written in. */
  const lettersBefore = (element: Node, container: Node, offset: number): number => {
    let count = 0;
    let found = false;
    const walk = (node: Node) => {
      for (let at = 0; at < node.childNodes.length && !found; at += 1) {
        if (node === container && at === offset) {
          found = true;
          return;
        }
        const child = node.childNodes[at]!;
        if (child === container && child.nodeType === Node.TEXT_NODE) {
          count += offset;
          found = true;
          return;
        }
        if (child.nodeType === Node.TEXT_NODE) count += child.nodeValue?.length ?? 0;
        else if (child instanceof Element && child.tagName === "BR") count += 1;
        else if (child instanceof Element && !isThing(child)) walk(child);
      }
      if (node === container && !found) found = true;
    };
    walk(element);
    return count;
  };
  /** The place after `letters` letters of the element written in. */
  const pointIn = (element: HTMLElement, letters: number): [Node, number] => {
    let left = letters;
    let place: [Node, number] | null = null;
    const walk = (node: Node) => {
      for (let at = 0; at < node.childNodes.length && place === null; at += 1) {
        const child = node.childNodes[at]!;
        if (child.nodeType === Node.TEXT_NODE) {
          const length = child.nodeValue?.length ?? 0;
          if (left <= length) place = [child, left];
          else left -= length;
        } else if (child instanceof Element && child.tagName === "BR") {
          if (left === 0) place = [node, at];
          else left -= 1;
        } else if (child instanceof Element && !isThing(child)) walk(child);
      }
    };
    walk(element);
    // Set inside the walk: read as what it may be.
    const found = place as [Node, number] | null;
    return found ?? [element, element.childNodes.length];
  };
  /** The caret put after `letters` letters, what is chosen reaching back to `anchor` where given. */
  const caretTo = (element: HTMLElement, letters: number, anchor?: number) => {
    const selection = window.getSelection();
    if (!selection) return;
    const [container, offset] = pointIn(element, letters);
    const [from, at] = anchor === undefined ? [container, offset] : pointIn(element, anchor);
    selection.setBaseAndExtent(from, at, container, offset);
  };
  /** How many times the element's holding was said: a change laid from an older one is refused. */
  let typedSeq = 0;
  /** Her last change here was a look the canvas laid: ⌘Z takes it back there, until she types. */
  let lookLast = false;
  /**
   * What she chose stays marked while her words have not the keys (a frame without the focus
   * draws no selection): one highlight of the page's own, gone once they have them again.
   */
  const markChosen = () => {
    if (typeof Highlight === "undefined") return;
    const selection = window.getSelection();
    const range = selection && selection.rangeCount > 0 ? selection.getRangeAt(0) : null;
    if (!editing || !range || range.collapsed) return void CSS.highlights.delete("mate-chosen");
    if (!editing.element.contains(range.commonAncestorContainer)) return;
    CSS.highlights.set("mate-chosen", new Highlight(range.cloneRange()));
  };
  const unmarkChosen = () => {
    if (typeof Highlight !== "undefined") CSS.highlights.delete("mate-chosen");
  };
  /** Where its caret and the other end of what is chosen were said last, in letters. */
  let saidAt: { caret?: number; anchor?: number } = {};
  /** Letters she is composing (an input method, a dead key): a take waits for their end. */
  let composing = false;
  let heldTake: { html: string; caret: number; seq: number; anchor?: number } | null = null;
  /** Where the caret and the other end of what is chosen stand, in letters of the element. */
  const placesNow = (): { caret?: number; anchor?: number } => {
    const selection = window.getSelection();
    if (!editing || !selection) return {};
    const element = editing.element;
    const focus = selection.focusNode;
    const anchor = selection.anchorNode;
    return {
      ...(focus !== null && element.contains(focus)
        ? { caret: lettersBefore(element, focus, selection.focusOffset) }
        : {}),
      ...(!selection.isCollapsed && anchor !== null && element.contains(anchor)
        ? { anchor: lettersBefore(element, anchor, selection.anchorOffset) }
        : {}),
    };
  };
  const sayTyped = (done: "key" | "left" | null, took = false) => {
    if (!editing) return;
    typedSeq += 1;
    saidAt = placesNow();
    post({
      kind: "typed",
      laid: editing.version,
      // The words as a person wrote them: the browser's own break at their end is none of them.
      html: serialize(editing.element, fillerOf(editing.element)),
      seq: typedSeq,
      ...saidAt,
      ...(took ? { took: true } : {}),
      ...(done === null ? {} : { done }),
    });
  };
  /** The caret or what is chosen moved with no letter typed (an arrow, a press): said, so a take lays it there. */
  const onEditSelection = () => {
    if (!editing || composing) return;
    const now = placesNow();
    if (now.caret === undefined || (now.caret === saidAt.caret && now.anchor === saidAt.anchor))
      return;
    sayTyped(null);
  };
  const onCompositionStart = () => {
    composing = true;
  };
  /** The composition ended: a take held meanwhile comes now, once, or the canvas lays it again. */
  const onCompositionEnd = () => {
    composing = false;
    const held = heldTake;
    heldTake = null;
    if (held !== null && held.seq === typedSeq)
      takeTyped(held.html, held.caret, held.seq, held.anchor);
    else if (held !== null) sayTyped(null);
  };

  /**
   * The page's words changed under the field, laid with what was typed by the canvas: they stand
   * in it, its inline elements and things the very ones it holds, the caret at the letter it stood
   * at. Laid from an older holding than the last said, it is refused: the canvas lays it again.
   */
  const takeTyped = (html: string, caret: number, seq: number, anchor?: number) => {
    if (!editing || seq !== typedSeq) return;
    // Laid at the composition's end, once: replaced now, the letters she composes would break.
    if (composing) {
      heldTake = { html, caret, seq, ...(anchor === undefined ? {} : { anchor }) };
      return;
    }
    // Laid with her caret as it was said, which no longer is where it stands (a press or a key
    // whose selectionchange has not been said yet, or a take held while she composed): refused,
    // and where it stands now is said, so the canvas lays it again from there.
    const now = placesNow();
    if (now.caret !== saidAt.caret || now.anchor !== saidAt.anchor) {
      sayTyped(null);
      return;
    }
    const element = editing.element;
    const own = new Map<string, Element>();
    for (const one of Array.from(element.querySelectorAll("*"))) {
      const name = nameOf(one);
      if (name !== null && !own.has(name)) own.set(name, one);
    }
    // Every letter chosen (a new text's placeholder as its field opened): chosen whole again, so
    // the next letter takes their place rather than going in behind them.
    const whole = wholeChosen(element, window.getSelection());
    const template = document.createElement("template");
    template.innerHTML = html;
    const rebuilt = (from: Node): Node[] =>
      Array.from(from.childNodes).map((child) => {
        if (!(child instanceof Element)) return child.cloneNode();
        const name = child.getAttribute("data-node");
        const was = name === null ? undefined : own.get(name);
        if (was === undefined) {
          // A look put on part of the words (`data-made`) stands as the page writes it, by the
          // name the canvas gave it; else what the field never held comes in as words.
          const made = child.hasAttribute("data-made");
          const plain = document.createElement(
            child.tagName === "BR" ? "br" : made ? child.tagName.toLowerCase() : "span",
          );
          if (made)
            for (const attribute of Array.from(child.attributes))
              if (attribute.name !== "data-made")
                plain.setAttribute(attribute.name, attribute.value);
          plain.append(...rebuilt(child));
          return plain;
        }
        if (child.hasAttribute("data-kept")) return was;
        const kept = was.cloneNode(false) as Element;
        kept.append(...rebuilt(child));
        return kept;
      });
    element.replaceChildren(...rebuilt(template.content));
    if (whole) window.getSelection()?.selectAllChildren(element);
    else caretTo(element, caret, anchor);
    // Laid while the keys are beside it (a look from the panel): what she chose stays marked.
    if (document.activeElement !== element) markChosen();
    sayTyped(null, true);
    queueMeasure();
  };
  const caretAt = (x: number, y: number): Range | null => {
    const range = document.caretRangeFromPoint?.(x - window.scrollX, y - window.scrollY) ?? null;
    return range !== null && editing?.element.contains(range.startContainer) ? range : null;
  };
  /** Where the press of the canvas's hand put the caret, and what a drag from it chose. */
  let anchor: Range | null = null;
  const pointAt = (phase: "down" | "move", x: number, y: number, count: number, shift: boolean) => {
    const element = editing?.element;
    const selection = window.getSelection();
    if (!element || !selection) return;
    element.focus({ preventScroll: true });
    const range = caretAt(x, y);
    if (phase === "down") {
      if (count >= 3 || range === null) {
        selection.selectAllChildren(element);
        anchor = null;
        return;
      }
      if (shift && selection.rangeCount > 0) {
        selection.extend(range.startContainer, range.startOffset);
        return;
      }
      selection.removeAllRanges();
      selection.addRange(range);
      anchor = range;
      if (count === 2) {
        selection.modify("move", "backward", "word");
        selection.modify("extend", "forward", "word");
        anchor = null;
      }
      return;
    }
    if (anchor === null || range === null) return;
    selection.setBaseAndExtent(
      anchor.startContainer,
      anchor.startOffset,
      range.startContainer,
      range.startOffset,
    );
  };
  const onEditKey = (event: KeyboardEvent) => {
    // Escape and Enter keep what was typed, as in Figma; ⇧Enter breaks the line. Tab ends it as
    // Escape does: a tab is no part of a line, and the keys never go to some button of the app.
    if (
      event.key === "Escape" ||
      (event.key === "Enter" && !event.shiftKey) ||
      (event.key === "Tab" && !event.metaKey && !event.ctrlKey && !event.altKey)
    ) {
      if (event.isComposing) return;
      event.preventDefault();
      sayTyped("key");
      return;
    }
    // ⌘B, ⌘I and ⌘U put a look on what is chosen, as the canvas writes it (never the browser's
    // own markup): said with the holding and the caret as they stand, and the text's own look.
    const looks: Record<string, string> = { KeyB: "bold", KeyI: "italic", KeyU: "underline" };
    const look = looks[event.code];
    if ((event.metaKey || event.ctrlKey) && !event.altKey && !event.shiftKey && look) {
      event.preventDefault();
      if (event.isComposing || !editing) return;
      sayTyped(null);
      const own = getComputedStyle(editing.element);
      post({
        kind: "mark",
        toggle: look,
        base: {
          "font-weight": own.fontWeight,
          "font-style": own.fontStyle,
          "text-decoration-line": own.textDecorationLine,
        },
      });
      return;
    }
    // ⌘K: a link on what is chosen, its card under it, where the chosen words stand on the page.
    if (
      (event.metaKey || event.ctrlKey) &&
      !event.altKey &&
      !event.shiftKey &&
      event.code === "KeyK"
    ) {
      event.preventDefault();
      if (event.isComposing || !editing) return;
      sayTyped(null);
      const range = window.getSelection()?.rangeCount ? window.getSelection()!.getRangeAt(0) : null;
      const box = (range ?? document.createRange()).getBoundingClientRect();
      const field = editing.element.getBoundingClientRect();
      const [x, y, width, height] =
        range === null || (box.width === 0 && box.height === 0)
          ? [field.left, field.top, field.width, field.height]
          : [box.left, box.top, box.width, box.height];
      post({
        kind: "link",
        box: { x: x + window.scrollX, y: y + window.scrollY, width, height },
      });
      return;
    }
    // The canvas's zoom keys zoom the canvas, never the page or the browser; after a look she
    // pressed, so do her ⌘Z and ⇧⌘Z: the look is the canvas's step.
    if (
      (event.metaKey || event.ctrlKey) &&
      ((lookLast && event.code === "KeyZ") ||
        ["=", "+", "-", "0"].includes(event.key) ||
        ["Equal", "Minus", "Digit0", "NumpadAdd", "NumpadSubtract"].includes(event.code))
    ) {
      event.preventDefault();
      post({
        kind: "key",
        key: event.key,
        code:
          event.code ||
          ({ "=": "Equal", "+": "Equal", "-": "Minus", "0": "Digit0" } as Record<string, string>)[
            event.key
          ] ||
          "",
        shift: event.shiftKey,
        alt: event.altKey,
        meta: event.metaKey,
        ctrl: event.ctrlKey,
      });
    }
  };
  // Pasted words come in plain: no markup from elsewhere enters the file this way.
  const onEditPaste = (event: ClipboardEvent) => {
    event.preventDefault();
    const lines = (event.clipboardData?.getData("text/plain") ?? "").split(/\r?\n/u);
    lines.forEach((line, index) => {
      if (index > 0) document.execCommand("insertLineBreak");
      if (line !== "") document.execCommand("insertText", false, line);
    });
  };
  // The browser's own bold, italic and underline (⌘B, ⌘I, ⌘U) make elements the file never keeps:
  // the words would stand bold while written and plain once left.
  const onEditFormat = (event: InputEvent) => {
    if (event.inputType.startsWith("format")) event.preventDefault();
  };
  const onEditInput = () => {
    lookLast = false;
    // Its copies drawn for effect show the same words as they are typed, each in its own look.
    const lines: Node[] = [];
    const walk = (parent: Node) => {
      for (const child of Array.from(parent.childNodes)) {
        if (child.nodeType === Node.TEXT_NODE)
          lines.push(document.createTextNode(child.nodeValue ?? ""));
        else if (child instanceof Element && child.tagName === "BR")
          lines.push(document.createElement("br"));
        else if (child instanceof Element && !isThing(child)) walk(child);
      }
    };
    if (editing?.drawn) {
      editing.drawn.textContent = editing.element.textContent ?? "";
      placeOverWords(editing.drawn, editing.element);
    }
    if (editing && editing.twins.length > 0) walk(editing.element);
    for (const twin of editing?.twins ?? [])
      twin.replaceChildren(...lines.map((line) => line.cloneNode()));
    sayTyped(null);
    queueMeasure();
  };
  // Her right press on the words, let through to them: what she chose and its caret are said, so
  // the canvas takes the presses back.
  document.addEventListener("contextmenu", () => {
    if (editing) sayTyped(null);
  });
  const onEditBlur = () => {
    markChosen();
    sayTyped("left");
  };
  // The keys back from beside the field (its link card, the panel): its words have them again,
  // what she chose chosen again where it was said last.
  window.addEventListener("focus", () => {
    unmarkChosen();
    if (!editing || document.activeElement === editing.element) return;
    editing.element.focus({ preventScroll: true });
    if (saidAt.caret !== undefined) caretTo(editing.element, saidAt.caret, saidAt.anchor);
  });
  /** The field over a drawing's words stands where they stand now, as wide as they are. */
  const placeOverWords = (words: SVGTextElement, field: HTMLElement) => {
    const box = words.getBoundingClientRect();
    const look = getComputedStyle(words);
    const matrix = words.getScreenCTM();
    const scale = matrix ? Math.hypot(matrix.a, matrix.b) : 1;
    const size = (Number.parseFloat(look.fontSize) || 16) * scale;
    const spacing = Number.parseFloat(look.letterSpacing);
    Object.assign(field.style, {
      left: `${box.left + window.scrollX}px`,
      top: `${box.top + window.scrollY}px`,
      minWidth: `${Math.max(box.width, 2)}px`,
      height: `${box.height}px`,
      lineHeight: `${box.height}px`,
      fontFamily: look.fontFamily,
      fontWeight: look.fontWeight,
      fontStyle: look.fontStyle,
      fontSize: `${size}px`,
      letterSpacing: Number.isFinite(spacing) ? `${spacing * scale}px` : "normal",
    });
  };
  /**
   * A field laid over a drawing's words, outside the page's body (whose drawing anew never takes
   * it): the same words in the same face and size, see-through, with a caret in the words' colour.
   */
  const fieldOverWords = (words: SVGTextElement): HTMLElement => {
    const field = document.createElement("div");
    field.setAttribute("data-mate-drawn-words", "");
    field.textContent = words.textContent ?? "";
    const ink = getComputedStyle(words).fill;
    Object.assign(field.style, {
      position: "absolute",
      zIndex: "2147483646",
      margin: "0",
      padding: "0",
      whiteSpace: "pre",
      color: "transparent",
      caretColor: /^(rgb|#|hsl|oklch|color)/u.test(ink) ? ink : "currentColor",
      background: "transparent",
    });
    placeOverWords(words, field);
    document.documentElement.append(field);
    return field;
  };
  /**
   * A field asked for by the design id of its element where this page holds none yet (the change
   * that brings it not drawn here): it waits for it, never opening on what stands at its place,
   * and what is typed meanwhile is kept and typed into it as it opens.
   */
  let waitingField: {
    readonly id: string;
    readonly at: { x: number; y: number } | null;
    readonly twins: ReadonlyArray<string>;
  } | null = null;
  const typedWaiting: string[] = [];
  const ENDS_FIELD = "\u0000end";
  const BACK = "\u0000back";
  document.addEventListener(
    "keydown",
    (event) => {
      if (event.isComposing) return;
      const key =
        event.key === "Escape" || event.key === "Tab" || (event.key === "Enter" && !event.shiftKey)
          ? ENDS_FIELD
          : event.key === "Backspace"
            ? BACK
            : event.key.length === 1 && !event.metaKey && !event.ctrlKey
              ? event.key
              : null;
      if (key === null) return;
      if (waitingField !== null) typedWaiting.push(key);
      // A field open while the page's keys stand elsewhere in it (the frame took the focus after
      // the field opened, on its body): the key is the field's, and the field takes the keys again.
      else if (editing && document.activeElement !== editing.element) {
        editing.element.focus({ preventScroll: true });
        typeKeys([key]);
      } else return;
      event.preventDefault();
      event.stopImmediatePropagation();
    },
    true,
  );
  /** The element of a design id, by its name in this page; none where the page holds none. */
  const nodeOfId = (id: string) =>
    document.querySelector(`[data-node-id="${CSS.escape(id)}"]`)?.getAttribute("data-node") ?? null;
  /** The field that waited opens once its element is here, what was typed meanwhile typed in. */
  const openWaiting = () => {
    if (waitingField === null) return;
    const node = nodeOfId(waitingField.id);
    if (node === null) return;
    const { at, twins } = waitingField;
    waitingField = null;
    editText(node, at, twins);
    typeKeys(typedWaiting.splice(0));
  };
  /** Keys kept for a field (`typedWaiting`, `earlyKeys`), typed into it in their order as it opens. */
  const typeKeys = (keys: ReadonlyArray<string>) => {
    if (!editing) return;
    let words = "";
    const typeIn = () => {
      if (words !== "") document.execCommand("insertText", false, words);
      words = "";
    };
    for (const key of keys) {
      if (key === ENDS_FIELD) {
        typeIn();
        sayTyped("key");
        return;
      }
      if (key === BACK) {
        typeIn();
        document.execCommand("delete");
      } else words += key;
    }
    typeIn();
  };
  /**
   * Keys the canvas took for a text before its field was asked here (a loose text's frame made
   * while they were typed), by the design id of that text: its field takes them as it is asked.
   */
  let earlyKeys: { readonly id: string; readonly keys: string[] } | null = null;
  /**
   * Where keys typed for the text of `id` wait, none where its field is open (they are typed in
   * now): its waiting field's, else kept for when it is asked. Keys for no text go to the field
   * open, or wait with the field waiting.
   */
  const keptFor = (id: string | null): string[] | null => {
    if (id === null) return waitingField !== null ? typedWaiting : null;
    if (editing && editing.element.getAttribute("data-node-id") === id) return null;
    if (waitingField?.id === id) return typedWaiting;
    if (earlyKeys?.id !== id) earlyKeys = { id, keys: [] };
    return earlyKeys.keys;
  };
  /** A field asked for: on the element of `id` where it is given, waiting for it if it is not here. */
  const askField = (
    node: string | null,
    id: string | null,
    at: { x: number; y: number } | null,
    twins: ReadonlyArray<string>,
  ) => {
    waitingField = null;
    typedWaiting.length = 0;
    const early = earlyKeys !== null && earlyKeys.id === id ? earlyKeys.keys : [];
    if (node !== null) earlyKeys = null;
    if (node === null || id === null) {
      editText(node, at, twins);
      if (node !== null) typeKeys(early);
      return;
    }
    const here = nodeOfId(id);
    if (here !== null) {
      editText(here, at, twins);
      typeKeys(early);
      return;
    }
    editText(null, null);
    waitingField = { id, at, twins };
    typedWaiting.push(...early);
  };
  const editText = (
    node: string | null,
    at: { x: number; y: number } | null,
    twins: ReadonlyArray<string> = [],
  ) => {
    lookLast = false;
    if (node === null) {
      unmarkChosen();
      const was = editing;
      if (!was) return;
      editing = null;
      anchor = null;
      const element = was.element;
      element.removeEventListener("keydown", onEditKey);
      element.removeEventListener("paste", onEditPaste);
      element.removeEventListener("input", onEditInput);
      element.removeEventListener("beforeinput", onEditFormat);
      element.removeEventListener("blur", onEditBlur);
      element.removeEventListener("compositionstart", onCompositionStart);
      element.removeEventListener("compositionend", onCompositionEnd);
      document.removeEventListener("selectionchange", onEditSelection);
      composing = false;
      heldTake = null;
      element.removeAttribute("contenteditable");
      element.removeAttribute("spellcheck");
      element.removeAttribute("data-mate-editing");
      if (was.drawn !== null) element.remove();
      for (const thing of Array.from(element.querySelectorAll("[data-mate-kept]"))) {
        thing.removeAttribute("contenteditable");
        thing.removeAttribute("data-mate-kept");
      }
      window.getSelection()?.removeAllRanges();
      for (const orphan of orphans) orphan.parentNode?.removeChild(orphan);
      orphans.clear();
      // What was typed meets the page as it is now: the words the file has, as written.
      if (lastMorph) morph({ ...lastMorph, animate: false, marked: false });
      queueMeasure();
      return;
    }
    const found = elementsOf(node)[0];
    // Words of a drawing are no box a browser writes in: they are written in a field laid over
    // them in their own face and size, with no ink of its own, and the drawing shows what it holds
    // as it is typed.
    const drawn = found instanceof SVGTextElement ? found : null;
    const element =
      drawn !== null ? (editing?.drawn === drawn ? editing.element : fieldOverWords(drawn)) : found;
    if (!(element instanceof HTMLElement)) return;
    // Words a walk is typing in stand whole before the person types.
    finishTyping();
    if (editing?.element !== element) {
      editText(null, null);
      // The writing begins on the page's own words, not on what somebody else is typing over them.
      overHeard.clear();
      editing = {
        element,
        version,
        drawn,
        twins: twins.flatMap((twin) =>
          elementsOf(twin).filter((each): each is HTMLElement => each instanceof HTMLElement),
        ),
      };
      element.setAttribute("data-mate-editing", "");
      element.setAttribute("spellcheck", "false");
      // A thing among the words (an icon, a picture, a component) is one thing: never typed in.
      for (const thing of Array.from(element.querySelectorAll("*")).filter(isThing)) {
        thing.setAttribute("contenteditable", "false");
        thing.setAttribute("data-mate-kept", "");
      }
      element.contentEditable = "true";
      element.addEventListener("keydown", onEditKey);
      element.addEventListener("paste", onEditPaste);
      element.addEventListener("input", onEditInput);
      element.addEventListener("beforeinput", onEditFormat);
      element.addEventListener("blur", onEditBlur);
      element.addEventListener("compositionstart", onCompositionStart);
      element.addEventListener("compositionend", onCompositionEnd);
      document.addEventListener("selectionchange", onEditSelection);
      applyHeard();
    }
    element.focus({ preventScroll: true });
    const selection = window.getSelection();
    const range = at === null ? null : caretAt(at.x, at.y);
    if (selection) {
      selection.removeAllRanges();
      if (range) selection.addRange(range);
      else selection.selectAllChildren(element);
    }
    sayTyped(null);
  };

  // Which empty places stand as spots: every one while a component is dragged over the page, and
  // the selected instances'. A morph draws them hidden again, so it shows them again after.
  let places = { all: false, nodes: new Set<string>() };
  const showPlaces = () => {
    for (const spot of Array.from(document.querySelectorAll("[data-empty-place]"))) {
      const shown = places.all || places.nodes.has(spot.getAttribute("data-node") ?? "");
      spot.toggleAttribute("hidden", !shown);
      spot.toggleAttribute("data-mate-place-shown", shown);
    }
  };

  // ── Questions ──────────────────────────────────────────────────────────────────────────────

  /**
   * A joined shape's part under a point (client pixels), the top one first: its parts are drawn
   * by the outline alone, unseen themselves, so only their geometry says where they are.
   */
  const joinedPartAt = (join: Element, x: number, y: number): Element | null => {
    const parts = [...join.children].filter((part) => !part.hasAttribute("data-joined"));
    for (const part of parts.toReversed()) {
      if (part.hasAttribute("data-join")) {
        const inner = joinedPartAt(part, x, y);
        if (inner) return inner;
        continue;
      }
      const shapes = part instanceof SVGGeometryElement ? [part] : [...part.querySelectorAll("*")];
      for (const shape of shapes) {
        if (!(shape instanceof SVGGeometryElement)) continue;
        const matrix = shape.getScreenCTM();
        if (!matrix) continue;
        const point = new DOMPoint(x, y).matrixTransform(matrix.inverse());
        if (shape.isPointInFill(point) || shape.isPointInStroke(point)) return part;
      }
    }
    return null;
  };

  const hit = (x: number, y: number) => {
    const chain: Array<{
      node: string;
      box: object;
      place?: string;
      variant?: string;
      inner?: { node: string; box: object };
    }> = [];
    // What a hand drags travels under the pointer: the question is what lies beneath it.
    const dragged = [...previewed.keys()];
    const drawn = document
      .elementsFromPoint(x - window.scrollX, y - window.scrollY)
      .find(
        (element) =>
          element !== document.documentElement &&
          !dragged.some((carried) => carried.contains(element)),
      );
    const join = drawn?.hasAttribute("data-joined") ? drawn.parentElement : null;
    const top = (join && joinedPartAt(join, x - window.scrollX, y - window.scrollY)) ?? drawn;
    let current = top ? top.closest("[data-node]") : null;
    // An empty place shown as a spot answers for its instance, with its own name and box.
    const place = top?.getAttribute("data-empty-place");
    if (top && place !== null && place !== undefined && current === top) {
      const node = top.getAttribute("data-node")!;
      const box = boxOf([top]);
      if (box) chain.unshift({ node, box, place });
      current = top.parentElement ? top.parentElement.closest("[data-node]") : null;
    }
    while (current && current !== document.body) {
      const node = current.getAttribute("data-node")!;
      if (chain[0]?.node !== node) {
        const box = boxOf(outerElementsOf(node));
        if (box) chain.unshift({ node, box });
      }
      current = current.parentElement ? current.parentElement.closest("[data-node]") : null;
    }
    // In a component's card, another variant drawn beside its own: a press there chooses it.
    // Inside an instance, the element of the component under the point: its node in the component.
    const inner = top?.closest("[data-part-node]");
    const deepestNow = chain.at(-1);
    if (inner && deepestNow && inner.getAttribute("data-node") === deepestNow.node) {
      const box = boxOf([inner]);
      if (box) deepestNow.inner = { node: inner.getAttribute("data-part-node") ?? "", box };
    }
    const holder = top?.closest("[data-card-variant]");
    const variant = holder?.getAttribute("data-card-variant");
    if (holder && variant !== null && variant !== undefined) {
      // Its insides are no elements of the file: it answers for the card, with its own box.
      const deepest = chain.at(-1);
      const box = boxOf([holder]);
      if (deepest) deepest.variant = variant;
      else if (box)
        chain.push({ node: document.body.getAttribute("data-node") ?? "", box, variant });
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

  // A colour as the screen paints it, whatever its notation (oklch, a variable's value): one pixel.
  const pixel = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgbaOf = (colour: string): [number, number, number, number] | null => {
    if (!pixel) return null;
    pixel.clearRect(0, 0, 1, 1);
    pixel.fillStyle = "#000";
    pixel.fillStyle = colour;
    pixel.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = pixel.getImageData(0, 0, 1, 1).data;
    return [r!, g!, b!, a! / 255];
  };
  /**
   * The one colour behind an element's words: its own ground or its nearest ancestor's that
   * paints one, a see-through one laid over the next one down, to the page's own; null where a
   * picture or a gradient stands in between.
   */
  const groundOf = (element: Element): string | null => {
    const layers: Array<[number, number, number, number]> = [];
    for (let at: Element | null = element; at; at = at.parentElement) {
      const style = getComputedStyle(at);
      if (style.backgroundImage !== "none") return null;
      const colour = rgbaOf(style.backgroundColor);
      if (!colour || colour[3] === 0) continue;
      layers.push(colour);
      if (colour[3] >= 1) break;
    }
    // Under every see-through ground, the page's own (white where nothing paints).
    let [r, g, b] = [255, 255, 255];
    for (const [lr, lg, lb, la] of layers.toReversed()) {
      r = lr * la + r * (1 - la);
      g = lg * la + g * (1 - la);
      b = lb * la + b * (1 - la);
    }
    return `rgb(${Math.round(r)}, ${Math.round(g)}, ${Math.round(b)})`;
  };

  // A look is the page's own: words hidden under the canvas's editor are read as they show.
  /**
   * An element's box as the page lays it out: its offsets up to the page, so what only moves it
   * to be seen (a translate, a transform, a drag's room among its siblings) is left out.
   */
  const laidBoxOf = (element: Element) => {
    if (!(element instanceof HTMLElement)) return boxOf([element]);
    let x = 0;
    let y = 0;
    for (let at: HTMLElement | null = element; at;) {
      const parent: Element | null = at.offsetParent;
      x += at.offsetLeft + (parent instanceof HTMLElement ? parent.clientLeft : 0);
      y += at.offsetTop + (parent instanceof HTMLElement ? parent.clientTop : 0);
      at = parent instanceof HTMLElement ? parent : null;
    }
    return { x, y, width: element.offsetWidth, height: element.offsetHeight };
  };
  const looks = (nodes: string[], laid = false, brief = false) => {
    const named = nodes.length > 1 ? elementsByName() : undefined;
    return nodes.flatMap((node) => {
      const elements = outerElementsOf(node, named);
      const element = elements[0];
      const shown = laid && element ? laidBoxOf(element) : boxOf(elements);
      if (!element || !shown) return [];
      if (brief) {
        const off = carriedBy(element);
        return [
          {
            node,
            box: off ? { ...shown, x: shown.x - off[0], y: shown.y - off[1] } : shown,
            parentLayout: layoutOf(element === document.body ? null : element.parentElement),
            position: getComputedStyle(element).position,
            style: {},
            declared: {},
            ground: null,
            parent: null,
          },
        ];
      }
      // Where it stands as written: somebody else's drag only shows it elsewhere.
      const off = carriedBy(element);
      const box = off ? { ...shown, x: shown.x - off[0], y: shown.y - off[1] } : shown;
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
          ground: groundOf(element),
          parent:
            parentElement && parentStyle && parentBox
              ? {
                  box: parentBox,
                  display: parentStyle.display,
                  flexDirection: parentStyle.flexDirection,
                  alignItems: parentStyle.alignItems,
                  position: parentStyle.position,
                  filter: parentStyle.filter,
                }
              : null,
        },
      ];
    });
  };

  // ── Stills ─────────────────────────────────────────────────────────────────────────────────
  // The page draws a picture of itself for the canvas, which shows every page not alive as one.
  // HTML-in-Canvas draws only a canvas's own children, and moving the page in would change it
  // (its root, its body's children, what scripts find): so a copy of the page is drawn, inside a
  // closed shadow root under the root, out of sight for one frame. The page itself is never
  // touched; its scripts and selectors cannot reach the copy, which inherits the page's own
  // values (the root's variables, its fonts, its viewport), so it lays out as the page does.

  /** What HTML-in-Canvas adds, where the browser has it (Chrome and Edge 157 and later). */
  type DrawingCanvas = HTMLCanvasElement & {
    onpaint: (() => void) | null;
    requestPaint: () => void;
  };
  type DrawingContext = CanvasRenderingContext2D & {
    drawElementImage: (element: Element, x: number, y: number) => void;
  };
  const drawsItself =
    "drawElementImage" in CanvasRenderingContext2D.prototype &&
    "requestPaint" in HTMLCanvasElement.prototype;
  /** The largest side and area a browser's canvas holds (Chrome's and Safari's lower bounds). */
  const STILL_SIDE = 16_384;
  const STILL_AREA = 268_000_000;
  /** The longest a still waits for the page to stand (its fonts, its easing) and to be drawn. */
  const STILL_WAIT_MS = 2500;
  /** A canvas is seen moving by its pixels at this grain, two looks this far apart, so many at most. */
  const CANVAS_GRAIN = 16;
  const CANVAS_LOOKS_APART_MS = 400;
  const CANVASES_LOOKED_AT = 8;

  const until = (ready: () => boolean, longest: number) =>
    new Promise<void>((resolve) => {
      if (ready()) return resolve();
      const began = performance.now();
      const look = () => {
        if (ready() || performance.now() - began > longest) resolve();
        else setTimeout(look, 30);
      };
      look();
    });

  /** The filter primitives that paint a colour of their own, and its property. */
  const FILTER_COLOURS: Readonly<Record<string, string>> = {
    feFlood: "flood-color",
    feDropShadow: "flood-color",
    feDiffuseLighting: "lighting-color",
    feSpecularLighting: "lighting-color",
  };

  /**
   * The copy's live parts as the page shows them now: a canvas's pixels (a shader, a script's
   * drawing), a video's frame, what is typed in a field, a shadow root's own content, how far an
   * element is scrolled. Element by element, since a copy keeps the page's order.
   */
  const carryOver = (original: Element | ShadowRoot, copy: Element | ShadowRoot) => {
    const scrolled: Array<[Element, number, number]> = [];
    const pairs = new Map<Element, Element>();
    const originals = Array.from(original.querySelectorAll("*"));
    const copies = Array.from(copy.querySelectorAll("*"));
    if (original instanceof Element && copy instanceof Element) {
      originals.unshift(original);
      copies.unshift(copy);
    }
    originals.forEach((from, index) => {
      const into = copies[index];
      if (!into || into.localName !== from.localName) return;
      pairs.set(from, into);
      if (from.scrollTop !== 0 || from.scrollLeft !== 0)
        scrolled.push([into, from.scrollTop, from.scrollLeft]);
      if (from instanceof HTMLCanvasElement && into instanceof HTMLCanvasElement) {
        into.width = from.width;
        into.height = from.height;
        if (from.width > 0 && from.height > 0) into.getContext("2d")?.drawImage(from, 0, 0);
      } else if (from instanceof HTMLVideoElement && from.getAttribute("poster")) {
        // A video stands at its poster in a page's picture, never at whichever frame it played to,
        // nor grey before it loaded: the poster as a picture in its place, with its look.
        const poster = document.createElement("img");
        for (const attribute of Array.from(from.attributes)) {
          if (
            !/^(?:src|poster|autoplay|muted|loop|playsinline|controls|preload)$/u.test(
              attribute.name,
            )
          )
            poster.setAttribute(attribute.name, attribute.value);
        }
        poster.setAttribute("src", from.getAttribute("poster")!);
        const fit = getComputedStyle(from).objectFit;
        poster.style.objectFit = fit === "fill" ? "contain" : fit;
        into.replaceWith(poster);
        pairs.set(from, poster);
      } else if (from instanceof HTMLVideoElement && from.videoWidth > 0) {
        // A video with no poster stands at the frame it shows, as a canvas in its place.
        const frame = document.createElement("canvas");
        for (const attribute of Array.from(from.attributes))
          frame.setAttribute(attribute.name, attribute.value);
        frame.width = from.videoWidth;
        frame.height = from.videoHeight;
        const fit = getComputedStyle(from).objectFit;
        frame.style.objectFit = fit === "fill" ? "contain" : fit;
        frame.getContext("2d")?.drawImage(from, 0, 0);
        into.replaceWith(frame);
        pairs.set(from, frame);
      } else if (from instanceof HTMLInputElement && into instanceof HTMLInputElement) {
        into.value = from.value;
        into.checked = from.checked;
      } else if (from instanceof HTMLTextAreaElement && into instanceof HTMLTextAreaElement) {
        into.value = from.value;
      } else if (from instanceof HTMLSelectElement && into instanceof HTMLSelectElement) {
        into.selectedIndex = from.selectedIndex;
      } else if (from instanceof HTMLImageElement) {
        // Drawn now, as the page has it: never put off as out of sight.
        into.removeAttribute("loading");
      } else if (FILTER_COLOURS[from.localName] && into instanceof SVGElement) {
        // A filter's own colour as the page resolves it: drawn into a canvas, a `currentColor`
        // there is black (Chrome 159), whatever the words' colour (Riso's grain).
        const property = FILTER_COLOURS[from.localName]!;
        into.style.setProperty(property, getComputedStyle(from).getPropertyValue(property));
      }
      const shadow = from.shadowRoot;
      if (shadow && !into.shadowRoot) {
        try {
          const inside = into.attachShadow({ mode: "open" });
          for (const child of Array.from(shadow.childNodes)) inside.append(child.cloneNode(true));
          const deeper = carryOver(shadow, inside);
          scrolled.push(...deeper.scrolled);
          for (const [a, b] of deeper.pairs) pairs.set(a, b);
        } catch {
          // An element that cannot hold a shadow root draws without its content.
        }
      }
    });
    return { scrolled, pairs };
  };

  /**
   * The page's motion at this moment on the copy: each animation stands where the page's stands.
   * A copy starts its own CSS animations anew, and has none of the page's scripted ones or of its
   * easing under way.
   */
  const holdMotion = (pairs: ReadonlyMap<Element, Element>) => {
    const copied = new Set<Animation>();
    for (const animation of document.getAnimations()) {
      const effect = animation.effect as KeyframeEffect | null;
      const target = effect?.target ? pairs.get(effect.target) : undefined;
      if (!effect || !target) continue;
      const time = animation.currentTime;
      const name = (animation as CSSAnimation).animationName;
      const twin =
        name === undefined
          ? undefined
          : target
              .getAnimations()
              .find(
                (each) =>
                  !copied.has(each) &&
                  (each as CSSAnimation).animationName === name &&
                  (each.effect as KeyframeEffect | null)?.pseudoElement === effect.pseudoElement,
              );
      const held =
        twin ??
        (target as HTMLElement).animate(effect.getKeyframes(), {
          ...effect.getTiming(),
          ...(effect.pseudoElement ? { pseudoElement: effect.pseudoElement } : {}),
        } as KeyframeAnimationOptions);
      copied.add(held);
      held.pause();
      if (time !== null) held.currentTime = time;
    }
  };

  // A picture from another origin (the Mate's own address is one, to a sandboxed page) is left
  // out of a canvas's drawing unless it can be read. Each is read once, as the browser's cache has
  // it (the Mate answers any origin), and the copy draws a blob of the frame's own; the page
  // itself keeps its addresses. One that cannot be read leaves its place to the ground under it,
  // and the still says it is not whole.

  /** Each address read once: a blob of the frame's own, or null where it cannot be read. */
  const readable = new Map<string, Promise<string | null>>();
  const readableOf = (address: string): Promise<string | null> => {
    if (/^(?:data|blob):/u.test(address)) return Promise.resolve(address);
    let known = readable.get(address);
    if (!known) {
      known = fetch(address, { mode: "cors", credentials: "omit" })
        .then((response) => (response.ok ? response.blob() : null))
        .then(
          (blob) => (blob ? URL.createObjectURL(blob) : null),
          () => null,
        );
      readable.set(address, known);
    }
    return known;
  };
  /** A see-through pixel: an unreadable picture's place shows the ground under it. */
  const NOTHING = "data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7";
  const CSS_URL = /url\(\s*(['"]?)([^'")]+)\1\s*\)/gu;
  const absolute = (address: string) => {
    try {
      return new URL(address, document.baseURI).href;
    } catch {
      return null;
    }
  };
  /**
   * The design's own pictures as the app read them (`ToFrame.still`'s `pictures`): a frame of no
   * origin has no cache, so a read of its own would go over the network again for every frame.
   */
  const handed = new Map<string, { readonly revision: string; readonly blob: string }>();
  const hand = (pictures: unknown) => {
    if (!Array.isArray(pictures)) return;
    for (const picture of pictures as ReadonlyArray<Record<string, unknown>>) {
      const { revision, blob } = picture;
      const address = typeof picture.address === "string" ? absolute(picture.address) : null;
      if (address === null || typeof revision !== "string" || !(blob instanceof Blob)) continue;
      const known = handed.get(address);
      if (known?.revision === revision) continue;
      if (known) URL.revokeObjectURL(known.blob);
      const url = URL.createObjectURL(blob);
      handed.set(address, { revision, blob: url });
      readable.set(address, Promise.resolve(url));
    }
  };
  /**
   * An unquoted address as CSS reads it: Tailwind writes an arbitrary class's address with its
   * escapes (`Jzq\_jmf`, a signature's underscore), which an address read as written turns into
   * another (`\` is `/` to a URL), a picture of none.
   */
  const unescaped = (address: string) =>
    address.replace(/\\(?:([0-9a-f]{1,6})\s?|(.))/giu, (_, hex?: string, char?: string) =>
      hex === undefined
        ? (char ?? "")
        : String.fromCodePoint(Math.min(Number.parseInt(hex, 16) || 0xfffd, 0x10ffff)),
    );
  /** A sheet's or a style's addresses, a font's face and an import left as they are. */
  const cssAddresses = (css: string, into: Set<string>) => {
    const outside = css.replace(/@font-face\s*\{[^}]*\}|@import[^;]*;/gu, "");
    for (const found of outside.matchAll(CSS_URL)) {
      const address = absolute(unescaped(found[2]!));
      if (address && !/^(?:data|blob):/u.test(address)) into.add(address);
    }
  };
  /**
   * Every picture a page names, by its address: its pictures, posters and an SVG's images, and
   * what its styles, style attributes and classes (`bg-[url(…)]`, `\_` as Tailwind reads it) load.
   */
  const picturesIn = (root: ParentNode, css: string) => {
    const addresses = new Set<string>();
    const add = (address: string | null) => {
      const full = address === null ? null : absolute(address);
      if (full && !/^(?:data|blob):/u.test(full)) addresses.add(full);
    };
    for (const image of root.querySelectorAll("img[src]")) add(image.getAttribute("src"));
    for (const video of root.querySelectorAll("video[poster]")) add(video.getAttribute("poster"));
    for (const image of root.querySelectorAll("image"))
      add(image.getAttribute("href") ?? image.getAttribute("xlink:href"));
    for (const element of root.querySelectorAll("[style]"))
      cssAddresses(element.getAttribute("style") ?? "", addresses);
    for (const sheet of root.querySelectorAll("style"))
      cssAddresses(sheet.textContent ?? "", addresses);
    for (const element of root.querySelectorAll('[class*="url("]'))
      for (const found of (element.getAttribute("class") ?? "").matchAll(CSS_URL))
        add(found[2]!.replaceAll("\\_", "_"));
    cssAddresses(css, addresses);
    return addresses;
  };
  const cssWith = (css: string, as: ReadonlyMap<string, string | null>) =>
    css.replace(
      /@font-face\s*\{[^}]*\}|@import[^;]*;|url\(\s*(['"]?)([^'")]+)\1\s*\)/gu,
      (whole, _q, address?: string) => {
        if (address === undefined) return whole;
        const full = absolute(unescaped(address));
        if (full === null || !as.has(full)) return whole;
        const blob = as.get(full);
        return blob ? `url("${blob}")` : "none";
      },
    );

  /**
   * The copy drawing only what it can read: its pictures, grounds, an SVG's images and a video's
   * poster as blobs of the frame's own. False when something could not be read.
   */
  const readableCopy = async (copy: HTMLElement, pairs: ReadonlyMap<Element, Element>) => {
    const addresses = new Set<string>();
    const pictures: Array<[HTMLImageElement, string]> = [];
    for (const [from, into] of pairs) {
      if (from instanceof HTMLImageElement && into instanceof HTMLImageElement) {
        const address = from.currentSrc || from.src;
        if (address && !/^(?:data|blob):/u.test(address)) {
          pictures.push([into, address]);
          addresses.add(address);
        }
      } else if (from instanceof HTMLVideoElement && into instanceof HTMLImageElement) {
        // A video standing at its poster: the poster read as any other picture.
        const address = absolute(from.getAttribute("poster") ?? "");
        if (address && !/^(?:data|blob):/u.test(address)) {
          pictures.push([into, address]);
          addresses.add(address);
        }
      }
    }
    const svgImages = Array.from(copy.querySelectorAll("image"));
    for (const image of svgImages) {
      const address = absolute(
        image.getAttribute("href") ?? image.getAttribute("xlink:href") ?? "",
      );
      if (address && !/^(?:data|blob):/u.test(address)) addresses.add(address);
    }
    const posters = Array.from(copy.querySelectorAll("video[poster]"));
    for (const video of posters) {
      const address = absolute(video.getAttribute("poster") ?? "");
      if (address && !/^(?:data|blob):/u.test(address)) addresses.add(address);
    }
    const styled = Array.from(copy.querySelectorAll("[style]"));
    for (const element of [copy, ...styled])
      cssAddresses(element.getAttribute("style") ?? "", addresses);
    const sheets = Array.from(copy.querySelectorAll("style"));
    for (const sheet of sheets) cssAddresses(sheet.textContent ?? "", addresses);
    if (addresses.size === 0) return true;
    const read = new Map<string, string | null>();
    await Promise.race([
      Promise.all(
        [...addresses].map(async (address) => read.set(address, await readableOf(address))),
      ),
      new Promise((done) => setTimeout(done, STILL_WAIT_MS)),
    ]);
    for (const address of addresses) if (!read.has(address)) read.set(address, null);
    for (const [into, address] of pictures) {
      into.removeAttribute("srcset");
      into.removeAttribute("sizes");
      into.src = read.get(address) ?? NOTHING;
      // Its picture element's sources would choose another address again.
      if (into.parentElement?.localName === "picture")
        for (const source of Array.from(into.parentElement.querySelectorAll("source")))
          source.remove();
    }
    for (const image of svgImages) {
      const address = absolute(
        image.getAttribute("href") ?? image.getAttribute("xlink:href") ?? "",
      );
      if (!address || !read.has(address)) continue;
      const blob = read.get(address);
      image.removeAttribute("xlink:href");
      if (blob) image.setAttribute("href", blob);
      else image.removeAttribute("href");
    }
    for (const video of posters) {
      const address = absolute(video.getAttribute("poster") ?? "");
      if (!address || !read.has(address)) continue;
      const blob = read.get(address);
      if (blob) video.setAttribute("poster", blob);
      else video.removeAttribute("poster");
    }
    for (const element of [copy, ...styled]) {
      const style = element.getAttribute("style");
      if (style && style.includes("url(")) element.setAttribute("style", cssWith(style, read));
    }
    for (const sheet of sheets) {
      const css = sheet.textContent ?? "";
      if (css.includes("url(")) sheet.textContent = cssWith(css, read);
    }
    // In before the copy is drawn: a picture still decoding would be drawn missing.
    const blobs = [...read.values()].filter((blob): blob is string => blob !== null);
    await Promise.race([
      Promise.allSettled([
        ...pictures.map(([into]) => into.decode()),
        ...blobs.map((blob) => {
          const picture = new Image();
          picture.src = blob;
          return picture.decode();
        }),
      ]),
      new Promise((done) => setTimeout(done, STILL_WAIT_MS)),
    ]);
    return [...read.values()].every((blob) => blob !== null);
  };

  /**
   * Where the copy is drawn: a closed shadow root on an element of the runtime's own under the
   * root, put there once as the page loads, like the runtime's style: drawing a still then
   * changes nothing a page's observer, selector or query can see. Fixed where the window is and
   * as large, so what the page fixes to its window lies where it does; seen by nobody (it is
   * drawn all the same), pressed by nobody, sized by nothing it holds.
   */
  let stillShadow: ShadowRoot | null = null;
  const stillRoot = () => {
    if (stillShadow) return stillShadow;
    const host = document.createElement("div");
    host.setAttribute("aria-hidden", "true");
    host.setAttribute("data-mate-still", "");
    host.setAttribute(
      "style",
      "position:fixed!important;left:0!important;top:0!important;width:100vw!important;height:100vh!important;opacity:0!important;pointer-events:none!important;contain:strict!important;z-index:-2147483647!important;display:block!important",
    );
    stillShadow = host.attachShadow({ mode: "closed" });
    document.documentElement.append(host);
    return stillShadow;
  };

  /**
   * The page as a picture `width` px wide, drawn by the browser itself; null where this browser
   * cannot (the canvas then draws it the export's way) or the page did not draw in time.
   */
  const drawStill = async (
    width: number,
    frame?: { width: number; height: number },
    piece?: { x: number; y: number; width: number; height: number; scale: number },
  ) => {
    if (!drawsItself) return null;
    // Its picture is of the page as it stands once it has run in.
    await runInDone;
    if (frame) {
      const stands = (now: number, given: number) => Math.abs(now - given) < 1;
      await until(
        () => stands(innerWidth, frame.width) && stands(innerHeight, frame.height),
        STILL_WAIT_MS,
      );
      // At another width it would be another page: a phone's words on a desktop's picture.
      if (!stands(innerWidth, frame.width)) return null;
    }
    const root = document.documentElement;
    // What stands: its fonts in, its words shown, a change's easing ended. What moves for ever
    // (a loop, a shader) is drawn as it is at that moment.
    await until(() => !root.hasAttribute("data-mate-fonts-wait"), STILL_WAIT_MS);
    // A face that never answers holds no picture up: one taken without it stands for now.
    await Promise.race([
      document.fonts.ready,
      new Promise((done) => setTimeout(done, STILL_WAIT_MS)),
    ]);
    const easing = document
      .getAnimations()
      .filter((animation) => {
        const timing = animation.effect?.getComputedTiming();
        return animation.playState === "running" && timing?.endTime !== Infinity;
      })
      .map((animation) => animation.finished);
    // Its pictures in: one still loading would be drawn missing.
    await Promise.race([
      Promise.allSettled([...easing, ...Array.from(document.images, (image) => image.decode())]),
      new Promise((done) => setTimeout(done, STILL_WAIT_MS)),
    ]);
    // What it holds, as `measure` says it. A frame not yet as tall (an unseen one, before the
    // canvas knew the height) is drawn whole all the same, the copy as tall as what it holds:
    // the page is never laid out a second time at a new height for its picture.
    const holds = laidHeight();
    // Taken with every face its words are set in and every picture it shows in: only such a
    // picture, and the height it holds then, is the page's to keep. One taken sooner may stand
    // for now.
    const settled =
      !Array.from(importsComing).some((style) => style.isConnected) &&
      !root.hasAttribute("data-mate-fonts-wait") &&
      wordsFacesIn() &&
      Array.from(document.images).every((image) => image.complete);
    // A screen that names its height stands exactly that tall, what it holds cut there.
    const named = /\bheight\s*=\s*\d/u.test(
      document.querySelector('meta[name="viewport"]')?.getAttribute("content") ?? "",
    );
    const page = {
      width: root.clientWidth || innerWidth,
      height: named ? innerHeight : Math.max(innerHeight, holds),
    };
    const scale = Math.min(
      width / page.width,
      STILL_SIDE / page.width,
      STILL_SIDE / page.height,
      Math.sqrt(STILL_AREA / (page.width * page.height)),
    );
    const shadow = stillRoot();
    const canvas = document.createElement("canvas") as DrawingCanvas;
    canvas.setAttribute("layoutsubtree", "");
    canvas.setAttribute("content", "drawable");
    // A piece (`ToFrame.still`) is drawn at its own scale: only its pixels are made.
    canvas.width = Math.max(1, Math.round(piece ? piece.width * piece.scale : page.width * scale));
    canvas.height = Math.max(
      1,
      Math.round(piece ? piece.height * piece.scale : page.height * scale),
    );
    canvas.style.cssText = `display:block;width:${page.width}px;height:${page.height}px`;
    const shown = version;
    const copy = root.cloneNode(true) as HTMLElement;
    copy.setAttribute("drawable", "");
    // A picture is of the page itself: a frame's calm named blocks are the live page's alone.
    copy.removeAttribute("data-mate-frames");
    // The root's ground covers the window: the copy's, being no root, covers its own box, the window's.
    const rootLook = getComputedStyle(root);
    copy.style.setProperty("background", rootLook.background);
    copy.style.setProperty("display", "block");
    copy.style.setProperty("width", `${page.width}px`);
    copy.style.setProperty("height", `${page.height}px`);
    copy.style.setProperty("overflow", "hidden");
    const { scrolled, pairs } = carryOver(root, copy);
    // After the copy's parts are paired with the page's, element by element.
    for (const gone of Array.from(
      copy.querySelectorAll('script, style[type="text/tailwindcss"], [data-mate-still]'),
    ))
      gone.remove();
    // The copy's root is no `:root`: what the page says of its own (a design system's rules, all
    // under `@scope (:root)`) is said of the copied one too, weighing the same.
    for (const sheet of Array.from(copy.querySelectorAll("style"))) {
      const css = sheet.textContent ?? "";
      if (css.includes(":root"))
        sheet.textContent = css.replace(/:root(?![\w-])/gu, ":is(:root, html)");
    }
    const whole = await readableCopy(copy, pairs);
    canvas.append(copy);
    shadow.append(canvas);
    try {
      // A sheet the copy loads again (a link, an import) is in before the copy is drawn.
      const sheets = Array.from(shadow.querySelectorAll('link[rel="stylesheet"], style')).filter(
        (sheet) => sheet.localName === "link" || /@import/u.test(sheet.textContent ?? ""),
      );
      await Promise.race([
        Promise.allSettled(
          sheets.map(
            (sheet) =>
              new Promise((done) => {
                sheet.addEventListener("load", done, { once: true });
                sheet.addEventListener("error", done, { once: true });
              }),
          ),
        ),
        new Promise((done) => setTimeout(done, STILL_WAIT_MS)),
      ]);
      void copy.offsetHeight;
      for (const [element, top, left] of scrolled) {
        element.scrollTop = top;
        element.scrollLeft = left;
      }
      holdMotion(pairs);
      return await new Promise<{
        bitmap: ImageBitmap;
        page: typeof page;
        holds: number;
        version: number;
        whole: boolean;
        settled: boolean;
      } | null>((resolve) => {
        const limit = setTimeout(() => resolve(null), STILL_WAIT_MS);
        canvas.onpaint = () => {
          canvas.onpaint = null;
          clearTimeout(limit);
          const context = canvas.getContext("2d") as DrawingContext | null;
          if (!context) return resolve(null);
          try {
            // The canvas's pixels per CSS px, on each side, are its scale: the element is drawn in
            // at that grain, under the context's transform (a piece's place and scale).
            if (piece)
              context.setTransform(
                (piece.scale * page.width) / canvas.width,
                0,
                0,
                (piece.scale * page.height) / canvas.height,
                -piece.x * piece.scale,
                -piece.y * piece.scale,
              );
            context.drawElementImage(copy, 0, 0);
          } catch {
            return resolve(null);
          }
          createImageBitmap(canvas).then(
            (bitmap) => resolve({ bitmap, page, holds, version: shown, whole, settled }),
            () => resolve(null),
          );
        };
        canvas.requestPaint();
      });
    } finally {
      canvas.remove();
      // Its pixels go now, not when the collector comes: the picture taken of it is its own.
      canvas.width = 0;
      canvas.height = 0;
    }
  };

  /** One still at a time: the next waits for the last to be drawn and taken away. */
  let stills: Promise<unknown> = Promise.resolve();
  const sayStill = (
    id: unknown,
    width: number,
    frame?: { width: number; height: number },
    piece?: Parameters<typeof drawStill>[2],
  ) => {
    stills = stills.then(async () => {
      // Undrawn, it says so with no picture: the canvas then draws it the export's way.
      let drawn: Awaited<ReturnType<typeof drawStill>> = null;
      try {
        drawn = await drawStill(width, frame, piece);
      } catch {
        drawn = null;
      }
      const message = {
        kind: "still",
        id,
        version: drawn?.version ?? version,
        bitmap: drawn?.bitmap ?? null,
        page: drawn?.page ?? null,
        holds: drawn?.holds ?? null,
        whole: drawn?.whole ?? true,
        settled: drawn?.settled ?? false,
      };
      window.parent.postMessage({ protocol, message }, "*", drawn ? [drawn.bitmap] : []);
    });
  };

  // ── Wiring ─────────────────────────────────────────────────────────────────────────────────

  window.addEventListener("message", (event) => {
    if (event.source !== window.parent) return;
    const data = event.data as { protocol?: unknown; message?: Record<string, unknown> } | null;
    if (!data || data.protocol !== protocol || !data.message) return;
    const message = data.message;
    switch (message.kind) {
      case "morph":
        // Held, each write still shows, drawn without easing.
        if (asleep) morphWhenFonts({ ...(message as unknown as MorphMessage), animate: false });
        // A press's look just set is painted first; its page, which holds the same values, comes
        // in after that paint.
        else if (pressedPainting) pressedPage = message as unknown as MorphMessage;
        else morphWhenFonts(message as unknown as MorphMessage);
        break;
      case "hit":
        post({ kind: "hit", id: message.id, chain: hit(message.x as number, message.y as number) });
        break;
      case "watch":
        watched = (message.nodes as string[]).slice(0, 400);
        lastBoxes = "";
        watchSizes();
        queueMeasure();
        if (landing) {
          landing = false;
          measure();
          post({ kind: "landed" });
        }
        break;
      case "styles": {
        // A value still easing in from the last change reads as neither: the looks are read once
        // what the change set stands (a radius typed as 4 read 5.8 mid-way, and stayed so).
        const nodes = message.nodes as string[];
        // Laid out, nothing that eases changes the answer: it is given at once.
        if (message.laid === true) {
          post({
            kind: "styles",
            id: message.id,
            looks: looks(nodes, true, message.brief === true),
          });
          break;
        }
        const named = nodes.length > 1 ? elementsByName() : undefined;
        const easing = nodes
          .flatMap((node) => elementsOf(node, named))
          .flatMap((element) => element.getAnimations())
          .map((animation) => animation.finished);
        const answer = () =>
          post({
            kind: "styles",
            id: message.id,
            looks: looks(nodes, false, message.brief === true),
          });
        if (easing.length === 0) answer();
        else
          void Promise.race([
            Promise.allSettled(easing),
            new Promise((done) => setTimeout(done, 900)),
          ]).then(answer);
        break;
      }
      case "pressed":
        if (!pressedPainting) {
          pressedPainting = true;
          requestAnimationFrame(() =>
            setTimeout(() => {
              pressedPainting = false;
              const page = pressedPage;
              pressedPage = null;
              if (page) morphWhenFonts(page);
            }),
          );
        }
        // Shown now, before the page's own round (its classes, Tailwind's rules for them, the
        // layout): the page that holds these values takes the inline look away as it comes.
        for (const [node, set] of Object.entries(
          message.looks as Record<string, Record<string, string | null>>,
        ))
          for (const element of outerElementsOf(node))
            for (const [name, value] of Object.entries(set))
              (element as HTMLElement).style.setProperty(name, value ?? "", "important");
        // Its outline and handles come along in the same frame: its box is said as it paints.
        queueMeasure();
        break;
      case "preview":
        // Let go into a change: held no more, shown until the page that holds it comes.
        if (message.keep === true) {
          lastPreview = null;
          break;
        }
        preview(
          message.nodes as string[],
          message.set as Record<string, string | null>,
          message.copy === true,
          message.lift === true,
        );
        if (message.attributes) {
          previewAttributes(message.attributes as Record<string, Record<string, string>>);
        }
        break;
      case "arrange":
        arrange(message.moves as Record<string, readonly [number, number]>);
        break;
      case "carried": {
        const who = String(message.who);
        const moves = message.moves as Record<string, readonly [number, number]>;
        const looks = (message.looks ?? {}) as Record<string, Record<string, string | null>>;
        const was = carried.get(who);
        if (Object.keys(moves).length === 0 && Object.keys(looks).length === 0) carried.delete(who);
        else {
          const entry = {
            moves,
            looks,
            landing: typeof message.landing === "number",
            // A new hold of theirs measures afresh.
            from: was && !was.landing ? was.from : new Map<string, readonly [number, number]>(),
          };
          carried.set(who, entry);
          // Let go, it waits for the page that holds it a while at most: its step may never come.
          if (typeof message.landing === "number")
            setTimeout(() => {
              if (carried.get(who) !== entry) return;
              carried.delete(who);
              applyCarried();
            }, message.landing);
        }
        // Broken off: what their hand showed goes back calmly to what the page says.
        const easing =
          message.ease === true && was
            ? Object.entries(was.looks).flatMap(([node, set]) =>
                outermostOf(node)
                  .filter((element) => carriedStyle.has(element))
                  .map((element) => {
                    const shown = getComputedStyle(element);
                    return {
                      element,
                      from: Object.fromEntries(
                        Object.keys(set).map((name) => [name, shown.getPropertyValue(name)]),
                      ),
                    };
                  }),
              )
            : [];
        applyCarried();
        for (const { element, from } of easing) {
          if (carriedStyle.has(element)) continue;
          const now = getComputedStyle(element);
          element.animate(
            Object.fromEntries(
              Object.entries(from).map(([name, value]) => [
                name.replace(/-([a-z])/gu, (_, letter: string) => letter.toUpperCase()),
                [value, now.getPropertyValue(name)],
              ]),
            ),
            { duration: LOOK_BACK_MS, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" },
          );
        }
        break;
      }
      case "heard": {
        const line = String(message.line);
        overHeard.clear();
        if (typeof message.node === "string" && typeof message.words === "string")
          heard.set(line, { node: message.node, words: message.words });
        else heard.delete(line);
        applyHeard();
        break;
      }
      case "places":
        places = { all: message.all === true, nodes: new Set(message.nodes as string[]) };
        showPlaces();
        queueMeasure();
        break;
      case "text-edit": {
        const at = message.at as { x?: unknown; y?: unknown } | undefined;
        askField(
          message.node as string | null,
          typeof message.id === "string" ? message.id : null,
          at && typeof at.x === "number" && typeof at.y === "number" ? { x: at.x, y: at.y } : null,
          Array.isArray(message.twins)
            ? message.twins.filter((twin): twin is string => typeof twin === "string")
            : [],
        );
        break;
      }
      case "text-take":
        if (
          typeof message.html === "string" &&
          typeof message.caret === "number" &&
          typeof message.seq === "number"
        ) {
          lookLast = message.mark === true;
          takeTyped(
            message.html,
            message.caret,
            message.seq,
            typeof message.anchor === "number" ? message.anchor : undefined,
          );
        }
        break;
      case "text-insert": {
        if (typeof message.words !== "string") break;
        const keys = [...message.words, ...(message.ends === true ? [ENDS_FIELD] : [])];
        const kept = keptFor(typeof message.for === "string" ? message.for : null);
        if (kept !== null) kept.push(...keys);
        else if (editing) {
          editing.element.focus({ preventScroll: true });
          if (message.words !== "") document.execCommand("insertText", false, message.words);
          if (message.ends === true) sayTyped("key");
        }
        break;
      }
      case "text-delete": {
        const kept =
          message.forward === true
            ? null
            : keptFor(typeof message.for === "string" ? message.for : null);
        if (kept !== null) kept.push(BACK);
        else if (editing) {
          editing.element.focus({ preventScroll: true });
          if (message.forward === true) document.execCommand("forwardDelete");
          else document.execCommand("delete");
        }
        break;
      }
      case "text-point":
        pointAt(
          message.phase === "move" ? "move" : "down",
          message.x as number,
          message.y as number,
          typeof message.count === "number" ? message.count : 1,
          message.shift === true,
        );
        break;
      case "page":
        sayPage(message.id);
        break;
      case "still":
        hand(message.pictures);
        if (typeof message.width === "number" && message.width > 0)
          sayStill(
            message.id,
            message.width,
            message.frame as { width: number; height: number } | undefined,
            message.piece as Parameters<typeof drawStill>[2],
          );
        break;
      case "drawing":
        document.documentElement.toggleAttribute("data-mate-drawing", message.on === true);
        document.documentElement.toggleAttribute("data-mate-frames", message.on === true);
        break;
      case "sleep":
        mayMove = message.asleep !== true;
        // Running in from its load: it stands as it ends, or moves on now if it may.
        if (runIn && !runIn.change) {
          if (mayMove) endRunIn();
          break;
        }
        if (asleep === !mayMove) break;
        if (runIn) endRunIn();
        asleep = !mayMove;
        // A walk stands whole where it ends; the page stands where it is, and goes on from there.
        if (asleep) {
          settleWalk();
          const animated = document
            .getAnimations()
            .some((animation) => animation.playState === "running");
          standStill();
          motion?.hold();
          // It moved while it was let go: what it shows now is drawn anew, and pictured so.
          if (animated || (motion?.ran() ?? 0) !== ranAtWake) post({ kind: "drawn" });
        } else {
          ranAtWake = motion?.ran() ?? 0;
          moveOn();
          motion?.release();
        }
        // Whether it moves for good, as it is now: held, nothing does.
        void tellMoves();
        break;
    }
  });

  // A picture takes its size only once it has come: dropped on, replaced, pasted or cropped, it
  // is measured again then, so its box is never the empty one it had while it loaded.
  window.addEventListener(
    "load",
    (event) => {
      if (event.target instanceof HTMLImageElement) queueMeasure();
    },
    true,
  );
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
  adoptFonts();
  if (drawsItself) stillRoot();
  setTimeout(groundPage, 0);
  window.addEventListener("load", groundPage);
  // Before the change is painted: a rule a change brought sizes by the device at once.
  const observer = new ResizeObserver(() => {
    deviceSized();
    queueMeasure();
  });
  // What is outlined measures again when it alone changes size (shorter words in a block of its own
  // width), not only when the page does.
  const watchedSize = new ResizeObserver(() => queueMeasure());
  const watchSizes = () => {
    watchedSize.disconnect();
    for (const node of watched)
      for (const element of elementsOf(node)) watchedSize.observe(element);
  };
  observer.observe(document.documentElement);
  if (document.body) observer.observe(document.body);
  void document.fonts.ready.then(() => queueMeasure());
  // A font that arrives late changes the words' size: what is outlined follows.
  document.fonts.addEventListener("loadingdone", () => queueMeasure());
  window.addEventListener("load", () => queueMeasure());
  post({ kind: "ready" });
  queueMeasure();
  // Whole: once the page has loaded, its fonts are in and every picture it draws has come or
  // failed, an <img> and a CSS ground alike. The canvas holds a page's picture over it until then.
  /**
   * Whether something in the page moves for good: an endless animation running, a video playing,
   * or a canvas a script or a shader draws anew (its pixels seen to change between two frames).
   * Each look is taken in an animation frame after the page's own drawing in it, while a WebGL
   * canvas still holds what it drew; a canvas that cannot be read (another address's picture
   * drawn in) says nothing. Only the latest ask is told.
   */
  let movesAsked = 0;
  const tellMoves = async () => {
    const asked = (movesAsked += 1);
    const said =
      document
        .getAnimations()
        .some(
          (motion) =>
            motion.playState === "running" &&
            motion.effect?.getComputedTiming().endTime === Infinity,
        ) ||
      Array.from(document.querySelectorAll("video")).some((video) => !video.paused && !video.ended);
    // A shader's canvas stands in its element's own shadow root.
    const canvasesIn = (root: Document | ShadowRoot): HTMLCanvasElement[] =>
      Array.from(root.querySelectorAll("*")).flatMap((element) => [
        ...(element instanceof HTMLCanvasElement ? [element] : []),
        ...(element.shadowRoot ? canvasesIn(element.shadowRoot) : []),
      ]);
    const canvases = said
      ? []
      : canvasesIn(document)
          .filter((canvas) => canvas.width > 0 && canvas.height > 0)
          .slice(0, CANVASES_LOOKED_AT);
    let drawn = false;
    if (canvases.length > 0) {
      const grain = document.createElement("canvas");
      grain.width = grain.height = CANVAS_GRAIN;
      const context = grain.getContext("2d", { willReadFrequently: true });
      const look = () =>
        canvases.map((canvas) => {
          if (!context || !canvas.isConnected) return null;
          try {
            context.clearRect(0, 0, CANVAS_GRAIN, CANVAS_GRAIN);
            context.drawImage(canvas, 0, 0, CANVAS_GRAIN, CANVAS_GRAIN);
            return context.getImageData(0, 0, CANVAS_GRAIN, CANVAS_GRAIN).data.join();
          } catch {
            return null;
          }
        });
      // Asked after the page's own loop asked for the frame, the callback runs after it has drawn.
      // The second look is the first frame that far in time: a loop drawn by a timer between.
      const frameAfter = (wait: number) =>
        new Promise<ReadonlyArray<string | null>>((done) => {
          const from = performance.now();
          const next = () =>
            requestAnimationFrame((now) => (now - from >= wait ? done(look()) : next()));
          next();
        });
      const first = await frameAfter(0);
      const then = await frameAfter(CANVAS_LOOKS_APART_MS);
      drawn = first.some((each, at) => each !== null && then[at] !== null && each !== then[at]);
    }
    if (asked === movesAsked) post({ kind: "moves", moves: said || drawn });
  };
  const whole = async () => {
    // Laid out first, at its device's height, so every face the words ask for is asked for.
    deviceSized();
    void document.body?.offsetHeight;
    await within(document.fonts.ready);
    // Its fonts in (or long in coming), it is as tall as it will stand unless a picture without
    // a size changes it.
    post({ kind: "laid", height: laidHeight() });
    const grounds = new Set<string>();
    for (const element of document.querySelectorAll("*"))
      for (const found of getComputedStyle(element).backgroundImage.matchAll(/url\("([^"]+)"\)/gu))
        grounds.add(found[1]!);
    await Promise.allSettled([
      ...Array.from(document.images, (image) => image.decode()),
      ...[...grounds].map((url) => {
        const picture = new Image();
        picture.src = url;
        return picture.decode();
      }),
    ]);
    await document.fonts.ready;
    post({ kind: "whole" });
    void tellMoves();
  };
  // From the page parsed, not loaded: a face or a picture slow to come holds the load event back,
  // and the page's height waits for neither longer than `within`.
  if (document.readyState !== "loading") void whole();
  else document.addEventListener("DOMContentLoaded", () => void whole(), { once: true });
}

/** The runtime as a page's script. */
export const FRAME_RUNTIME = `(${frameRuntime.toString()})(${JSON.stringify(FRAME_PROTOCOL)}, ${JSON.stringify(LOOK_PROPERTIES)}, ${pictures.picturesFirst.toString()}, ${pictures.classLook.toString()}, ${heardWords.toString()}, ${deviceHeight.toString()}, ${choosesWhole.toString()}, ${newIn.toString()}, ${walkQueue.toString()}, ${JSON.stringify(MOTION_KEY)});`;
