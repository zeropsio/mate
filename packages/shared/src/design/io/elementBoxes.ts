/**
 * The boxes of a page's visible elements, as the Mate's own browser takes them beside its picture
 * of the page: each with the selector that finds it again, its tag, a few of its words, and where
 * it stands on the whole page, in CSS pixels at the width the page was opened at. A person points
 * at the picture; the box under the pointer is the element `bringPage` brings in by its selector.
 *
 * The one contract with `bringPage`'s walk: `document.querySelector(selector)` finds the same
 * element on the page opened at the same width, with no scrolling of its own. So a selector is
 * unique by itself: an id only where it is unique, else `tag:nth-of-type(n)` steps from `body`,
 * never the page's own classes, which change with hover and state.
 *
 * `elementBoxes` is sent as its own source text (`boxesScript`): it must reference nothing outside
 * itself. Its answer is JSON text.
 */

/** One visible element of a page, where it stands on the whole page. */
export interface ElementBox {
  readonly selector: string;
  readonly tag: string;
  /** Its first words, its picture's alt or its label: what a person reads it by. */
  readonly words: string;
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  /**
   * Where the walk was asked for looks (`boxesScript(limit, true)`): the few computed values a
   * person would name, one `name=value` a line (colour, background, border, radius, shadow, face,
   * size, weight, picture), so two reads of a page tell a change of look as they tell one of words.
   */
  readonly look?: string;
}

/** The names a look's lines go by, in the order they stand. */
export const LOOK_NAMES = [
  "colour",
  "background",
  "border",
  "radius",
  "shadow",
  "face",
  "size",
  "weight",
  "picture",
] as const;

/** The keyword a picture's PNG text chunk carries its boxes under (`pngText.ts`). */
export const BOXES_KEYWORD = "mate:boxes";

/** The most boxes one page gives: enough to point at its parts, never a whole DOM. */
export const BOXES_LIMIT = 300;

/** The few pieces of a page the walk touches, typed by their shape (the module is read with no DOM). */
interface Box {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}
interface El {
  readonly localName: string;
  readonly id: string;
  readonly children: ArrayLike<El>;
  readonly parentElement: El | null;
  readonly innerText?: string;
  getAttribute(name: string): string | null;
  getBoundingClientRect(): Box;
}
interface Page {
  readonly document: {
    readonly body: El;
    querySelectorAll(selector: string): ArrayLike<El>;
  };
  readonly scrollX: number;
  readonly scrollY: number;
  readonly CSS: { escape(text: string): string };
  getComputedStyle(element: El): {
    readonly display: string;
    readonly visibility: string;
    readonly opacity: string;
    readonly color: string;
    readonly backgroundColor: string;
    readonly backgroundImage: string;
    readonly borderTopWidth: string;
    readonly borderTopStyle: string;
    readonly borderTopColor: string;
    readonly borderTopLeftRadius: string;
    readonly boxShadow: string;
    readonly fontFamily: string;
    readonly fontSize: string;
    readonly fontWeight: string;
  };
}

