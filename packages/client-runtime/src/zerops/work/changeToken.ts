/**
 * A change's one face wherever its conversation names it (a reply's `#N`, a link to its Draft's
 * address, its card, its side-panel tab and header): the glyph of the stop HQ's Work stands it at,
 * its number in that stop's ink and its title. It is read from HQ's Work verdict on the change's own
 * record, so every place recolours together as the work moves. A finite set: `reading` before HQ
 * answers, `phase` at one of the stops, `failed` at its stop, `ended` once it ended off the ladder.
 */
import type { HqWorkVerdict } from "@t3tools/shared/hqWork";

import {
  FAILED_WORD,
  WORK_ENDED_WORD,
  WORK_PHASE,
  WORK_PHASE_WORDS,
  type WorkStop,
} from "../phaseWords.ts";

export type ChangeTokenState = "reading" | "phase" | "failed" | "ended";

export interface ChangeTokenFace {
  readonly state: ChangeTokenState;
  /** The stop whose glyph it wears; Backlog's open ring while its stop is not known. */
  readonly stop: WorkStop;
  readonly number: number;
  /** HQ's Work title; none before HQ answers, when the number alone names it. */
  readonly title: string | undefined;
  /** What a reader hears for its glyph. */
  readonly said: string;
}

const READING_WORD = "Reading";

export function changeTokenFace(
  number: number,
  work: Pick<HqWorkVerdict, "state" | "title" | "failed"> | undefined,
): ChangeTokenFace {
  if (work === undefined || work.state === "unknown")
    return { state: "reading", stop: 0, number, title: undefined, said: READING_WORD };
  const stop = WORK_PHASE[work.state];
  if (stop === null)
    return { state: "ended", stop: 0, number, title: work.title, said: WORK_ENDED_WORD };
  if ((work.failed?.length ?? 0) > 0)
    return { state: "failed", stop, number, title: work.title, said: FAILED_WORD };
  return { state: "phase", stop, number, title: work.title, said: WORK_PHASE_WORDS[stop] };
}
