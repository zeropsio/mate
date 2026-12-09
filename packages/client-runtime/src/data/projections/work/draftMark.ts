/**
 * A Draft's mark, joined from its Mate's work reading by the same derivations its card draws from:
 * its standing line and moment (`changeStandingLine`, `changeWorkProcess`), where the card stands
 * (`cardStanding`) and, while it is open, the card's word (`changeCard`). The work door's
 * `draftMark` reads it.
 *
 * @module data/projections/work/draftMark
 */
import { changeStandingLine } from "../../../zerops/mateNextStep.ts";
import { changeCard } from "../../../zerops/work/changeCard.ts";
import { changeWorkProcess } from "../../../zerops/work/changeWork.ts";
import { cardStanding } from "../../../zerops/work/workCard.ts";
import { standingRungTone } from "../../../zerops/work/workLadder.ts";
import type { DraftMark, WorkReading } from "./index.ts";

/**
 * The mark names no time: an open Draft's card says none, so the reader's clock is never read for
 * what it answers, and the moment's own times stay as HQ said them.
 */
const UNTOLD = (iso: string) => iso;

/** One Draft's mark in its Mate's reading; `undefined` where HQ lists it nowhere or it has no steps. */
export function draftMarkOf(
  reading: WorkReading,
  own: { readonly repo: string; readonly number: number },
): DraftMark | undefined {
  const change = reading.changes.find(
    ({ repo, number }) => repo === own.repo && number === own.number,
  );
  if (change === undefined) return undefined;
  const reader = {
    mateName: reading.mate.name,
    mate: reading.mate,
    userId: reading.userId,
    person: (userId: string) => reading.people[userId],
    clock: UNTOLD,
  };
  const { live, ...facts } = change;
  const line = changeStandingLine({ ...facts, liveTag: live?.tag }, reader, reading.placement);
  if (line === undefined) return undefined;
  const { process } = changeWorkProcess(
    change,
    { step: line.step, people: line.people, presses: line.presses },
    reader,
    { ladder: reading.placement.ladder, atWork: change.atWork },
  );
  if (process === null) return undefined;
  // Neither the card's standing nor an open card's word reads the time.
  const cardReader = { person: line.people.reader, now: 0, clock: UNTOLD };
  const standing = cardStanding(process, cardReader);
  const { stop, tone, waits } = standing;
  const open = stop === 1 || stop === 2;
  // The card's word reads none of what the application offers once it is merged.
  const words = open
    ? changeCard(process, cardReader, {
        number: change.number,
        app: "",
        production: change.work?.reach?.production === true,
      }).word
    : undefined;
  const word = [words?.cause, words?.said].filter((part) => part !== undefined).join(" ");
  return {
    title: line.title,
    stop,
    tone,
    rung: standingRungTone(standing),
    waits,
    ...(word === "" ? {} : { word }),
    ...(change.atWork === true ? { atWork: true as const } : {}),
  };
}
