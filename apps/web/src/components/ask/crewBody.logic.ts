/**
 * The rows of a crew at its task, one answer wherever they are drawn: its card in the conversation,
 * the crews' card in the app bar, the work's sheets and the Crew tab.
 *
 * A row stands for who works now or asks: the piece they are on, or they by name where it is none of
 * the plan's. Everything else of the plan is behind one quiet line (`rest`). As many rows stand as
 * have stood (`stood`), and never fewer than the crew's builders could fill, so no row comes or goes
 * as a piece ends: a row keeps its place for as long as what it says is worth one, and whoever starts
 * next takes a place that came free. The rows nobody is at hold what waits, then what comes next,
 * then what was finished.
 */
import type { CrewPieceTime } from "@t3tools/client-runtime/zerops/crew/crewPieceTime";
import { CREW_TASK_WORDS, CREW_WAITING_ON_YOU } from "@t3tools/client-runtime/zerops/crew/phrases";

import type { CrewOnCard } from "./crewOnCard.logic";
import { crewPieceShelves, type CrewRunPiece } from "./crewRunCard.logic";

/** One row: a piece of the plan, or someone at work on none of them. */
export interface CrewRow {
  readonly id: string;
  /** What is made; whoever is at none of the plan's pieces by name; what the crew is at before a plan. */
  readonly title: string;
  readonly piece: CrewRunPiece | null;
  /** Whose face leads it, by handle: who is at it now, else whose piece it is; `null` for nobody's. */
  readonly who: string | null;
  /** They work on it now. */
  readonly works: boolean;
  /** They wait for the reader's answer: nobody is asked by a finished piece that waits for its review. */
  readonly asks: boolean;
  /** Nobody is at it and nothing of it asks: it stands back. */
  readonly rests: boolean;
  /**
   * What they do this moment, or who they are where that is not told: each works, its ring says so.
   * Of a piece nobody is at, where it stands; `null` where its marks say it all.
   */
  readonly says: string | null;
  readonly time: CrewPieceTime | null;
}

export interface CrewBodyRows {
  readonly rows: ReadonlyArray<CrewRow>;
  /** Every other piece of the plan: what waits, what comes next, what was finished, what was not added. */
  readonly rest: ReadonlyArray<CrewRow>;
  /** The rows by id, in their places, as the next answer keeps them (`stood`). */
  readonly places: ReadonlyArray<string>;
}

const NO_PLACES: ReadonlyArray<string> = [];

/**
 * Where a piece nobody is at stands, past what its marks say: what a planned one waits for, a word for
 * one built or not added; nothing for a finished one, whose check says it.
 */
const pieceStands = (piece: CrewRunPiece): string | null =>
  piece.tone === "off"
    ? CREW_TASK_WORDS.pieceNotAdded
    : piece.done || piece.dropped
      ? null
      : piece.built || piece.begun || piece.tone !== null
        ? piece.place
        : piece.words;

