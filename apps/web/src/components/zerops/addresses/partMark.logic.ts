import type { ChangePart, ChangePartMark } from "@t3tools/client-runtime/zerops/changeSites";

/**
 * How a part's tile marks how it stands: a shape as well as a colour, so asleep and failed need
 * no key. A dot serves, a moon sleeps (opening wakes it), a breathing dot starts up, a cross did
 * not build; a part nothing reports rests on the quiet dot.
 */
export interface PartMarkLook {
  readonly shape: "dot" | "moon" | "cross";
  readonly tone: "success" | "info" | "danger" | "neutral";
  /** It breathes while the part starts up or builds. */
  readonly breathes: boolean;
}

export const PART_MARK: Readonly<Record<ChangePartMark, PartMarkLook>> = {
  running: { shape: "dot", tone: "success", breathes: false },
  asleep: { shape: "moon", tone: "neutral", breathes: false },
  busy: { shape: "dot", tone: "info", breathes: true },
  failed: { shape: "cross", tone: "danger", breathes: false },
  unknown: { shape: "dot", tone: "neutral", breathes: false },
};

/**
 * What a part's tile says after its name: how it stands, in words, open or not, so an open tile is
 * no bare name; a part brought along unchanged (`quiet`), only that, its mark saying how it stands.
 * It says nothing where its state is not known (`unknown`, which carries no words), and while it
 * has nothing to open where its surface says what it waits for already (`said`: its build's line),
 * unless it did not build: only its tile says that.
 */
export function partTileWords(
  part: Pick<ChangePart, "words" | "address" | "mark">,
  said: boolean,
  quiet = false,
): string | undefined {
  if (quiet) return UNCHANGED_WORD;
  if (part.address === undefined && said && part.mark !== "failed") return undefined;
  return part.words;
}

/** A part a change brings along as on main, beside those it changed. */
export const UNCHANGED_WORD = "unchanged";
