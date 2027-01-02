/**
 * A Draft's mark, joined from its Mate's work reading by the same derivations its card draws from:
 * its standing line and moment (`changeMomentOf`), where the card stands
 * (`cardStanding`) and, while it is open, the card's word (`changeCard`), else the step's own; none
 * where the step is the reader's and the card says it with a press alone. The work door's
 * `draftMark` reads it.
 *
 * @module data/projections/work/draftMark
 */
import { changeGithubFree, githubFreeMove } from "../../../zerops/standingTable.ts";
import { workPhaseLine } from "../../../zerops/phaseWords.ts";
import { changeCard } from "../../../zerops/work/changeCard.ts";
import { changeNow } from "../../../zerops/work/changeNow.ts";
import { cardStanding } from "../../../zerops/work/workCard.ts";
import { heldRepositoryOf, sharedHold } from "../../../zerops/work/workStep.ts";
import { standingRungTone } from "../../../zerops/work/workLadder.ts";
import { changeMomentOf } from "./changeMoment.ts";
import type { DraftMark, WorkReading } from "./index.ts";

/**
 * The mark names no time: an open Draft's card says none, so the reader's clock is never read for
 * what it answers, and the moment's own times stay as HQ said them.
 */
const UNTOLD = (iso: string) => iso;

const numbered = ({ number }: { readonly number: number }) => `#${String(number)}`;

/** One Draft's mark in its Mate's reading; `undefined` where HQ lists it nowhere or it has no steps. */
export function draftMarkOf(reading: WorkReading, own: number): DraftMark | undefined {
  const moment = changeMomentOf(reading, own);
  if (moment === undefined) return undefined;
  const { change, line, process } = moment;
  const { display } = line.status;
  const { state } = line.step;
  if (display && (state === "making" || state === "checked")) {
    const repo = change.said?.facts.repos?.[0];
    const freeing = changeGithubFree(change);
    const hold = freeing?.mine && repo ? sharedHold(freeing.move, repo) : undefined;
    return {
      title: line.title,
      named: {
        source: line.source,
        ink: line.ink,
        rung: line.rung,
        status: line.status,
        words: line.words,
      },
      // Where its step is the reader's the mark says so itself: a word stands only for what went
      // wrong, and for work that goes on beside the reader's press.
      ...((!line.waits ||
        display.moving ||
        display.tone === "danger" ||
        display.tone === "warning") && {
        word: display.label,
      }),
      stop: state === "making" ? 1 : 2,
      tone: line.rung === "failed" ? "failed" : line.waits ? "attention" : "busy",
      rung: line.rung,
      waits: line.waits,
      now: "said",
      ...(hold && { hold }),
    };
  }
  // Neither the card's standing nor an open card's word reads the time.
  const cardReader = { person: line.people.reader, now: 0, clock: UNTOLD };
  const standing = cardStanding(process);
  const { stop, tone, waits } = standing;
  const open = stop === 1 || stop === 2;
  // The card's status short, as its folded row says it; the Drafts it only includes are the card's.
  const card = open ? changeCard(process, cardReader) : undefined;
  const status = card?.status;
  const said = [
    status?.short?.wrong ?? status?.wrong,
    [status?.short?.says ?? status?.says, ...(status?.drafts ?? []).map(numbered)]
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
  const repo = heldRepositoryOf(change);
  const move = action && "kind" in action ? githubFreeMove(action.kind) : undefined;
  const hold =
    open && move !== undefined && repo !== undefined ? sharedHold(move, repo) : undefined;
  return {
    title: line.title,
    stop,
    tone,
    now: (card?.now ?? changeNow(process)).is,
    rung: standingRungTone(standing),
    waits,
    ...(word === "" ? {} : { word }),
    ...(hold === undefined ? {} : { hold }),
  };
}
