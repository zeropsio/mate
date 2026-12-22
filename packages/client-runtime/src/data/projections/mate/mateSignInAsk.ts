import { mateSignInNeeded, type MateSignInStanding } from "../../../zerops/mateSignIn.ts";

/**
 * `mate.asksViewerToSignIn`: the Mate needs a sign-in and the reader is the one to give it (HQ's
 * `waitsOnViewer`). A first sign-in asks while its container still comes up; a sign-in needed
 * again asks only while the Mate is up (`mateAwake`), so a Mate whose container is away never
 * holds a person on a sign-in it cannot take, and one HQ holds linked asks before Zerops has
 * listed its container.
 */
export function asksViewerToSignIn(standing: MateSignInStanding, up: boolean): boolean {
  if (!mateSignInNeeded(standing) || !standing.waitsOnViewer) return false;
  return up || standing.need === "first-sign-in";
}
