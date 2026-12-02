/**
 * The crew on the conversation's line: each crewmate's face and mark, then one press for the
 * crew's current run (the owner, 2026-12-02: the run's card, told in the header).
 *
 * A crewmate's face and mark are its Crew tab row's (`crewRowModel`), decided in one place
 * (`crewFace`), so a crewmate looks the same on the line, in the tab and in the menu.
 *
 * The press reads the run's card (`crewRunNow`): its count is the card's — the run's pieces in the
 * Mate's code against the run's pieces — and what it says waits on the reader is what the card's
 * one press is about, so the header and the card never disagree.
 *
 * Pure: the threads' facts and the run's card are handed in.
 */
import type { CrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import {
  CREW_MINI_NEEDS_WORD,
  CREW_WRAPPING_UP,
  crewPossessive,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewSnapshot } from "@t3tools/contracts";

import type { CrewRunCard, CrewRunPhase, CrewRunWait } from "../../ask/crewRunCard.logic";
import {
  crewNeedsByHandle,
  crewRowModel,
  type CrewRowModel,
  type CrewRowThread,
} from "./CrewRows.logic";

/** Each crewmate's Crew tab row, by handle: what its face, its mark and its needs are read from. */
export function crewStripModels(input: {
  readonly snapshot: CrewSnapshot;
  readonly view: Pick<CrewView, "crewmates" | "lead" | "personLands">;
  readonly threadOf: (handle: string) => CrewRowThread;
  readonly mateName: string;
}): ReadonlyMap<string, CrewRowModel> {
  const needs = crewNeedsByHandle(input.snapshot.attention, input.snapshot.crewmates);
  return new Map(
    input.view.crewmates.map((row) => [
      row.crewmate.handle,
      crewRowModel({
        row,
        snapshot: input.snapshot,
        view: input.view,
        thread: input.threadOf(row.crewmate.handle),
        attention: needs.get(row.crewmate.handle) ?? [],
        mateName: input.mateName,
      }),
    ]),
  );
}

/**
 * The line's one press after the faces. `waits`: amber, with what waits on the reader in words,
 * or only how many where the header is narrow. `quiet`: how far the run is — a meter and its two
 * figures once it has pieces, a word before. `label`: what it says, whole, on hover.
 */
export type CrewStripPress =
  | {
      readonly look: "waits";
      /**
       * Whose it is: `run`, the run's own, in its card's words; `crew`, a crewmate outside the run's
       * pieces (or with no run), whose faces the popover heads with their marks.
       */
      readonly from: "run" | "crew";
      readonly words: string;
      readonly count: number;
      readonly label: string;
    }
  | {
      readonly look: "quiet";
      /** The run's pieces in the Mate's code against the run's pieces; `null` before any. */
      readonly meter: { readonly inCode: number; readonly total: number } | null;
      readonly words: string;
      /** The words' dot pulses: the crew is at it, before any piece. */
      readonly busy: boolean;
      readonly label: string;
    };

/**
 * What waits, in the fewest words: the same thing the run's card's press is about, as the header's
 * press and the composer's dock (`crewRunDock`) both say it.
 */
export function crewRunWaitWords(waits: CrewRunWait): string {
  switch (waits.kind) {
    case "plan":
      return "Plan to start";
    case "review":
      return `${waits.pieces} to review`;
    case "asks":
      return `${waits.who} asks`;
    case "fails":
      return "A check fails";
    case "stuck":
      return "A piece is stuck";
    case "copy":
      return "A copy failed";
    case "paused":
      return "Paused";
    case "limit":
      return "At its limit";
    case "late":
      return "A copy is late";
  }
}

/** Where the run stands in a word while it works; once it no longer does, the card's (`standing`). */
const PHASE_WORD: Readonly<Partial<Record<CrewRunPhase, string>>> = {
  starting: "Starting",
  late: "Starting",
  planning: "Planning",
  paused: "Paused",
  limit: "At its limit",
  finishing: CREW_WRAPPING_UP,
};

/**
 * The press, or `null` while the crew has no run and nothing of it needs the reader. It turns amber
 * exactly while a seat wears a mark that needs this reader, or the run's card waits on them, so the
 * header never says two things: the run's words where the run waits, else "Needs you" and who. A
 * reader who only watches gets the quiet look, and their seats no "needs you" mark.
 */
export function crewStripPress(input: {
  /** The crew's current run as its card draws it (`crewRunNow`); `null` with none. */
  readonly card: CrewRunCard | null;
  /** Each crewmate's Crew tab row (`crewStripModels`): the seats' faces and marks. */
  readonly models: ReadonlyMap<string, CrewRowModel>;
  readonly watching: boolean;
  readonly mateName: string;
}): CrewStripPress | null {
  const { card, watching } = input;
  // The seats that wear a mark: what of the crew needs this reader, whoever's it is.
  const marked = watching
    ? 0
    : [...input.models.values()].filter((model) => model.mark !== null).length;
  if (card?.waits != null && !watching) {
    const words = crewRunWaitWords(card.waits);
    return { look: "waits", from: "run", words, count: card.waits.count, label: words };
  }
  if (marked > 0)
    return {
      look: "waits",
      from: "crew",
      words: CREW_MINI_NEEDS_WORD,
      count: marked,
      label: CREW_MINI_NEEDS_WORD,
    };
  if (card === null) return null;
  const word = card.standing ?? PHASE_WORD[card.phase];
  if (card.total > 0) {
    const inCode = card.lanes?.find((lane) => lane.id === "code")?.marks.length ?? 0;
    const figures = `${inCode} of ${card.total} ${card.total === 1 ? "piece is" : "pieces are"} in ${crewPossessive(input.mateName)} code`;
    return {
      look: "quiet",
      meter: { inCode, total: card.total },
      words: `${inCode}/${card.total}`,
      busy: false,
      label: word === undefined ? figures : `${figures} · ${word}`,
    };
  }
  if (word === undefined) return null;
  const busy = card.phase === "starting" || card.phase === "planning";
  return { look: "quiet", meter: null, words: word, busy, label: word };
}
