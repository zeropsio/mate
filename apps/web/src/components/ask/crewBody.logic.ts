/**
 * The rows of a crew at its task, one answer wherever they are drawn: its card in the conversation,
 * the crews' card in the app bar, the work's sheets and the Crew tab.
 *
 * A row is a place. One stands for whoever works now or asks: the piece they are on, or what their
 * seat is at where it is none of the plan's; its lead's only while nobody is at a piece, or where
 * it asks. As many stand as have stood (`stood`), never fewer than the crew's builders could fill,
 * and one more for what is being checked: a row keeps its place for as long as what it says is
 * worth one, a finished piece until whoever starts next takes it, and as a run starts a builder's
 * first piece holds theirs. So no row comes or goes as a piece ends, or as its lead speaks. Under
 * them stand the next pieces nobody is at (`next`), and the rest of the plan is folded (`later`,
 * `over`).
 */
import type { CrewPieceTime } from "@t3tools/client-runtime/zerops/crew/crewPieceTime";
import {
  CREW_TASK_WORDS,
  CREW_WAITING_ON_YOU,
  CREW_WRAPPING_UP,
} from "@t3tools/client-runtime/zerops/crew/phrases";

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
  /** They are at it as the one who reviews it. */
  readonly reviews: boolean;
  /** They built it and its checks run, which nobody of the crew is at. */
  readonly checks: boolean;
  /** They wait for the reader's answer: nobody is asked by a finished piece that waits for its review. */
  readonly asks: boolean;
  /** Nobody is at it and nothing of it asks: it stands back. */
  readonly rests: boolean;
  /**
   * What they do this moment, `null` where that is not told: the row names them, and its ring says
   * they work. Of a piece nobody is at, where it stands.
   */
  readonly says: string | null;
  readonly time: CrewPieceTime | null;
}

/** Something of it waits on the reader: what they are asked, or a piece ready for their review. */
export const crewRowWaits = ({ asks, piece, works }: CrewRow): boolean =>
  asks || (piece?.tone === "attention" && !works);

export interface CrewBodyRows {
  readonly rows: ReadonlyArray<CrewRow>;
  /** The pieces that come next, the first of those nobody is at. */
  readonly next: ReadonlyArray<CrewRow>;
  /** Every open piece after those. */
  readonly later: ReadonlyArray<CrewRow>;
  /** What was finished, then what was not added. */
  readonly over: ReadonlyArray<CrewRow>;
  /** The rows by id, in their places, as the next answer keeps them (`stood`). */
  readonly places: ReadonlyArray<string>;
}

const NO_PLACES: ReadonlyArray<string> = [];
/** So many of the next pieces stand under the rows; more of them is the plan, a press away. */
const NEXT_SHOWN = 3;

/** What someone of `kind` is at while it is none of the plan's pieces. */
export const crewSeatAt = (kind: CrewOnCard["seats"][number]["kind"]): string =>
  kind === "lead"
    ? CREW_TASK_WORDS.atPlan
    : kind === "reader"
      ? CREW_TASK_WORDS.atReview
      : CREW_TASK_WORDS.offPlan;

