/**
 * Pictures the Mate makes for an element: what each coding agent can really do, what a selected
 * element is to a picture, and the ask the composer gets. Nothing here sends: the person reads the
 * ask beside the canvas's chip, says what to show, and sends it.
 */
import type { ScreenEdit, ScreenNode } from "@t3tools/shared/design/model";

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

/** A picture's file in a person's words: `assets/my-cake.jpg` → `my cake`. */
export const wordsOfPicture = (file: string): string =>
  file
    .replace(/^.*\//u, "")
    .replace(/\.[^.]+$/u, "")
    .replace(/[-_\s]+/gu, " ")
    .trim();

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

/** Whether `act` can be asked of `target`: all but a new picture or drawing need one to start from. */
export function pictureActFits(act: PictureAct, target: PictureTarget): boolean {
  if (act === "picture" || act === "drawing") return true;
  return target.kind !== "box" && target.file !== null;
}

/** The agents that make pictures, as the one sign-in names them: where a person signs one in. */
export const PICTURE_SIGN_INS = ["codex", "antigravity"] as const;
export type PictureSignIn = (typeof PICTURE_SIGN_INS)[number];

/** Another of this Mate's signed-in agents that makes pictures, for one ask. */
export interface PictureDrawer {
  readonly instanceId: string;
  readonly name: string;
  readonly driver: string;
  /** The model it draws on: its default. */
  readonly model: string;
  /**
   * This conversation can hand it one turn and take the next back (no driver of the two needs a
   * new conversation for a change of agent).
   */
  readonly switchable: boolean;
}

/** Who makes a picture act here: this conversation's agent, another for one ask, or none yet. */
export type PictureRoute =
  | { readonly kind: "here" }
  | { readonly kind: "with"; readonly drawer: PictureDrawer }
  /** Another can, but this conversation cannot hand it a turn. */
  | { readonly kind: "blocked"; readonly drawer: PictureDrawer }
  | { readonly kind: "sign-in" };

export function pictureRoute(
  act: PictureAct,
  here: ReadonlySet<PictureAct>,
  drawers: ReadonlyArray<PictureDrawer>,
): PictureRoute {
  if (here.has(act)) return { kind: "here" };
  const able = drawers.filter((drawer) => pictureActsOf(drawer.driver).has(act));
  const switchable = able.find((drawer) => drawer.switchable);
  if (switchable) return { kind: "with", drawer: switchable };
  const blocked = able[0];
  return blocked ? { kind: "blocked", drawer: blocked } : { kind: "sign-in" };
}
