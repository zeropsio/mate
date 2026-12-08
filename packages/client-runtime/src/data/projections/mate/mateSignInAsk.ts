import type { ZeropsCandidate } from "../../../zerops/candidates.ts";
import { mateSignInNeeded, type MateSignInStanding } from "../../../zerops/mateSignIn.ts";

/**
 * `mate.asksViewerToSignIn`: the Mate needs a sign-in and the reader is the one to give it (HQ's
 * `waitsOnViewer`). A first sign-in asks while its container still comes up; a sign-in needed
 * again asks only while its container runs, so a Mate whose container is away never holds a
 * person on a sign-in it cannot take.
 */
export function asksViewerToSignIn(
  standing: MateSignInStanding,
  container: Pick<ZeropsCandidate, "group"> | undefined,
): boolean {
  if (!mateSignInNeeded(standing) || !standing.waitsOnViewer) return false;
  return container?.group === "connected" || standing.need === "first-sign-in";
}
