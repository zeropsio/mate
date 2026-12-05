/**
 * The crew on the conversation's line: each crewmate's face and mark, then one press for the
 * crew's current run (the owner, 2026-12-02: the run's card, told in the header).
 *
 * A crewmate's face and mark are its Crew tab row's (`crewRowModel`), decided in one place
 * (`crewFace`), so a crewmate looks the same on the line, in the tab and in the menu.
 *
 * The press reads the run's card (`crewRunNow`): its count is the card's — the run's pieces in the
 * Mate's code against the run's pieces — and what it says waits on the reader is what the card's
 * one press is about, so the header and the card never disagree. The card and the press's popover
 * say both the same way too: one line of how far the run is (`crewRunProgressLine`) and one row of
 * what waits on the reader, else what the count cannot say (`crewRunNotice`).
 *
 * Pure: the threads' facts and the run's card are handed in.
 */
import type { CrewView } from "@t3tools/client-runtime/zerops/projections/crew";
import {
  CREW_MINI_NEEDS_WORD,
  CREW_WRAPPING_UP,
} from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewSnapshot } from "@t3tools/contracts";
import type { MateTintId } from "@t3tools/shared/brand";

import { CREW_CARD_WORDS } from "../../ask/crewCard.logic";
import type {
  CrewRunCard,
  CrewRunPhase,
  CrewRunPress,
  CrewRunSay,
  CrewRunWait,
} from "../../ask/crewRunCard.logic";
import {
  type CrewMark,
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
 * The line's one press after the faces. `waits`: amber, with the face of whom it is about and what
 * waits on the reader in words — the face alone where the header is narrow. `quiet`: how far the
 * run is — a meter and its two figures once it has pieces, a word before. `label`: what it says,
 * whole, on hover.
 */
export type CrewStripPress =
  | {
      readonly look: "waits";
      /**
       * Whose it is: `run`, the run's own, in its card's words; `crew`, a crewmate outside the run's
       * pieces (or with no run), whose faces the popover heads with their marks.
       */
      readonly from: "run" | "crew";
      /** Who outside the run needs the reader, and for what; `null` where the run waits. */
      readonly asked: CrewStripAsked | null;
      readonly words: string;
      /** The crewmate it is about; `null` with none, where the words stand at every width. */
      readonly face: CrewStripFace | null;
      readonly label: string;
    }
  | {
      readonly look: "quiet";
      /** The run's pieces in the Mate's code against the run's pieces; `null` before any. */
      readonly meter: { readonly inCode: number; readonly total: number } | null;
      readonly words: string;
      readonly label: string;
    };

/** A crewmate's face on the press, red-marked where something of it broke. */
export interface CrewStripFace {
  readonly handle: string;
  readonly tint: MateTintId;
  readonly broke: boolean;
}

/**
 * What crewmates outside the run need of the reader, for the popover: the first two, each by name
 * in its row's own words, how many more, and the first one's own press where its row has one.
 */
export interface CrewStripAsked {
  readonly lines: ReadonlyArray<{
    readonly handle: string;
    readonly name: string;
    readonly tint: MateTintId;
    readonly words: string;
    /** Its seat's mark: amber waits on the reader, red is broken. */
    readonly mark: CrewMark;
  }>;
  readonly more: number;
  /** The press its row offers — the answer box, the review, the copy rebuilt; `null` for none. */
  readonly press: CrewRunPress | null;
}

/** The lines the popover names before "and N more". */
const ASKED_SHOWN = 2;

/** A seat's mark said in its row's own words, and the press its row offers for it. */
function askedOf(
  model: CrewRowModel,
  acts: boolean,
): { readonly words: string | null; readonly press: CrewRunPress | null } {
  const need = model.needs[0];
  if (need === undefined) {
    // A broken copy no need names: the row's red line, and the card's Try again.
    const broken = model.line3?.tone === "failed" ? model.line3.text : null;
    return {
      words: broken,
      press:
        broken === null || !acts
          ? null
          : {
              kind: "command",
              command: { _tag: "rebuildCopy", handle: model.handle },
              label: CREW_CARD_WORDS.retry,
              does: "Asks for its copy of the code once more.",
              variant: "primary",
              disabled: false,
            },
    };
  }
  const offered = (label: string, does: string) => ({
    label,
    does,
    variant: "primary" as const,
    disabled: false,
  });
  const action = acts ? need.actions[0] : undefined;
  const press: CrewRunPress | null =
    action === undefined
      ? null
      : action.kind === "review"
        ? { kind: "review", taskId: action.taskId, ...offered(action.label, action.line) }
        : action.kind === "answer"
          ? { kind: "tab", ...offered(action.label, action.line) }
          : action.kind === "command"
            ? { kind: "command", command: action.command, ...offered(action.label, action.line) }
            : null;
  return { words: need.line.text, press };
}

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
 * How far a run is, on one line: its pieces in the Mate's code against its pieces ("10/11", "in
 * Juno's code"), then the run's state in a word — "Finished", "Paused" — or, while it works, how
 * many pieces are being built. Before any piece, the state alone; `null` for a card with no run.
 */
export interface CrewRunProgressLine {
  readonly meter: { readonly inCode: number; readonly total: number } | null;
  /** Where the pieces counted are: "in Juno's code". */
  readonly place: string;
  readonly state: string | null;
}

export function crewRunProgressLine(card: CrewRunCard): CrewRunProgressLine | null {
  const progress = card.progress;
  if (progress === null) return null;
  const state =
    card.standing ??
    PHASE_WORD[card.phase] ??
    (progress.building === 0 ? null : `${progress.building} building`);
  return {
    meter: progress.total === 0 ? null : { inCode: progress.inCode, total: progress.total },
    place: progress.place,
    state,
  };
}

/**
 * The one row under a run's head: what waits on the reader, by whom it is about, in its own words
 * where they say more than what it is ("Pax asks: …"), else the card's sentence; `null` for none.
 */
export function crewRunNotice(card: CrewRunCard): CrewRunSay | null {
  const waits = card.waits;
  if (waits === null) return card.say;
  return { tone: "waiting", words: waits.words ?? crewRunWaitWords(waits), face: waits.face };
}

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
  /** The reader may run the crew: its rows' presses are theirs to press. */
  readonly acts: boolean;
}): CrewStripPress | null {
  const { card, watching } = input;
  // The seats that wear a mark, in the crew's order: what of the crew needs this reader.
  const marked = watching ? [] : [...input.models.values()].filter((model) => model.mark !== null);
  if (card?.waits != null && !watching) {
    const words = crewRunWaitWords(card.waits);
    const face = card.roster.find((each) => each.handle === card.waits?.face);
    return {
      look: "waits",
      from: "run",
      asked: null,
      words,
      face:
        face === undefined
          ? null
          : { handle: face.handle, tint: face.tint, broke: face.state === "broke" },
      label: words,
    };
  }
  if (marked.length > 0) {
    const said = marked.map((model) => ({ model, ...askedOf(model, input.acts) }));
    const lines = said
      .flatMap(({ model, words }) =>
        words === null || model.mark === null
          ? []
          : [
              {
                handle: model.handle,
                name: model.name,
                tint: model.tint,
                words,
                mark: model.mark,
              },
            ],
      )
      .slice(0, ASKED_SHOWN);
    const first = said.find(({ words }) => words !== null) ?? said[0]!;
    return {
      look: "waits",
      from: "crew",
      asked: { lines, more: marked.length - lines.length, press: first.press },
      words: CREW_MINI_NEEDS_WORD,
      face: {
        handle: first.model.handle,
        tint: first.model.tint,
        broke: first.model.mark === "failed",
      },
      label: `${first.model.name} · ${CREW_MINI_NEEDS_WORD}`,
    };
  }
  if (card === null) return null;
  const line = crewRunProgressLine(card);
  const word = card.standing ?? PHASE_WORD[card.phase];
  if (line?.meter != null) {
    const { inCode, total } = line.meter;
    const figures = `${inCode} of ${total} ${total === 1 ? "piece is" : "pieces are"} ${line.place}`;
    return {
      look: "quiet",
      meter: line.meter,
      words: `${inCode}/${total}`,
      label: line.state === null ? figures : `${figures} · ${line.state}`,
    };
  }
  if (word === undefined) return null;
  return { look: "quiet", meter: null, words: word, label: word };
}
