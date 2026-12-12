/**
 * A seat's lane: where a crewmate's copy of the code lives for one crew. A crewmate may sit in
 * several crews of its Mate, and each seat has a copy of its own, so every name here is keyed by
 * the crew and the handle together; a crew's id has no dash, so `<crew>-<handle>` names one seat.
 */
import { CREW_LANE_BRANCH_PREFIX, CREW_LEASE_BRANCH_PREFIX } from "@t3tools/shared/crewBranches";

/** A crewmate in one crew. */
export interface CrewSeat {
  readonly crew: string;
  readonly handle: string;
}

/** A seat's name in its directory, branch and lease: `<crew>-<handle>`. */
export const laneName = (seat: CrewSeat): string => `${seat.crew}-${seat.handle}`;

/** A lane's directory, relative to `remotePath`. */
export const laneDirectory = (seat: CrewSeat): string => `.crew/${laneName(seat)}`;

/** A lane's branch. */
export const laneBranch = (seat: CrewSeat): string => `${CREW_LANE_BRANCH_PREFIX}${laneName(seat)}`;

/** The integration tree zcp leases for this writer. */
export const leaseBranch = (seat: CrewSeat): string =>
  `${CREW_LEASE_BRANCH_PREFIX}${laneName(seat)}`;

/**
 * The crew leases zcp holds for the Mate that no seat holds now: a lane removed or a crew
 * gone, whose release never ran or found no lease id recorded. Each comes with its pool (the
 * alias `<pool>-<n>`), so the Mate, the one owner of a crew lease, reads its id again and lets it go.
 */
export const unseatedLeases = (
  lines: ReadonlyArray<{ readonly kind: string; readonly branch: string; readonly alias?: string }>,
  seated: ReadonlyArray<CrewSeat>,
): ReadonlyArray<{ readonly pool: string; readonly branch: string }> => {
  const held = new Set(seated.map(leaseBranch));
  const out = new Map<string, { readonly pool: string; readonly branch: string }>();
  for (const line of lines) {
    const pool = /^(.+)-\d+$/.exec(line.alias ?? "")?.[1];
    if (
      line.kind === "lease" &&
      line.branch.startsWith(CREW_LEASE_BRANCH_PREFIX) &&
      !held.has(line.branch) &&
      pool !== undefined
    )
      out.set(line.branch, { pool, branch: line.branch });
  }
  return [...out.values()];
};

/** The seat a lane row of the store names: its crew and its crewmate (`CrewLaneRow`). */
export const seatOfLane = (row: { readonly crew: string; readonly lane: string }): CrewSeat => ({
  crew: row.crew,
  handle: row.lane,
});

/**
 * `git rev-list` arguments counting a copy's work that went in nowhere: its commits on no branch
 * but the crew's own copies. A landing counts wherever it went: your tree's branch, a Draft's
 * branch a land was moved to, the origin's.
 */
export const unlandedCount = (seat: CrewSeat): ReadonlyArray<string> => [
  "rev-list",
  "--count",
  `refs/heads/${laneBranch(seat)}`,
  "--not",
  `--exclude=${CREW_LANE_BRANCH_PREFIX}*`,
  "--branches",
  "--remotes",
];
