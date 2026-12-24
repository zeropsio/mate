/**
 * What the crew told a crewmate in the middle of its turn, for whoever reads its conversation: the
 * pieces that went into the code it builds on, or somebody's words to it. What the engine tells the
 * agent to do about it is the agent's alone. Pure.
 */
import type { CrewCardLink } from "@t3tools/contracts";
import { crewLandedTitles } from "@t3tools/shared/crewPieces";

export type CrewTold =
  /** Pieces that went into the Mate's code, by their titles. */
  | { readonly kind: "landed"; readonly titles: ReadonlyArray<string> }
  /** Words to it, by the crewmate who wrote them; `null` where the crew itself did. */
  | { readonly kind: "said"; readonly by: string | null; readonly words: string };

export function crewToldOf(card: {
  readonly title: string;
  readonly text: string;
  readonly typed?: { readonly links: ReadonlyArray<CrewCardLink> } | undefined;
}): CrewTold {
  const titles = crewLandedTitles(card.text);
  if (titles.length > 0) return { kind: "landed", titles };
  const from = card.typed?.links.find((link) => link.kind === "crewmate");
  return {
    kind: "said",
    by: from?.kind === "crewmate" ? from.handle : null,
    words: card.text.trim() === "" ? card.title : card.text.trim(),
  };
}
