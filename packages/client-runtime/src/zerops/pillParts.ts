/**
 * Which parts a project's pill stands, in which order, and what each part's press does. The levels
 * come first, the Mate's work, then the Board everyone shares, then the project; Release follows the
 * project's version as the count of merged changes (Merged has no part of its own); the side panel
 * press stands last, only where a conversation offers it.
 *
 * The level the person stands on (`here`) is lit. There the Mate's press unfolds its work, the
 * Board holds nothing more, and the project's press goes to its Overview, where its places stand:
 * a popover never navigates (design system §7). Every other level's press goes there.
 * Without a current Mate the Mate's part is absent and the rest keep their order.
 *
 * Pure: the bar draws this answer.
 */

/** A level of a project the pill names. */
export type PillLevel = "mate" | "board" | "project";

/** The level the person stands on, or none of the three. */
export type PillHere = PillLevel | null;

/** A level's press: unfolds what it holds, does nothing, or goes to it. */
export type PillPress = "unfold" | "none" | "go";

export interface PillLevelPart {
  readonly id: PillLevel;
  readonly here: boolean;
  readonly press: PillPress;
}

export type PillPart = PillLevelPart | { readonly id: "release" | "panel" };

/** What it holds when the person stands on it. */
const UNFOLDS: Readonly<Record<PillLevel, PillPress>> = {
  mate: "unfold",
  board: "none",
  project: "go",
};

/** The parts' one order, whichever of them stand. */
const ORDER = ["mate", "board", "project", "release", "panel"] as const;

export function pillParts(input: {
  readonly here: PillHere;
  /** A current Mate stands for the project. */
  readonly mate: boolean;
  /** The project is known: its part stands. */
  readonly project: boolean;
  /** The side panel press is offered. */
  readonly panel: boolean;
}): ReadonlyArray<PillPart> {
  const stands: Readonly<Record<(typeof ORDER)[number], boolean>> = {
    mate: input.mate,
    board: true,
    project: input.project,
    release: true,
    panel: input.panel,
  };
  return ORDER.filter((id) => stands[id]).map((id): PillPart =>
    id === "release" || id === "panel"
      ? { id }
      : {
          id,
          here: input.here === id,
          press: input.here === id ? UNFOLDS[id] : "go",
        },
  );
}
