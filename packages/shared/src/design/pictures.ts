/**
 * What an element is to a picture or a video, and the edits that put a file in it: one owner for the
 * canvas's own presses and for the Mate placing what it made (`designMakes.ts`), so a file put in
 * by hand and one made on a key land alike.
 */
import type { ScreenEdit, ScreenNode } from "./model.ts";
import { partWords } from "./naming.ts";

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

/**
 * A picture's file in a person's words: `assets/my-cake.jpg` → `my cake`. A made picture's file
 * ends in its make's eight letters, one of them at least a to f (`a-fern-1a2b3c4d.webp`,
 * `madeName`): they are the file's, not words, and are left out. Eight digits are a person's own
 * (a date) and stay.
 */
export const wordsOfPicture = (file: string): string =>
  file
    .replace(/^.*\//u, "")
    .replace(/\.[^.]+$/u, "")
    .replace(/-(?=\d*[a-f])[0-9a-f]{8}$/u, "")
    .replace(/[-_\s]+/gu, " ")
    .trim();

/** A picture named among other things (History, a clash), as a page is: its words, a capital first. */
export const pictureName = (file: string): string => partWords(wordsOfPicture(file));

/**
 * What puts `file` in as these elements' picture: a picture element's file, and a description
 * that tells of the new picture, never the old one (its name too where it was that description);
 * a box's ground, covered. Elements that take no picture are left out.
 */
export function newPictureEdits(
  nodes: ReadonlyArray<ScreenNode>,
  file: string,
): ReadonlyArray<ScreenEdit> {
  const words = wordsOfPicture(file);
  return nodes.flatMap((node): ScreenEdit[] => {
    const target = pictureTargetOf(node);
    if (target === null) return [];
    if (target.kind !== "image") {
      return [
        {
          kind: "style",
          nodes: [node.id],
          set: {
            "background-image": `url(${file})`,
            "background-size": "cover",
            "background-position": "center",
          },
        },
      ];
    }
    const said = node.attributes.get("alt");
    const named = node.attributes.get("data-name");
    return [
      { kind: "attribute", nodes: [node.id], name: "src", value: file },
      { kind: "attribute", nodes: [node.id], name: "alt", value: words },
      ...(named !== undefined && named === said
        ? [{ kind: "attribute" as const, nodes: [node.id], name: "data-name", value: words }]
        : []),
    ];
  });
}

/**
 * What a box takes with a wider picture made into it (`MadeFit`): the picture's shape, its height
 * following its width (whatever held it: a height, an aspect class), and its new width where it
 * grows; where it keeps its width (a `w-full` box, one that fills its place) it gives up height.
 */
export function boxFitEdits(
  node: ScreenNode,
  fit: { readonly ratio: string; readonly width?: number },
): ReadonlyArray<ScreenEdit> {
  const [w, h] = fit.ratio.split(":").map(Number);
  if (!(w! > 0) || !(h! > 0)) return [];
  return [
    {
      kind: "style",
      nodes: [node.id],
      set: {
        "aspect-ratio": `${String(w)} / ${String(h)}`,
        height: "auto",
        ...(fit.width === undefined ? {} : { width: `${String(fit.width)}px` }),
      },
    },
  ];
}

/** A video's element as a box gets it: filling the box, playing muted on a loop as a page's own does. */
const videoHtml = (file: string, className: string, poster: string | null) =>
  `<video class="${className}" src="${file}"${poster === null ? "" : ` poster="${poster}"`} autoplay muted loop playsinline></video>`;

/**
 * What puts the video `file` in an element: in an empty box, a video filling it; a picture
 * element gives its place to the video, with its classes and the picture as the video's poster; a
 * box with a picture as its ground keeps the ground and takes the video over it.
 */
export function newVideoEdits(
  tree: { readonly nodes: ReadonlyMap<string, ScreenNode> },
  node: ScreenNode,
  file: string,
): ReadonlyArray<ScreenEdit> {
  const target = pictureTargetOf(node);
  if (target === null) return [];
  if (target.kind === "image") {
    const parent = node.parent === null ? undefined : tree.nodes.get(node.parent);
    if (parent === undefined) return [];
    return [
      { kind: "remove", nodes: [node.id] },
      {
        kind: "insert",
        parent: parent.id,
        index: parent.children.indexOf(node.id),
        html: videoHtml(file, node.attributes.get("class") ?? "", target.file),
      },
    ];
  }
  return [
    {
      kind: "insert",
      parent: node.id,
      index: 0,
      html: videoHtml(file, "size-full object-cover", null),
    },
  ];
}
