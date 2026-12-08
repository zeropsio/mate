import { candidateContainerRuns, type ZeropsCandidate } from "../../../zerops/candidates.ts";

/**
 * `mate.connection`, the one rule of "is the Mate up": its container runs (`candidateContainerRuns`
 * — this tab's socket to it, or Zerops reports it ready while that socket is not open yet), or HQ
 * holds one of its links open. Every row, card, heading and face reads it, so a reload or an HQ
 * outage never draws a running Mate asleep on one and awake on another. A Mate the reader's Zerops
 * roster does not list is up only by HQ's word.
 */
export function mateAwake(
  container: Pick<ZeropsCandidate, "group"> | undefined,
  hqLinked: boolean,
): boolean {
  return (container !== undefined && candidateContainerRuns(container)) || hqLinked;
}
