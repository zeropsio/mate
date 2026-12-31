/**
 * Pictures the Mate makes for an element: what each coding agent can really do, what a selected
 * element is to a picture, and the ask the composer gets. Nothing here sends: the person reads the
 * ask beside the canvas's chip, says what to show, and sends it.
 */
import type { PictureTarget } from "@t3tools/shared/design/pictures";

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

/** A ratio's width over its height: `21:9` → 2.33; 1 for none. */
export const ratioValue = (ratio: string): number => {
  const [w, h] = ratio.split(":").map(Number);
  return w !== undefined && h !== undefined && w > 0 && h > 0 ? w / h : 1;
};

/**
 * The shapes a wider picture is made at: the model's shapes wider than the box (`boxRatio`, its
 * width over its height, by more than a hair), narrowest first. None where it makes none wider:
 * then nothing is made, never a picture of the same shape paid for.
 */
export const widerShapes = (
  ratios: ReadonlyArray<string>,
  boxRatio: number,
): ReadonlyArray<string> =>
  ratios
    .filter((ratio) => ratioValue(ratio) > boxRatio * 1.01)
    .toSorted((a, b) => ratioValue(a) - ratioValue(b));

/**
 * How a box takes a wider picture of `ratio` (`MadeFit`): it keeps its height and grows in width
 * as far as its place lets it (`room`: from its left edge to its place's right one), and where it
 * fills its place already it keeps its width and gives up height.
 */
export function widerFit(
  box: { readonly width: number; readonly height: number },
  room: number,
  ratio: string,
): { readonly ratio: string; readonly width?: number } {
  const width = Math.round(Math.min(box.height * ratioValue(ratio), room));
  return width > Math.round(box.width) ? { ratio, width } : { ratio };
}
