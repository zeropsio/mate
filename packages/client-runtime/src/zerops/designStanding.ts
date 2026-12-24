/**
 * Where a design stands on its way to everybody and into the merged code, as its canvas says it: one
 * short word, a line under it, and the one press that takes it further. A person reads no branch, no
 * save and no `main` here: a design saves by itself, merges with its Draft or by a press of its own.
 */
import type { DesignSummary } from "@t3tools/contracts";
import { listWords } from "@t3tools/shared/listWords";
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

/** Saved and nothing more to say of it: its canvas says so, the list leaves it out. */
const onlySaved = (line: string | null = null): DesignStanding => ({
  ...at("Saved", line),
  listed: false,
});

/**
 * `mayDraw` false: the person may only look, so no press is offered and none is explained. Null
 * where the Mate's server says nothing of it: one from before designs were the project's.
 */
export function designStanding(
  design: Pick<DesignSummary, "saved" | "movable">,
  mate: string,
  mayDraw: boolean,
  /**
   * The moment it is read at: the clock, who draws in it now, if anybody, and whether its Mate is
   * away (restarting, or out of reach), which its drawing then waits for.
   */
  moment: {
    readonly now: number;
    readonly drawing: string | null;
    readonly away?: boolean;
    /** What the person drew is on its way to the Mate: it is being saved, whatever it said last. */
    readonly writing?: boolean;
  } | null = null,
): DesignStanding | null {
  if (moment?.away === true && mayDraw)
    return {
      ...at(
        `Saves when ${mate} is back`,
        `${mate} restarts or cannot be reached: go on drawing, nothing is lost. Asking it, pictures and tracing wait for it.`,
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
  const { saved } = design;
  if (design.movable === true)
    return {
      ...offered(`Only with ${mate}`, "Nobody else in the project sees it.", {
        does: "move",
        label: "Move to the project",
      }),
      held: true,
    };
  if (moment?.writing === true && mayDraw) return { ...at("Saving"), moving: true };
  if (saved === undefined) return null;
  if (saved._tag === "saving") return { ...at("Saving"), moving: true };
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
  const { place } = saved;
  if (place === undefined) return onlySaved();
  if (place.landing !== undefined)
    return { ...at("Merging", "It is being added to the merged code."), moving: true };
  if (place.draft !== undefined) {
    const { number, title, holds, newer } = place.draft;
    const draft = `Draft #${String(number)}`;
    if (holds && !newer)
      return place.main === "apart" || place.main === "behind"
        ? offered(`In ${draft}`, "The merged one changed too.", BRING_IN)
        : at(`In ${draft}`, `It merges with the Draft “${title}”.`);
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
      return onlySaved("It can merge once the project is set up.");
    case "new":
      return offered(
        "Not merged yet",
        drawnLast ?? "Merging adds it to the merged code, beside the setup.",
        merge,
      );
    case "ahead":
      return offered("Newer than merged", drawnLast ?? "Merging adds what was drawn since.", merge);
    case "same":
      return at("Merged");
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

/** How long what was drawn is said as saving after its answer while the Mate says nothing: the client's bound. */
export const OWN_SAVING_MS = 20_000;

/** A person's own write held as saving: the design, the save it stood at, and when it was answered. */
export interface OwnSaving {
  readonly path: string;
  readonly at: string | null;
  readonly answered: number | null;
}

/**
 * Whether what the person drew is still said as saving (`designStanding`'s `writing`): from their
 * write until the Mate itself says it saves (its word carries it from there: a Mate with steps
 * waiting never says saved), says saved anew, or says it is not saved; or, saying nothing at all,
 * for `OWN_SAVING_MS` after the answer. Another design opened lets it go. Null: not held.
 */
export function ownSaving(
  held: OwnSaving | null,
  now: {
    readonly path: string;
    readonly writing: boolean;
    readonly saved: DesignSummary["saved"] | undefined;
    readonly now: number;
  },
): OwnSaving | null {
  const { saved } = now;
  const at = saved?._tag === "saved" ? saved.at : null;
  if (now.writing)
    return held !== null && held.path === now.path && held.answered === null
      ? held
      : { path: now.path, at: held?.path === now.path ? held.at : at, answered: null };
  if (held === null || held.path !== now.path) return null;
  // The Mate's own word from the answer on: saving, not saved, or saved anew.
  if (saved?._tag !== "saved" || at !== held.at) return null;
  const answered = held.answered ?? now.now;
  return now.now - answered > OWN_SAVING_MS ? null : { ...held, answered };
}
