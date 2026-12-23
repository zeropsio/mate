/**
 * Where a design stands on its way to everybody and into the merged code, as its canvas says it: one
 * short word, a line under it, and the one press that takes it further. A person reads no branch, no
 * save and no `main` here: a design saves by itself, merges with its Draft or by a press of its own.
 */
import type { DesignSummary } from "@t3tools/contracts";

/** What the one press does. */
export type DesignStep = "move" | "merge" | "add-to-draft";

export interface DesignStanding {
  /** Beside the design's name. */
  readonly word: string;
  /** What that means, or what the press does, in one sentence. */
  readonly line: string | null;
  readonly step: { readonly does: DesignStep; readonly label: string } | null;
  /** It moves by itself now: saving, or on its way into the merged code. */
  readonly moving: boolean;
  /** Only this Mate has it as it stands: nobody else sees it, and nothing holds it if the Mate goes. */
  readonly held: boolean;
}

const at = (word: string, line: string | null = null): DesignStanding => ({
  word,
  line,
  step: null,
  moving: false,
  held: false,
});

/**
 * `mayDraw` false: the person may only look, so no press is offered and none is explained. Null
 * where the Mate's server says nothing of it: one from before designs were the project's.
 */
export function designStanding(
  design: Pick<DesignSummary, "saved" | "movable">,
  mate: string,
  mayDraw: boolean,
): DesignStanding | null {
  const offered = (
    word: string,
    line: string,
    step: NonNullable<DesignStanding["step"]>,
  ): DesignStanding => (mayDraw ? { ...at(word, line), step } : at(word));
  const { saved } = design;
  if (design.movable === true)
    return {
      ...offered(`Only with ${mate}`, "Nobody else in the project sees it.", {
        does: "move",
        label: "Move to the project",
      }),
      held: true,
    };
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
              ? `HQ refused it${saved.answer === undefined ? "" : ` (“${saved.answer.replaceAll("_", " ")}”)`}. The design is safe with ${mate}. Contact Zerops support with that answer if it continues.`
              : `HQ doesn't answer. The design is safe with ${mate}, which tries again.`,
      ),
      held: true,
    };
  const { place } = saved;
  if (place === undefined) return at("Saved");
  if (place.landing !== undefined)
    return { ...at("Merging", "HQ is adding it to the merged code."), moving: true };
  if (place.draft !== undefined) {
    const { number, title, holds, newer } = place.draft;
    const draft = `Draft #${String(number)}`;
    if (holds && !newer) return at(`In ${draft}`, `It merges with the Draft “${title}”.`);
    return offered(
      holds ? `Newer than ${draft}` : `Not in ${draft}`,
      "Adding it sends the Draft back to review.",
      { does: "add-to-draft", label: `Add to ${draft}` },
    );
  }
  const merge = { does: "merge", label: "Merge" } as const;
  switch (place.main) {
    case "none":
      return at("Saved", "It can merge once the project is set up.");
    case "new":
      return offered(
        "Not merged yet",
        "Merging adds it to the merged code, beside the setup.",
        merge,
      );
    case "ahead":
      return offered("Newer than merged", "Merging adds what was drawn since.", merge);
    case "same":
      return at("Merged");
    case "behind":
      return at("Merged one is newer");
    case "apart":
      return at("Merged one changed too");
  }
}
