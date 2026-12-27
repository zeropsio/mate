/**
 * Where a design stands on its way to everybody and into the merged code, as its canvas says it: one
 * short word, a line under it, and the one press that takes it further. A person reads no branch, no
 * save and no `main` here: a design saves by itself, merges with its Draft or by a press of its own.
 */
import type { DesignSummary } from "@t3tools/contracts";
import { listWords, oneOrMany } from "@t3tools/shared/listWords";
import { agoWords } from "@t3tools/shared/timeWords";

/** What the one press does. */
export type DesignStep = "move" | "merge" | "add-to-draft" | "bring-in";

export interface DesignStanding {
  /** Beside the design's name. */
  readonly word: string;
  /** What that means, or what the press does, in one sentence. */
  readonly line: string | null;
  readonly step: {
    readonly does: DesignStep;
    readonly label: string;
    /** It waits, and why, in words: a hand draws in the design this moment. */
    readonly waits?: string;
  } | null;
  /** It moves by itself now: saving, or on its way into the merged code. */
  readonly moving: boolean;
  /** Only this Mate has it as it stands: nobody else sees it, and nothing holds it if the Mate goes. */
  readonly held: boolean;
  /**
   * Its word is worth a line in the list of designs, where a colleague tells them apart (merged,
   * in a Draft, only with a Mate); false where it says only that it is saved.
   */
  readonly listed: boolean;
  /** It is the word of the saving under way (`SAVING`). */
  readonly saving?: true;
  /**
   * It says the design stands as the project, the merged code or its Draft holds it: never said
   * over a drawing not saved yet, and the only word its mark says saved beside.
   */
  readonly same?: true;
}

const BRING_IN = { does: "bring-in", label: "Bring it in" } as const;

const at = (word: string, line: string | null = null): DesignStanding => ({
  word,
  line,
  step: null,
  moving: false,
  held: false,
  listed: true,
});

/** What the sign says while the design is being saved. */
export const SAVING = "Saving";
const saving = (): DesignStanding => ({ ...at(SAVING), moving: true, saving: true });

/** A design's word from its Mate that it is saved: when, by whom, and where it stands. */
type SavedWord = Extract<NonNullable<DesignSummary["saved"]>, { readonly _tag: "saved" }>;

/**
 * Its last save as it stands once what was drawn on it since is saved too: newer than the Draft
 * that holds it and than the merged code. Said from the first act on, so a word that would turn
 * untrue ("In Draft #4", "Merged") turns at once, and once, into what will be true.
 */
function drawnOn(saved: SavedWord): SavedWord {
  const { place } = saved;
  if (place === undefined) return saved;
  const { draft } = place;
  return {
    ...saved,
    place: {
      ...place,
      main: place.main === "same" ? "ahead" : place.main === "behind" ? "apart" : place.main,
      ...(draft === undefined ? {} : { draft: { ...draft, newer: draft.holds || draft.newer } }),
    },
  };
}

/**
 * `mayDraw` false: the person may only look, so no press is offered and none is explained. Null
 * where there is nothing to say: the Mate's server says nothing of it (one from before designs were
 * the project's), or only that it is saved, which goes without saying.
 */