const notAdded = ({ piece }: CrewRow): boolean => piece?.tone === "off" || piece?.dropped === true;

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
  // An ask is one: of everything an asker has begun, the piece it is about, else the first.
  const askedOn = new Set(
    [...asking].flatMap((handle) => {
      const own = crew.pieces.filter(
        (piece) => piece.who === handle && !piece.done && !piece.dropped && !piece.built,
      );
      const on =
        own.find((piece) => piece.tone === "attention") ?? own.find((piece) => piece.begun);
      return on === undefined ? [] : [on.id];
    }),
  );
  const pieceRow = (piece: CrewRunPiece): CrewRow => {
    const at =
      piece.unseen === true
        ? null
        : piece.judge?.now === true
          ? piece.judge.handle
          : piece.busy
            ? piece.who
            : null;
    const asks =
      at === null && (askedOn.has(piece.id) || (piece.tone === "attention" && !piece.built));
    return {
      id: piece.id,
      title: piece.title,
      piece,
      who: at ?? piece.judge?.handle ?? piece.who,
      works: at !== null,
      reviews: at !== null && at === piece.judge?.handle,
      checks: at !== null && at !== piece.judge?.handle && piece.built,
      asks,
      rests: at === null && !asks && piece.tone !== "attention" && piece.tone !== "failed",
      says:
        at !== null
          ? (crew.doing[at]?.words ?? null)
          : asks && piece.tone === null
            ? CREW_WAITING_ON_YOU
            : pieceStands(piece),
      time: piece.time,
    };
  };
  const shelves = crewPieceShelves(crew.pieces);
  // In the plan's order, whoever asks among them too: a question never moves a row.
  const now = crew.pieces.filter((piece) => shelves.now.includes(piece));
  const ended = shelves.over
    .map(pieceRow)
    .toSorted((a, b) => Number(notAdded(a)) - Number(notAdded(b)));
  // A plan that waits for its Accept is read whole, in its colours: it is what its reader agrees to.
  if (now.length === 0 && shelves.next.length > 0 && shelves.next.every((piece) => piece.proposed))
    return {
      rows: [],
      next: crew.pieces.map((piece) => ({ ...pieceRow(piece), rests: piece.dropped })),
      later: [],
      over: [],
      places: NO_PLACES,
    };
  // At rest nobody is at anything: the whole plan is behind the crew's own line.
  if (!crew.unfolds && crew.progress === null)
    return {
      rows: [],
      next: [],
      later: [...now, ...shelves.next].map(pieceRow),
      over: ended,
      places: NO_PLACES,
    };

  const begun = now.map(pieceRow);
  // What is being checked stands where what waits does: its builder's next piece has the place.
  const live = begun.filter((row) => !row.rests && !row.checks);
  const told = new Set(begun.flatMap((row) => (row.rests || row.who === null ? [] : [row.who])));
  const lead = faces.find((face) => face.seat.kind === "lead");
  const built = live.some((row) => row.works);
  // Whoever works or asks beside the plan, last. Its lead has a row while nobody is at a piece, and
  // where it asks: beside pieces being worked on, the ring on its face says it works, for a row of
  // its own would come and go with every word it has for a builder.
  const beside = faces
    .filter(
      (face) =>
        (face.corner === "working" || face.corner === "asks") &&
        !told.has(face.handle) &&
        (face !== lead || face.corner === "asks" || !built),
    )
    .toSorted((a, b) => Number(a === lead) - Number(b === lead))
    .map((face): CrewRow => {
      const said = crew.doing[face.handle];
      // Before there is a plan, what the crew is at is its lead's work.
      const plans = face === lead ? crew.progress : null;
      const since = plans?.startedAt ?? said?.since;
      return {
        id: `who:${face.handle}`,
        title:
          plans?.label ??
          (face === lead && crew.end?.kind === "meter" && crew.end.last !== undefined
            ? crew.end.last.word
            : crewSeatAt(face.seat.kind)),
        piece: null,
        who: face.handle,
        works: face.corner === "working",
        reviews: false,
        checks: false,
        asks: face.corner === "asks",
        rests: false,
        says: face.corner === "asks" ? CREW_WAITING_ON_YOU : (said?.words ?? null),
        time: since == null ? null : { since },
      };
    });
  // What the crew is at before its pieces or after them. Its plan and its wrapping up are its lead's,
  // between two of the lead's turns too; nobody is named while its copies are made.
  const run = crew.progress;
  const leads =
    lead !== undefined &&
    (run?.label === CREW_TASK_WORDS.planning || run?.label === CREW_WRAPPING_UP);
  const steps: ReadonlyArray<CrewRow> =
    run === null || beside.length > 0
      ? []
      : [
          {
            id: leads ? `who:${lead.handle}` : "crew",
            title: run.steps[run.at] ?? run.label,
            piece: null,
            who: leads ? lead.handle : null,
            works: crew.pulse,
            reviews: false,
            checks: false,
            asks: false,
            rests: false,
            says: null,
            time: run.startedAt === undefined ? null : { since: run.startedAt },
          },
        ];
  const busy = [...live, ...beside, ...steps];
  const builders = crew.seats.find((seat) => seat.kind === "writer")?.faces.length ?? 0;
  const waiting = begun.filter((row) => !live.includes(row));
  const room = Math.max(
    busy.length,
    Math.min(builders, crew.pieces.length),
    Math.min(busy.length + waiting.length, builders + 1),
  );
  const planned = shelves.next.map(pieceRow);
  // What was finished, the last first.
  const added = ended.filter((row) => !notAdded(row)).toReversed();
  const known = new Map([...busy, ...waiting, ...added, ...planned].map((row) => [row.id, row]));
  const working = new Set(busy.map(({ id }) => id));
  const starting = busy.filter(({ id }) => !stood.includes(id));
  /** The first of those starting that is `who`'s, taken from them. */
  const starts = (who: string | null | undefined): CrewRow | undefined => {
    const index = who == null ? -1 : starting.findIndex((row) => row.who === who);
    return index < 0 ? undefined : starting.splice(index, 1)[0];
  };
  // A place is its person's: whoever starts takes the place their own last piece left, and what
  // nobody is at stays where it stood.
  const places: Array<{ row: CrewRow | undefined; held: boolean }> = stood.map((id) => {
    const row = known.get(id);
    if (row !== undefined && working.has(id)) return { row, held: true };
    const next = starts(row?.piece?.who ?? row?.who);
    return next === undefined ? { row, held: false } : { row: next, held: true };
  });
  // Whoever else starts takes a place nobody is at: an empty one, else one a finished piece kept,
  // else one of a piece that waits; a builder's first piece keeps theirs, and the row is new.
  for (const row of starting) {
    const free = places.filter((place) => !place.held);
    const place =
      free.find((each) => each.row === undefined) ??
      free.find((each) => each.row?.piece?.done === true) ??
      free.find((each) => each.row !== undefined && waiting.includes(each.row));
    if (place === undefined) places.push({ row, held: true });
    else Object.assign(place, { row, held: true });
  }
  const has = new Set(places.flatMap(({ row }) => (row === undefined ? [] : [row.id])));
  const whose = new Set(places.map(({ row }) => row?.who));
  /** Puts `row` where a place stands empty, else in a new one where `grows`. */
  const put = (row: CrewRow, grows: boolean): void => {
    const empty = places.find((place) => place.row === undefined);
    if (empty === undefined && !grows) return;
    if (empty === undefined) places.push({ row, held: false });
    else empty.row = row;
    has.add(row.id);
    whose.add(row.who);
  };
  // What is being checked has a place of its own beside its builder's next piece.
  for (const row of waiting) if (!has.has(row.id)) put(row, places.length < room);
  // A place left empty, and a card drawn for the first time, is filled by whoever has no row yet:
  // with the last piece they finished, and as a run starts with the first one they will take.
  const first = stood.length === 0;
  for (const row of added)
    if (!has.has(row.id) && !whose.has(row.who)) put(row, first && room > places.length);
  for (const row of planned)
    if (!has.has(row.id) && !whose.has(row.who)) put(row, room > places.length);
  // Everyone has one: another finished piece fills it, and never makes a standing card taller.
  for (const row of added) if (!has.has(row.id)) put(row, first && room > places.length);
  const rows = places.flatMap(({ row }) => (row === undefined ? [] : [row]));
  const open = [...waiting, ...planned].filter((row) => !has.has(row.id));
  return {
    rows,
    next: open.slice(0, NEXT_SHOWN),
    later: open.slice(NEXT_SHOWN),
    over: ended.filter((row) => !has.has(row.id)),
    places: rows.map((row) => row.id),
  };
}

