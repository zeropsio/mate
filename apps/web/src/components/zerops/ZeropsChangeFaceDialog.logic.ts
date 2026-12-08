/**
 * Changing a Mate's face, in words and rules: what its dialog says and the face a Mate wears now.
 * Which Mates a menu offers it on is `mateState`'s `face` verb.
 *
 * A Mate's face is HQ's record of it (ADR 0002), so everybody who sees the Mate sees the face its
 * person picks, and changing it is one write to HQ: offered where Rename is, and nowhere else.
 */
import type { ZeropsMateFace } from "@t3tools/client-runtime/zerops";

/** The verb in a Mate's menus, beside Rename. */
export const CHANGE_FACE_VERB = "Change face…";

/** What the Change face dialog says. */
interface ChangeFaceWords {
  /** "Change Fen's face" */
  readonly title: string;
  /** That the face is everybody's view of the Mate, not the viewer's own. */
  readonly description: string;
  readonly submit: string;
  /** The button while the platform answers. */
  readonly pending: string;
}

export function changeFaceWords(name: string): ChangeFaceWords {
  return {
    title: `Change ${name}'s face`,
    description: `Everyone sees ${name} with this face.`,
    submit: "Save",
    pending: "Saving…",
  };
}

export function sameFace(a: ZeropsMateFace, b: ZeropsMateFace): boolean {
  return a.tint === b.tint && a.shape === b.shape;
}
