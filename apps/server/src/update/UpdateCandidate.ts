/**
 * A candidate boot (zcp's in-place updater, zcp `docs/mate-contract.md`, The updater seam): zcp started this process with
 * `ZCP_UPDATE_CANDIDATE=1` to judge a new version, and until its commit the process admits no work.
 * The fact belongs to the process, so it lives here once: every update fence (the engine's, the
 * hold, the clients') refuses from construction on while it stands, and only zcp's commit (its
 * `cancel` to a candidate) ends it. A rollback ends the process instead.
 *
 * @module update/UpdateCandidate
 */
let candidate = process.env.ZCP_UPDATE_CANDIDATE === "1";

/** Whether this process is a candidate zcp has not committed yet. */
export const isUpdateCandidate = (): boolean => candidate;

/** zcp committed this candidate: from now on the fences answer only to their own drains. */
export const commitUpdateCandidate = (): void => {
  candidate = false;
};
