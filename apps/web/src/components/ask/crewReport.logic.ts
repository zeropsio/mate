/**
 * The crew's end report as the Mate's conversation draws it (`CrewReport`): how the run ended,
 * then where each of its pieces is now — added to the Mate's code, landed where a stopped run left
 * it (in its Draft, only on a builder's copy, in a dev service's tree: `crewLandedGroups`, the
 * words its report tells the Mate), still with a crewmate, or open with nobody on it — read off
 * the run's end receipt.
 */
import type { CrewRunDraft, CrewRunEndReceipt } from "@t3tools/contracts";
import { crewLandedGroups } from "@t3tools/shared/userAsk";

/** A piece by the name its title leads with (up to the first ":"), and its whole title. */
export interface CrewReportPiece {
  readonly name: string;
  readonly title: string;
}

/** Pieces that landed in one place, under the words that say where. */
export interface CrewReportLanded {
  /** "Added" for a Draft's or a tree's finished work; where a stopped run left it otherwise. */
  readonly heading: string;
  /** What takes them on from there, where something does; `null` for none. */
  readonly next: string | null;
  readonly pieces: ReadonlyArray<CrewReportPiece>;
}

/** A crewmate and the pieces still in its own copy, not yet in the Mate's code. */
export interface CrewReportHolder {
  /** The crewmate's display name, as the receipt carries it. */
  readonly name: string;
  readonly pieces: ReadonlyArray<CrewReportPiece>;
}

export interface CrewReportEnd {
  /** `added`: in the Mate's code · `stopped`: it ended before it finished · `quiet`: the rest. */
  readonly tone: "added" | "stopped" | "quiet";
  readonly verdict: string;
  /** Where the work was added: one branch, or each tree's, by its host. */
  readonly drafts: ReadonlyArray<Pick<CrewRunDraft, "host" | "branch">>;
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
  const colon = title.indexOf(":");
  const name = colon > 0 ? title.slice(0, colon).trim() : "";
  return { name: name === "" ? title : name, title };
}

export function crewReportEnd(receipt: CrewRunEndReceipt, mateName: string): CrewReportEnd {
  const { end, landed } = receipt;
  const holding = end.kind === "draft" || end.kind === "not-finished" ? end.holding : [];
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
      ? ["added", `Added to ${mateName}’s code`]
      : end.kind === "no-draft"
        ? ["quiet", "Finished with no changes"]
        : end.kind === "not-finished"
          ? [left ? "stopped" : "quiet", "Stopped before it finished"]
          : ["quiet", "The crew’s run ended"];
  return {
    tone,
    verdict,
    drafts: end.kind === "draft" ? end.drafts : [],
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

/** Whether an ended run's report says more than its verdict: a branch, or any piece. */
export const crewReportSaysMore = (end: CrewReportEnd): boolean =>
  end.drafts.length > 0 || end.landed.length > 0 || end.held.length > 0 || end.open.length > 0;