function elementBoxes(limit: number, looks: boolean): string {
  const page = globalThis as unknown as Page;
  const document = page.document;
  // What a person points at: the page's parts, its words and its pictures; a plain box only where
  // it is large enough to be a part of its own.
  const PARTS = new Set([
    "header",
    "nav",
    "main",
    "section",
    "article",
    "aside",
    "footer",
    "form",
    "ul",
    "ol",
    "li",
    "table",
    "figure",
    "img",
    "picture",
    "svg",
    "video",
    "canvas",
    "button",
    "a",
    "input",
    "select",
    "textarea",
    "label",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "p",
    "blockquote",
  ]);
  const SKIP = new Set(["script", "style", "noscript", "template", "head", "meta", "link"]);
  const selectorOf = (element: El): string => {
    if (element.id !== "") {
      const id = `#${page.CSS.escape(element.id)}`;
      if (document.querySelectorAll(id).length === 1) return id;
    }
    const steps: string[] = [];
    let at: El | null = element;
    while (at !== null && at !== document.body) {
      const parent: El | null = at.parentElement;
      if (parent === null) break;
      let n = 0;
      let mine = 0;
      for (let index = 0; index < parent.children.length; index += 1) {
        const sibling = parent.children[index]!;
        if (sibling.localName === at.localName) n += 1;
        if (sibling === at) mine = n;
      }
      steps.unshift(`${at.localName}:nth-of-type(${String(mine)})`);
      at = parent;
    }
    return ["body", ...steps].join(" > ");
  };
  const wordsOf = (element: El): string => {
    const own =
      element.getAttribute("aria-label") ??
      element.getAttribute("alt") ??
      element.getAttribute("placeholder") ??
      element.innerText ??
      "";
    const words = own.replace(/\s+/gu, " ").trim();
    return words.length > 80 ? `${words.slice(0, 79)}…` : words;
  };
  // The names stand in `LOOK_NAMES`' order; the walk carries no reference out of itself.
  const lookOf = (element: El, style: ReturnType<Page["getComputedStyle"]>): string => {
    const border =
      style.borderTopStyle === "none" || style.borderTopWidth === "0px"
        ? "none"
        : `${style.borderTopWidth} ${style.borderTopStyle} ${style.borderTopColor}`;
    const picture = element.localName === "img" ? (element.getAttribute("src") ?? "") : "";
    return [
      `colour=${style.color}`,
      `background=${style.backgroundColor} ${style.backgroundImage.slice(0, 200)}`,
      `border=${border}`,
      `radius=${style.borderTopLeftRadius}`,
      `shadow=${style.boxShadow.slice(0, 120)}`,
      `face=${style.fontFamily.split(",")[0]!.trim().slice(0, 60)}`,
      `size=${style.fontSize}`,
      `weight=${style.fontWeight}`,
      `picture=${picture.slice(0, 200)}`,
    ].join("\n");
  };
  const boxes: Array<{
    selector: string;
    tag: string;
    words: string;
    x: number;
    y: number;
    w: number;
    h: number;
    look?: string;
  }> = [];
  const walk = (element: El) => {
    if (boxes.length >= limit || SKIP.has(element.localName)) return;
    const look = page.getComputedStyle(element);
    if (look.display === "none" || look.visibility === "hidden" || look.opacity === "0") return;
    const rect = element.getBoundingClientRect();
    const seen = rect.width >= 8 && rect.height >= 8;
    const part =
      PARTS.has(element.localName) ||
      (element.localName === "div" && rect.width >= 160 && rect.height >= 48);
    if (seen && part) {
      boxes.push({
        selector: selectorOf(element),
        tag: element.localName,
        words: wordsOf(element),
        x: Math.round(rect.left + page.scrollX),
        y: Math.round(rect.top + page.scrollY),
        w: Math.round(rect.width),
        h: Math.round(rect.height),
        ...(looks ? { look: lookOf(element, look) } : {}),
      });
    }
    // A picture's or a drawing's insides are no parts of their own.
    if (element.localName === "svg" || element.localName === "picture") return;
    for (let index = 0; index < element.children.length; index += 1) walk(element.children[index]!);
  };
  walk(document.body);
  return JSON.stringify(boxes);
}

/**
 * The walk as an expression a browser evaluates; its value is JSON text of `ElementBox[]`, each with
 * its look where `looks` (a change's review compares them; a picture's boxes carry none).
 */
export const boxesScript = (limit = BOXES_LIMIT, looks = false) =>
  `(${elementBoxes.toString()})(${String(limit)}, ${String(looks)})`;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Boxes as a page's script answered them, each checked: a page may answer anything. */
export function decodeBoxes(value: unknown, limit = BOXES_LIMIT): ReadonlyArray<ElementBox> {
  if (!Array.isArray(value)) return [];
  return value.slice(0, limit).flatMap((entry): ElementBox[] => {
    if (!isRecord(entry)) return [];
    const { selector, tag, words, x, y, w, h, look } = entry;
    if (typeof selector !== "string" || selector.length === 0 || selector.length > 2048) return [];
    if (typeof tag !== "string" || !/^[a-z][a-z0-9-]*$/u.test(tag)) return [];
    const numbers = [x, y, w, h];
    if (!numbers.every((n) => typeof n === "number" && Number.isFinite(n))) return [];
    return [
      {
        selector,
        tag,
        words: typeof words === "string" ? words.slice(0, 80) : "",
        x: x as number,
        y: y as number,
        w: w as number,
        h: h as number,
        ...(typeof look === "string" ? { look: look.slice(0, 1200) } : {}),
      },
    ];
  });
}

/** The smallest box at a point of the page: what a person points at there. */
export function boxAt(
  boxes: ReadonlyArray<ElementBox>,
  point: { readonly x: number; readonly y: number },
): ElementBox | null {
  let best: ElementBox | null = null;
  for (const box of boxes) {
    if (point.x < box.x || point.y < box.y || point.x > box.x + box.w || point.y > box.y + box.h)
      continue;
    if (best === null || box.w * box.h < best.w * best.h) best = box;
  }
  return best;
}