/**
 * The line that folds the rest of the plan: what is behind it, group by group. Its pieces done are
 * counted as the meter over it counts them, those whose rows still stand included, so the card
 * says one number of them.
 */
export function crewFoldWords({
  rows,
  later,
  over,
}: Pick<CrewBodyRows, "rows" | "later" | "over">): string | null {
  const off = over.filter(notAdded).length;
  const folded = over.length - off;
  const stand = rows.filter((row) => row.piece?.done === true && !notAdded(row)).length;
  const words = [
    later.length === 0 ? null : CREW_TASK_WORDS.foldedLater(later.length),
    folded === 0 ? null : CREW_TASK_WORDS.foldedDone(folded + stand),
    off === 0 ? null : CREW_TASK_WORDS.foldedNotAdded(off),
  ].filter((each) => each !== null);
  return words.length === 0 ? null : words.join(" \u00b7 ");
}

/** What is folded, in its groups: what is done, then what was not added. */
export const crewOverGroups = (
  over: ReadonlyArray<CrewRow>,
): ReadonlyArray<{ readonly label: string; readonly rows: ReadonlyArray<CrewRow> }> =>
  [
    { label: CREW_TASK_WORDS.piecesIn, rows: over.filter((row) => !notAdded(row)) },
    { label: CREW_TASK_WORDS.pieceNotAdded, rows: over.filter(notAdded) },
  ].filter(({ rows }) => rows.length > 0);
