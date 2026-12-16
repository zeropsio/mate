/**
 * A change's one face wherever its conversation names it (a reply's `#N`, a link to its Draft's
 * address, its card, its side-panel tab and header): the glyph of the stop HQ's Work stands it at,
 * its number in that stop's ink and its title. It is read from HQ's Work verdict on the change's own
 * record, so every place recolours together as the work moves, and it is failed only where its card
 * stands failed (`draftMark`, `cardStanding`): one verdict for the token and the card, never HQ's
 * Work list of failures read a second way. A finite set: `reading` before HQ answers, `phase` at
 * one of the stops, `failed` at its stop, `ended` once it ended off the ladder: a change that closes
 * without merging is dropped (HQ's Work `ended`), and `folded` where its work went into another
 * change (`changeFolds`: folded into a Draft, or carried by its landing), which it wears the stop
 * of and names, whatever its own Work says, and leads to once that change's landing carried it.
 */
import type { HqWorkVerdict } from "@t3tools/shared/hqWork";

import {
  DROPPED_WORD,
  FAILED_WORD,
  WORK_PHASE,
  WORK_CARD_WORDS,
  WORK_PHASE_WORDS,
  type WorkStop,
} from "../phaseWords.ts";
import { type ChangeFold, foldLead } from "./changeFold.ts";
import type { WorkStanding } from "./workCard.ts";

export type ChangeTokenState = "reading" | "phase" | "failed" | "ended" | "folded";

export interface ChangeTokenFace {
  readonly state: ChangeTokenState;
  /** The stop whose glyph it wears; Backlog's open ring while its stop is not known. */
  readonly stop: WorkStop;
  readonly number: number;
  /** HQ's Work title; none before HQ answers, when the number alone names it. */
  readonly title: string | undefined;
  /** What a reader hears for its glyph. */
  readonly said: string;
  /** Carried by another's landing: that change, which a press on it leads to (`foldLead`). */
  readonly into?: number;
}

const READING_WORD = "Reading";

export function changeTokenFace(
  number: number,
  work: Pick<HqWorkVerdict, "state" | "title"> | undefined,
  /** Where its card stands, once its Mate's reading of it is read; none before. */
  card: Pick<WorkStanding, "tone"> | undefined,
  /** Its work went into another change (`changeFolds`), and that change's own face. */
  fold?: { readonly fold: ChangeFold; readonly holder: ChangeTokenFace } | undefined,
): ChangeTokenFace {
  if (fold !== undefined) {
    const { holder } = fold;
    const { carried } = fold.fold;
    const leads = foldLead(number, fold.fold);
    return {
      state: "folded",
      // The holder's stop, its own once HQ answers for it: the work stands where the holder does,
      // Merged at least where its landing carried it.
      stop:
        holder.state === "phase" || holder.state === "failed"
          ? holder.stop
          : carried === true
            ? 3
            : 1,
      number,
      title: work?.title,
      said: WORK_CARD_WORDS.foldedInto(fold.fold),
      ...(leads === number ? {} : { into: leads }),
    };
  }
  if (work === undefined || work.state === "unknown")
    return { state: "reading", stop: 0, number, title: undefined, said: READING_WORD };
  const stop = WORK_PHASE[work.state];
  if (stop === null)
    return { state: "ended", stop: 0, number, title: work.title, said: DROPPED_WORD };
  if (card?.tone === "failed")
    return { state: "failed", stop, number, title: work.title, said: FAILED_WORD };
  return { state: "phase", stop, number, title: work.title, said: WORK_PHASE_WORDS[stop] };
}
