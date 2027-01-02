/**
 * The rows of a crew at its task, one answer wherever they are drawn: its card in the conversation,
 * the crews' card in the app bar, the work's sheets and the Crew tab.
 *
 * Three groups, and a piece stands in the one that is true of it: what goes on now (`rows`), what comes
 * (`next`, and `later` behind the fold) and what is over (`over`). A row of the first stands for
 * whoever works or asks and for what is being checked: the piece they are on, or what their seat is at
 * where it is none of the plan's. What the crew is at before its plan and after its last piece is one
 * row, its lead's, for as long as that lasts; while the plan has pieces left the ring on its face says
 * it works, for its turns are short and a row would come and go with each. The next pieces have the
 * room the rows leave, so that the two together are as many while the plan has any: a piece that ends
 * leaves for what is over and the card stays as tall.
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
  /** The pieces that come next, as many as the rows leave room for. */
  readonly next: ReadonlyArray<CrewRow>;
  /** Every open piece after those. */
  readonly later: ReadonlyArray<CrewRow>;
  /** What was finished, then what was not added. */
  readonly over: ReadonlyArray<CrewRow>;
}

/** So many of the next pieces stand while every builder has a row; more of them is the plan, a press away. */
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
 * one built or not added; nothing for a finished one, whose group says it.
 */
const pieceStands = (piece: CrewRunPiece): string | null =>
  piece.tone === "off"
    ? CREW_TASK_WORDS.pieceNotAdded
    : piece.done || piece.dropped
      ? null
      : piece.built || piece.begun || piece.tone !== null
        ? piece.place
        : piece.words;

export function crewBodyRows(crew: CrewOnCard): CrewBodyRows {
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
  const planned = shelves.next.map(pieceRow);
  // A plan that waits for its Accept is read whole, in its colours: it is what its reader agrees to.
  if (now.length === 0 && planned.length > 0 && shelves.next.every((piece) => piece.proposed))
    return {
      rows: [],
      next: planned.map((row) => ({ ...row, rests: false })),
      later: [],
      over: ended,
    };
  // At rest nobody is at anything: the whole plan is behind the crew's own line.
  if (!crew.unfolds && crew.progress === null)
    return {
      rows: [],
      next: [],
      later: [...now.map(pieceRow), ...planned],
      over: ended,
    };

  const begun = now.map(pieceRow);
  const told = new Set(begun.flatMap((row) => (row.rests || row.who === null ? [] : [row.who])));
  const lead = faces.find((face) => face.seat.kind === "lead");
  // Whoever works or asks beside the plan, last; its lead only where it asks.
  const beside = faces
    .filter(
      (face) =>
        (face.corner === "asks" || (face.corner === "working" && face !== lead)) &&
        !told.has(face.handle),
    )
    .toSorted((a, b) => Number(a === lead) - Number(b === lead))
    .map((face): CrewRow => {
      const asks = face.corner === "asks";
      const said = crew.doing[face.handle];
      return {
        id: `who:${face.handle}`,
        title: face.readies === true ? CREW_TASK_WORDS.settingUp : crewSeatAt(face.seat.kind),
        piece: null,
        who: face.handle,
        works: !asks,
        reviews: false,
        checks: false,
        asks,
        rests: false,
        says: asks ? CREW_WAITING_ON_YOU : (said?.words ?? null),
        time: said?.since == null ? null : { since: said.since },
      };
    });
  // What the crew is at before its pieces or after them, between two turns too. Its plan and its
  // wrapping up are its lead's; nobody is named while its copies are made.
  const run = crew.progress;
  const wraps = crew.end?.kind === "meter" ? crew.end.last?.word : undefined;
  const step = run === null ? wraps : (run.steps[run.at] ?? run.label);
  const leads =
    run === null || run.label === CREW_TASK_WORDS.planning || run.label === CREW_WRAPPING_UP;
  const by = leads ? lead : undefined;
  const since = run?.startedAt;
  const steps: ReadonlyArray<CrewRow> =
    step === undefined || lead?.corner === "asks"
      ? []
      : [
          {
            id: "step",
            title: step,
            piece: null,
            who: by?.handle ?? null,
            works: crew.pulse || by?.corner === "working",
            reviews: false,
            checks: false,
            asks: false,
            rests: false,
            says: null,
            time: since === undefined ? null : { since },
          },
        ];
  const rows = [...begun, ...beside, ...steps];
  const builders = crew.seats.find((seat) => seat.kind === "writer")?.faces.length ?? 0;
  const room = Math.max(1, builders + NEXT_SHOWN - rows.length);
  return { rows, next: planned.slice(0, room), later: planned.slice(room), over: ended };
}

/** The line that folds the rest of the plan: what is behind it, group by group. */
export function crewFoldWords({
  later,
  over,
}: Pick<CrewBodyRows, "later" | "over">): string | null {
  const off = over.filter(notAdded).length;
  const done = over.length - off;
  const words = [
    later.length === 0 ? null : CREW_TASK_WORDS.foldedLater(later.length),
    done === 0 ? null : CREW_TASK_WORDS.foldedDone(done),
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
