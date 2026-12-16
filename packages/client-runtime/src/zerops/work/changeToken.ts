/**
 * A change's one face wherever its conversation names it (a reply's `#N`, a link to its Draft's
 * address, its card, its side-panel tab and header): the glyph of the stop HQ's Work stands it at,
 * its number in that stop's ink and its title. It is read from HQ's Work verdict on the change's own
 * record, so every place recolours together as the work moves, and it is failed only where its card
 * stands failed (`draftMark`, `cardStanding`): one verdict for the token and the card, never HQ's
 * Work list of failures read a second way. A finite set: `reading` before HQ answers, `phase` at
 * one of the stops, `failed` at its stop, `ended` once it ended off the ladder: a change that closes
 * without merging is dropped (HQ's Work `ended`), and `folded` where its work goes on in another
 * Draft (`changeFolds`), which it wears the stop of, names and leads to, whatever its own Work says.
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
  /** Folded: the Draft its work goes on in, which it leads to. */
  readonly into?: number;
}

const READING_WORD = "Reading";

export function changeTokenFace(
  number: number,
  work: Pick<HqWorkVerdict, "state" | "title"> | undefined,
  /** Where its card stands, once its Mate's reading of it is read; none before. */
  card: Pick<WorkStanding, "tone"> | undefined,
  /** Folded (`changeFolds`): the Draft that holds its work, and that Draft's own face. */
  fold?: { readonly into: number; readonly holder: ChangeTokenFace } | undefined,
): ChangeTokenFace {
  if (fold !== undefined) {
    const { into, holder } = fold;
    return {
      state: "folded",
      // The holder's stop, its own once HQ answers for it: the work stands where the holder does.
      stop: holder.state === "phase" || holder.state === "failed" ? holder.stop : 1,
      number,
      title: work?.title,
      said: WORK_CARD_WORDS.foldedInto(into),
      into,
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
