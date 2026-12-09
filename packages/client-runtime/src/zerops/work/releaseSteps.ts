/**
 * A release's steps in production as HQ says them (`ReleaseRollout.steps`), read by every surface
 * of a release: the release sheet's steps, the app bar's Release slot and a merged change's
 * "Goes out in" line. HQ derives them; this module only reads them.
 */
import type { ReleaseRollout, ReleaseStep } from "@t3tools/shared/hqRelease";

/** A release's steps before HQ planned its rollout: each one still to come. */
export const RELEASE_STEPS_AHEAD: ReadonlyArray<ReleaseStep> = (
  ["build", "deploy", "check", "live"] as const
).map((name) => ({ name, state: "next", at: null }));

/** HQ's steps of the release of `tag` in production, where production's rollout is that release's. */
export function rolloutStepsOf(
  rollout: ReleaseRollout | null | undefined,
  tag: string | null | undefined,
): ReadonlyArray<ReleaseStep> | undefined {
  return rollout != null && tag != null && rollout.tag === tag ? rollout.steps : undefined;
}

/**
 * How far a release on its way is: of its press and every step before production answers, how
 * many are done; `null` while HQ names no step of its own to count.
 */
export function releaseMeter(
  steps: ReadonlyArray<ReleaseStep> | undefined,
): { readonly done: number; readonly total: number } | null {
  const own = (steps ?? []).filter((step) => step.name !== "live");
  if (own.length === 0) return null;
  return {
    done: 1 + own.filter((step) => step.state === "done").length,
    total: 1 + own.length,
  };
}