export function crewBodyRows(crew: CrewOnCard, kept: ReadonlyArray<string>): CrewBodyRows {
  // Another plan's places are not this one's.
  const stood = crew.pieces.some((piece) => kept.includes(piece.id)) ? kept : NO_PLACES;
  const faces = crew.seats.flatMap((seat) => seat.faces.map((face) => ({ ...face, seat })));
  const asking = new Set(faces.flatMap((face) => (face.corner === "asks" ? [face.handle] : [])));
  const pieceRow = (piece: CrewRunPiece): CrewRow => {
    const at =
      piece.unseen === true
        ? null
        : piece.judge?.now === true
          ? piece.judge.handle
          : piece.busy
            ? piece.who
            : null;
    const open = !piece.done && !piece.dropped && !piece.built;
    const asks =
      at === null && open && (piece.tone === "attention" || (piece.begun && asking.has(piece.who)));
    return {
      id: piece.id,
      title: piece.title,
      piece,
      who: at ?? piece.judge?.handle ?? piece.who,
      works: at !== null,
      asks,
      rests: at === null && !asks && piece.tone !== "attention" && piece.tone !== "failed",
      says:
        at !== null
          ? (crew.doing[at]?.words ?? faces.find((face) => face.handle === at)?.name ?? piece.place)
          : asks && piece.tone === null
            ? CREW_WAITING_ON_YOU
            : pieceStands(piece),
      time: piece.time,
    };
  };
  const { now, next, over } = crewPieceShelves(crew.pieces);
  // A plan that waits for its Accept is read whole, in its colours: it is what its reader agrees to.
  if (now.length === 0 && next.length > 0 && next.every((piece) => piece.proposed))
    return {
      rows: crew.pieces.map((piece) => ({ ...pieceRow(piece), rests: piece.dropped })),
      rest: [],
      places: NO_PLACES,
    };
  // At rest nobody is at anything: the whole plan is behind the crew's own line.
  if (!crew.unfolds && crew.progress === null)
    return { rows: [], rest: [...now, ...next, ...over].map(pieceRow), places: NO_PLACES };

  const begun = now.map(pieceRow);
  const live = begun.filter((row) => !row.rests);
  const lead = faces.find((face) => face.seat.kind === "lead");
  // Whoever works or asks beside the plan: its lead between pieces above all, last.
  const beside = faces
    .filter(
      ({ handle, corner }) =>
        (corner === "working" || corner === "asks") && !live.some((row) => row.who === handle),
    )
    .toSorted((a, b) => Number(a === lead) - Number(b === lead))
    .map((face): CrewRow => {
      const said = crew.doing[face.handle];
      // Before there is a plan, what the crew is at is its lead's work.
      const plans = face === lead ? crew.progress : null;
      const since = plans?.startedAt ?? said?.since;
      return {
        id: `who:${face.handle}`,
        title: plans?.label ?? face.name,
        piece: null,
        who: face.handle,
        works: face.corner === "working",
        asks: face.corner === "asks",
        rests: false,
        says: said?.words ?? (plans === null ? face.seat.caption : face.name),
        time: since == null ? null : { since },
      };
    });
  // Nobody to name yet: the crew's copies are made, or its lead is only being woken.
  const run = crew.progress;
  const steps: ReadonlyArray<CrewRow> =
    run === null || beside.length > 0
      ? []
      : [
          {
            id: "crew",
            title: run.steps[run.at] ?? run.label,
            piece: null,
            who: null,
            works: crew.pulse,
            asks: false,
            rests: false,
            says: null,
            time: run.startedAt === undefined ? null : { since: run.startedAt },
          },
        ];
  const busy = [...live, ...beside, ...steps];
  const builders = crew.seats.find((seat) => seat.kind === "writer")?.faces.length ?? 0;
  const room = Math.max(stood.length, busy.length, Math.min(builders, crew.pieces.length));
  const waiting = begun.filter((row) => !live.includes(row));
  const planned = next.map(pieceRow);
  const ended = over.map(pieceRow);
  const added = ended.filter(({ piece }) => piece?.tone !== "off" && piece?.dropped !== true);
  const fill = [
    ...waiting,
    // What stands already stays: a row that ended keeps its check until someone needs its place.
    ...[...planned, ...added].filter((row) => stood.includes(row.id)),
    ...planned,
    ...added.toReversed(),
  ];
  const chosen = new Map(busy.map((row) => [row.id, row]));
  for (const row of fill) if (chosen.size < room) chosen.set(row.id, row);
  const free = [...chosen.values()].filter((row) => !stood.includes(row.id));
  const places = stood.flatMap((id) => {
    const row = chosen.get(id) ?? free.shift();
    return row === undefined ? [] : [row];
  });
  const rows = [...places, ...free];
  return {
    rows,
    rest: [...waiting, ...planned, ...ended].filter((row) => !chosen.has(row.id)),
    places: rows.map((row) => row.id),
  };
}

/** The quiet line under the rows: what comes next and how much more of it, else how much is done. */
export function crewRestWords(rest: ReadonlyArray<CrewRow>): {
  readonly label: string;
  readonly title: string | null;
  /** How many more open pieces stand behind it. */
  readonly more: number;
} | null {
  const open = rest.flatMap(({ piece }) =>
    piece === null || piece.done || piece.dropped ? [] : [piece],
  );
  const [first] = open;
  if (first !== undefined)
    return {
      label: first.built || first.begun ? first.place : CREW_TASK_WORDS.piecesNext,
      title: first.title,
      more: open.length - 1,
    };
  if (rest.length === 0) return null;
  const done = rest.filter(({ piece }) => piece?.done === true && piece.tone !== "off").length;
  return {
    label:
      done === 0 ? CREW_TASK_WORDS.piecesNotAdded(rest.length) : CREW_TASK_WORDS.piecesDone(done),
    title: null,
    more: 0,
  };
}
