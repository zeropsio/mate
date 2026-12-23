/**
 * Pictures the Mate makes for an element: what each coding agent can really do, what a selected
 * element is to a picture, and the ask the composer gets. Nothing here sends: the person reads the
 * ask beside the canvas's chip, says what to show, and sends it.
 */
import type { ScreenNode } from "@t3tools/shared/design/model";

/**
 * What may be asked of a picture: a new one, an editable drawing, another take, a cut-out, the
 * same scene made wider, or a change said in words.
 */
export type PictureAct = "picture" | "drawing" | "another" | "cutout" | "wider" | "edit";

/**
 * What each coding agent can do with pictures, by its driver. Every agent writes an SVG as text.
 * Codex makes and edits pictures with its own image tool (`image_gen`, which edits a picture it
 * has looked at) and cuts a subject out with the helper its image skill brings
 * (`remove_chroma_key.py`). Antigravity makes and edits them with `generate_image`, which keeps no
 * transparency. Both edit a picture they have looked at, so both make one wider and change one
 * by words. Claude, OpenCode, Grok and Cursor have no image tool.
 */
const PICTURE_ACTS_BY_DRIVER: Readonly<Record<string, ReadonlyArray<PictureAct>>> = {
  codex: ["picture", "drawing", "another", "cutout", "wider", "edit"],
  antigravity: ["picture", "drawing", "another", "wider", "edit"],
};
const DRAWING_ONLY: ReadonlyArray<PictureAct> = ["drawing"];

/** `driver` null: not known yet, and whichever agent answers can draw. */
export function pictureActsOf(driver: string | null): ReadonlySet<PictureAct> {
  return new Set(PICTURE_ACTS_BY_DRIVER[driver ?? ""] ?? DRAWING_ONLY);
}

/** What a selected element is to a picture: one already, or an empty box that can take one. */
export type PictureTarget =
  /** An `<img>`; `file` is its `src`, null while it has none. */
  | { readonly kind: "image"; readonly file: string | null }
  /** A box whose background is a picture (`bg-[url(assets/hero.png)]`). */
  | { readonly kind: "fill"; readonly file: string }
  /** A box holding nothing. */
  | { readonly kind: "box" };

/** The elements a picture can fill: boxes, never text, controls or another's drawing. */
const BOX_TAGS = new Set([
  "div",
  "figure",
  "picture",
  "section",
  "aside",
  "article",
  "header",
  "footer",
  "span",
  "a",
  "li",
]);
const BACKGROUND_PICTURE = /(?:^|\s)bg-\[url\((['"]?)([^'")\]]+)\1\)\]/;

export function pictureTargetOf(node: ScreenNode): PictureTarget | null {
  if (node.tag === "img") {
    const src = node.attributes.get("src")?.trim();
    return { kind: "image", file: src === undefined || src === "" ? null : src };
  }
  if (!BOX_TAGS.has(node.tag)) return null;
  const fill = BACKGROUND_PICTURE.exec(node.attributes.get("class") ?? "")?.[2];
  if (fill !== undefined) return { kind: "fill", file: fill };
  if (node.children.length > 0 || (node.text ?? "").trim() !== "") return null;
  return { kind: "box" };
}

/** Whether `act` can be asked of `target`: all but a new picture or drawing need one to start from. */
export function pictureActFits(act: PictureAct, target: PictureTarget): boolean {
  if (act === "picture" || act === "drawing") return true;
  return target.kind !== "box" && target.file !== null;
}

export interface PictureAskInput {
  readonly act: PictureAct;
  readonly target: PictureTarget;
  /** The element's size on its screen, in pixels. */
  readonly width: number;
  readonly height: number;
}

const STYLE = "in the design's own style: the colours, light and mood of theme.css and its screens";

/** Where a new picture goes and how the element takes it. */
function setAs(target: PictureTarget): string {
  return target.kind === "image"
    ? "set it as this picture's src, and its alt to what it shows"
    : "make it this element's background in place of its fill: bg-[url(assets/<name>)] bg-cover bg-center";
}

/** The ask for the composer; one that ends in "What to show: " waits for the person's words. */
export function pictureAsk({ act, target, width, height }: PictureAskInput): string {
  const size = `${Math.round(width)} × ${Math.round(height)} px`;
  const file = target.kind === "box" ? null : target.file;
  const saveBeside = `Save it in the design's assets/ as a PNG under a short name of its own, then ${setAs(target)}`;
  switch (act) {
    case "picture":
      return `Make a picture for this element, ${size}, ${STYLE}. ${saveBeside}. What to show: `;
    case "drawing":
      return [
        `Draw an icon or illustration for this element, ${size}, as an inline <svg>`,
        target.kind === "image" ? "in place of this picture," : "inside this element,",
        `${STYLE}. Colour it with theme.css's variables (var(--color-…)) or currentColor, so it stays`,
        "editable on the canvas. What to show: ",
      ].join(" ");
    case "another":
      return `Make another picture like ${file}, ${size}: look at it first, keep its subject, style and framing, and take it another way. ${saveBeside}; keep ${file}.`;
    case "cutout":
      return `Take the background away from ${file}: keep only its subject, on a transparent background, and check the edges. ${saveBeside}; keep ${file}.`;
    case "wider":
      return `Make ${file} wider: look at it first, then extend the scene past its left and right edges to ${Math.round(width * 1.5)} × ${Math.round(height)} px, keeping everything already in it exactly where and as it is, in the same light and style. ${saveBeside}; keep ${file}.`;
    case "edit":
      return `Change ${file} as said here, ${size}: look at it first and keep everything not named. ${saveBeside}; keep ${file}. What to change: `;
  }
}
