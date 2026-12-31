/**
 * The crew's end report as the Mate's conversation draws it (`CrewReport`): how the run ended,
 * then where each of its pieces is now — added to the Mate's code, landed where a stopped run left
 * it (in its Draft, only on a builder's copy, in a dev service's tree: `crewLandedGroups`, the
 * words its report tells the Mate), still with a crewmate, or open with nobody on it — read off
 * the run's end receipt.
 */
import { oneOrMany, listWords } from "@t3tools/shared/listWords";
import { crewTaskName } from "@t3tools/client-runtime/zerops/crew/phrases";
import type { CrewRunEndReceipt } from "@t3tools/contracts";
import { crewLandedGroups } from "@t3tools/shared/userAsk";

import type { CrewRunMeter } from "./crewRunCard.logic";

/** A piece by the name its title leads with (up to the first ":"), and its whole title. */
export interface CrewReportPiece {
  readonly name: string;
  readonly title: string;
}

/** Pieces that landed in one place, under the words that say where. */
interface CrewReportLanded {
  /** "Added" for a Draft's or a tree's finished work; where a stopped run left it otherwise. */
  readonly heading: string;
  /** What takes them on from there, where something does; `null` for none. */
  readonly next: string | null;
  readonly pieces: ReadonlyArray<CrewReportPiece>;
}

/** A crewmate and the pieces still in its own copy, not yet in the Mate's code. */
interface CrewReportHolder {
  /** The crewmate's display name, as the receipt carries it. */
  readonly name: string;
  readonly pieces: ReadonlyArray<CrewReportPiece>;
}

export interface CrewReportEnd {
  /** `added`: in the Mate's code · `stopped`: it ended before it finished · `quiet`: the rest. */
  readonly tone: "added" | "stopped" | "quiet";
  /**
   * How it ended, in the product's words: where the work was added says the Mate's code, and each
   * place by its name where it went to several; never a branch.
   */
  readonly verdict: string;
  /** The same in a word, as the crew's own record says it: "Finished", "Stopped", "Ended". */
  readonly ended: string;
  /** It finished with nothing to add (`no-draft`): nothing of the crew's carries its task on. */
  readonly noChanges: boolean;
  /** Its lead's own words as it finished: how the brief is met, or why nothing was needed. */
  readonly said: string | null;
  /** By place, each in the order the receipt first names it. */
  readonly landed: ReadonlyArray<CrewReportLanded>;
  /** By crewmate, in the order the receipt first names each. */
  readonly held: ReadonlyArray<CrewReportHolder>;
  readonly heldCount: number;
  /** Pieces nobody holds: not started, or with a crewmate who has no copy of its own. */
  readonly open: ReadonlyArray<CrewReportPiece>;
}

/** "Foundations: Material controls…" is "Foundations"; a title with no lead of its own is whole. */
export function crewReportPiece(title: string): CrewReportPiece {
  return { name: crewTaskName(title), title };
}

/** A run's pieces as its report leaves them: those it landed, and those still held. */
function reportPieces(receipt: CrewRunEndReceipt) {
  const { end, landed } = receipt;
  // A piece its report says landed is held by nobody.
  const inCode = new Set(landed);
  const holding = (end.kind === "draft" || end.kind === "not-finished" ? end.holding : []).filter(
    ({ task }) => !inCode.has(task),
  );
  return { landed, holding };
}

