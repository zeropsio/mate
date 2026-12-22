/**
 * A Draft's mark, joined from its Mate's work reading by the same derivations its card draws from:
 * its standing line and moment (`changeStandingLine`, `changeWorkProcess`), where the card stands
 * (`cardStanding`) and, while it is open, the card's word (`changeCard`), else the step's own; none
 * where the step is the reader's and the card says it with a press alone. The work door's
 * `draftMark` reads it.
 *
 * @module data/projections/work/draftMark
 */
import { changeStandingLine } from "../../../zerops/mateNextStep.ts";
import { workPhaseLine } from "../../../zerops/phaseWords.ts";
import { changeCard } from "../../../zerops/work/changeCard.ts";
import { changeWorkProcess } from "../../../zerops/work/changeWork.ts";
import { cardStanding, type DraftMotion } from "../../../zerops/work/workCard.ts";
import { changeHoldRepo, sharedHold } from "../../../zerops/work/workStep.ts";
import { standingRungTone } from "../../../zerops/work/workLadder.ts";
import type { DraftMark, WorkReading } from "./index.ts";

/**
 * The mark names no time: an open Draft's card says none, so the reader's clock is never read for
 * what it answers, and the moment's own times stay as HQ said them.
 */
const UNTOLD = (iso: string) => iso;

const numbered = ({ number }: { readonly number: number }) => `#${String(number)}`;

/** One Draft's mark in its Mate's reading; `undefined` where HQ lists it nowhere or it has no steps. */
export function draftMarkOf(reading: WorkReading, own: number): DraftMark | undefined {
  const change = reading.changes.find(({ number }) => number === own);
  if (change === undefined) return undefined;
  const reader = {
    mateName: reading.mate.name,
    mate: reading.mate,
    userId: reading.userId,
    person: (userId: string) => reading.people[userId],
    clock: UNTOLD,
  };
  const { releases, ...facts } = change;
  const line = changeStandingLine(
    { ...facts, liveTag: releases?.live?.tag },
    reader,
    reading.placement,
  );
  if (line === undefined) return undefined;
  const { process } = changeWorkProcess(
    change,
    { step: line.step, people: line.people, presses: line.presses },
    reader,
    { ladder: reading.placement.ladder, atWork: change.atWork, crew: change.crew },
  );
  if (process === null) return undefined;
  // Neither the card's standing nor an open card's word reads the time.
  const cardReader = { person: line.people.reader, now: 0, clock: UNTOLD };
  const standing = cardStanding(process);
  const { stop, tone, waits } = standing;
  const open = stop === 1 || stop === 2;
  // The card's status short, as its folded row says it; the Drafts it only includes are the card's.
  const card = open ? changeCard(process, cardReader) : undefined;
  const status = card?.status;
  const includes = card?.now.is === "yours" && card.now.note?.is === "includes";
  const said = [
    status?.short?.wrong ?? status?.wrong,
    includes
      ? undefined
      : [status?.short?.says ?? status?.says, ...(status?.drafts ?? []).map(numbered)]
          .filter((part) => part !== undefined)
          .join(" "),
  ]
    .filter((part) => part !== undefined && part !== "")
    .join(" · ");
  // Where the step is the reader's, an open card says it with its press alone, and the mark says
  // that it waits on them: it carries no word of the act (Ready to accept, Ready to merge).
  const word = said === "" && open && !waits ? workPhaseLine(line.step) : said;
  // Its step's press is the reader's and frees every Draft its repository holds alike.
  const action = line.step.primary?.action;
  const repo = changeHoldRepo(change);
  const hold =
    open &&
    action !== undefined &&
    "kind" in action &&
    action.kind === "reconnect" &&
    repo !== undefined
      ? sharedHold(action.kind, repo)
      : undefined;
  // Its card's moment: an Accept's check that runs, or a merge under way before main holds it.
  const motion: DraftMotion | undefined =
    process.at === "checking"
      ? "checking"
      : (process.at === "checked" || process.at === "setup") && process.merging === true
        ? "merging"
        : undefined;
  return {
    title: line.title,
    stop,
    tone,
    rung: standingRungTone(standing),
    waits,
    ...(word === "" ? {} : { word }),
    ...(change.atWork === undefined ? {} : { atWork: true as const }),
    ...(motion === undefined ? {} : { motion }),
    ...(line.step.cell === "D12" ? { mateUpdate: true as const } : {}),
    ...(hold === undefined ? {} : { hold }),
  };
}