export function designStanding(
  design: Pick<DesignSummary, "saved" | "movable">,
  mate: string,
  mayDraw: boolean,
  /**
   * The moment it is read at: the clock, who draws in it now, if anybody, and whether its Mate is
   * away (restarting, updating, or out of reach), which its drawing then waits for.
   */
  moment: {
    readonly now: number;
    readonly drawing: string | null;
    readonly away?: boolean;
    /** What the person drew is on its way to the Mate: it is being saved, whatever it said last. */
    readonly writing?: boolean;
    /** What was drawn since its last save is taken as saved: it says what will be true then. */
    readonly drawnOn?: boolean;
    /** A page's or picture's name as the canvas shows it; else its file's own name. */
    readonly nameOf?: ((file: string) => string | undefined) | undefined;
  } | null = null,
): DesignStanding | null {
  if (moment?.away === true && mayDraw)
    return {
      ...at(
        `Saves when ${mate} is back`,
        `${mate} updates, restarts or cannot be reached: go on drawing, nothing is lost. Asking it, pictures and tracing wait for it.`,
      ),
      held: true,
      listed: false,
    };
  const offered = (
    word: string,
    line: string,
    step: NonNullable<DesignStanding["step"]>,
  ): DesignStanding =>
    mayDraw
      ? {
          ...at(word, line),
          // Nothing is lost by a merge while a hand draws, yet what it writes would be newer at once.
          step:
            moment?.drawing == null
              ? step
              : { ...step, waits: `${moment.drawing} is drawing it now` },
        }
      : at(word);
  const saved =
    moment?.drawnOn === true && design.saved?._tag === "saved"
      ? drawnOn(design.saved)
      : design.saved;
  if (design.movable === true)
    return {
      ...offered(`Only with ${mate}`, "Nobody else in the project sees it.", {
        does: "move",
        label: "Move to the project",
      }),
      held: true,
    };
  if (moment?.writing === true && mayDraw) return saving();
  if (saved === undefined) return null;
  if (saved._tag === "saving") return saving();
  if (saved._tag === "waiting")
    return {
      ...at(
        "Not saved yet",
        saved.why === "no-project"
          ? `${mate} is in no project yet. The design stays with ${mate} until it is.`
          : saved.why === "name"
            ? `The project can't keep a design under its folder's name. Ask ${mate} to give it a plain one.`
            : saved.why === "refused"
              ? `It was refused${saved.answer === undefined ? "" : ` (“${saved.answer.replaceAll("_", " ")}”)`}. The design is safe with ${mate}. Contact Zerops support with that answer if it continues.`
              : `No answer yet. The design is safe with ${mate}, which tries again.`,
      ),
      held: true,
    };
  // Files the Mate cannot read are saved from nowhere: said by their shown names, never as saved.
  const unread = saved.unread ?? [];
  if (unread.length > 0) {
    const shown = (file: string) =>
      moment?.nameOf?.(file) ?? (file.split("/").at(-1) ?? file).replace(/\.[^.]+$/u, "");
    return {
      ...at(
        "Not saved yet",
        `${mate} can't read ${listWords(unread.map(shown))}, so ${oneOrMany(unread.length, "its", "their")} changes aren't saved.`,
      ),
      held: true,
    };
  }
  const { place } = saved;
  // Saved and nothing more to say of it (its place not read yet): nothing is said.
  if (place === undefined) return null;
  if (place.landing !== undefined)
    return { ...at("Merging", "It is being added to the merged code."), moving: true };
  if (place.draft !== undefined) {
    const { number, title, holds, newer } = place.draft;
    const draft = `Draft #${String(number)}`;
    if (holds && !newer)
      return place.main === "apart" || place.main === "behind"
        ? { ...offered(`In ${draft}`, "The merged one changed too.", BRING_IN), same: true }
        : { ...at(`In ${draft}`, `It merges with the Draft “${title}”.`), same: true };
    return offered(
      holds ? `Newer than ${draft}` : `Not in ${draft}`,
      "Adding it sends the Draft back to review.",
      { does: "add-to-draft", label: `Add to ${draft}` },
    );
  }
  const merge = { does: "merge", label: "Merge" } as const;
  // A merge says the fact it rests on: who drew it last, and when.
  const ago = moment === null ? undefined : agoWords(saved.at, moment.now, { style: "sentence" });
  const names = saved.by.map((one) => one.name);
  const drawnLast =
    names.length === 0
      ? null
      : `Drawn last by ${listWords(names)}${ago === undefined ? "" : `, ${ago}`}.`;
  switch (place.main) {
    case "none":
      return null;
    case "new":
      return offered(
        "Not merged yet",
        drawnLast ?? "Merging adds it to the merged code, beside the setup.",
        merge,
      );
    case "ahead":
      return offered("Newer than merged", drawnLast ?? "Merging adds what was drawn since.", merge);
    case "same":
      return { ...at("Merged"), same: true };
    case "behind":
      return offered(
        "Merged one is newer",
        "Somebody merged this design from elsewhere.",
        BRING_IN,
      );
    case "apart":
      return offered(
        "Merged one changed too",
        "Bringing it in keeps what was drawn here, and what others merged.",
        BRING_IN,
      );
  }
}