export function crewReportEnd(receipt: CrewRunEndReceipt, mateName: string): CrewReportEnd {
  const { end } = receipt;
  const { holding, landed } = reportPieces(receipt);
  const held = new Map<string, Array<CrewReportPiece>>();
  const open: Array<CrewReportPiece> = [];
  for (const { task, copy } of holding) {
    if (copy === null) {
      open.push(crewReportPiece(task));
      continue;
    }
    const pieces = held.get(copy) ?? [];
    pieces.push(crewReportPiece(task));
    held.set(copy, pieces);
  }
  const left = holding.length > 0;
  // A stopped run's landings stand where it left them; a report recorded before it said where
  // says only that they landed, as its text did.
  const groups =
    landed.length === 0
      ? []
      : end.kind !== "not-finished"
        ? [{ heading: "Added", next: null, tasks: landed }]
        : receipt.places === undefined || receipt.places.length === 0
          ? [{ heading: "Landed", next: null, tasks: landed }]
          : crewLandedGroups(receipt.places);
  const [tone, verdict]: readonly [CrewReportEnd["tone"], string] =
    end.kind === "draft"
      ? [
          "added",
          oneOrMany(
            end.drafts.length,
            `Added to ${mateName}’s code`,
            `Added to ${mateName}’s code in ${listWords(end.drafts.map(({ host }) => host))}`,
          ),
        ]
      : end.kind === "no-draft"
        ? ["quiet", "Finished with no changes"]
        : end.kind === "not-finished"
          ? [left ? "stopped" : "quiet", "Stopped before it finished"]
          : ["quiet", "The crew’s run ended"];
  return {
    tone,
    verdict,
    ended: ENDED_WORDS[reportProgress(receipt).ended],
    noChanges: end.kind === "no-draft",
    said: receipt.summary ?? null,
    landed: groups.map(({ heading, next, tasks }) => ({
      heading,
      next,
      pieces: tasks.map(crewReportPiece),
    })),
    held: [...held].map(([name, pieces]) => ({ name, pieces })),
    heldCount: holding.length - open.length,
    open,
  };
}

/** Whether an ended run's report says more than its verdict: any piece. */
export const crewReportSaysMore = (end: CrewReportEnd): boolean =>
  end.landed.length > 0 || end.held.length > 0 || end.open.length > 0;

/** How a run ended in a word, as its report says it. */
type ReportEnded = "stopped" | "ended" | "finished";

/** How a run ended, and its pieces done of its pieces planned, as its report leaves them. */
function reportProgress(receipt: CrewRunEndReceipt): {
  readonly ended: ReportEnded;
  readonly done: number;
  readonly total: number;
} {
  const { end } = receipt;
  const { landed, holding } = reportPieces(receipt);
  const ended =
    end.kind === "not-finished" ? "stopped" : end.kind === "unknown" ? "ended" : "finished";
  return { ended, done: landed.length, total: landed.length + holding.length };
}

/**
 * What a run's report says in its crew's one line, the line that heads the Mate's answer: how it
 * ended and how far it got, "finished · 2 of 2 done", "stopped · 1 of 2 done"; a run that named no
 * piece says only how it ended.
 */
export function crewReportSaid(receipt: CrewRunEndReceipt): string {
  const { ended, done, total } = reportProgress(receipt);
  return total === 0 ? ended : `${ended} · ${String(done)} of ${String(total)} done`;
}

const ENDED_WORDS: Readonly<Record<ReportEnded, string>> = {
  stopped: "Stopped",
  ended: "Ended",
  finished: "Finished",
};

/** An ended run as its one row draws it from its report alone: how far it got, how it ended. */
export interface CrewReportRow {
  /** Pieces done of pieces planned, a segment each; `null` for a run that named no piece. */
  readonly meter: CrewRunMeter | null;
  /** "Stopped", "Finished", "Ended": its row says when after it. */
  readonly ended: string;
}

/**
 * A run whose crew is gone, as the ended-run row: its feed went with the crew, so its report is
 * all there is to draw. Pieces its crewmates still held went with the crew too: they stand undone.
 */
export function crewReportRow(receipt: CrewRunEndReceipt): CrewReportRow {
  const { ended, done, total } = reportProgress(receipt);
  return {
    meter:
      total === 0
        ? null
        : {
            segments: Array.from({ length: total }, (_, index) => (index < done ? "done" : "left")),
            done,
            total,
          },
    ended: ENDED_WORDS[ended],
  };
}
