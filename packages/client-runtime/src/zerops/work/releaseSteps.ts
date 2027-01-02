/**
 * A release's steps in production as HQ says them (`ReleaseRollout.steps`), read by every surface
 * of a release: the release sheet's steps, the app bar's Release slot and a merged change's
 * "Goes out in" line. HQ derives them; this module only reads them.
 */
import type { ReleaseRollout, ReleaseStep } from "@t3tools/shared/hqRelease";

import { PROCESS_STEP_WORDS } from "../phaseWords.ts";

/** One step of a release in production as HQ says it (`ReleaseStep`): what surfaces draw. */
export type RolloutStep = ReleaseStep;

/** A release's steps before HQ planned its rollout: each one still to come. */
export const RELEASE_STEPS_AHEAD: ReadonlyArray<RolloutStep> = (
  ["build", "deploy", "check", "live"] as const
).map((name) => ({ name, state: "next", at: null }));

/** The words of a part that ended without going live. */
const STOPPED: ReadonlySet<string> = new Set(["failed", "refused", "not_known"]);

/** The first part a production's newest release stopped on, with HQ's reason; none where none did. */
export function rolloutStoppedOn(
  rollout: Pick<ReleaseRollout, "standing"> | null | undefined,
): ReleaseRollout["standing"]["parts"][number] | undefined {
  return rollout?.standing.parts.find(({ word }) => STOPPED.has(word));
}

/** HQ's steps of the release of `tag` in production, where production's rollout is that release's. */
export function rolloutStepsOf(
  rollout: ReleaseRollout | null | undefined,
  tag: string | null | undefined,
): ReadonlyArray<RolloutStep> | undefined {
  return rollout != null && tag != null && rollout.tag === tag ? rollout.steps : undefined;
}

/**
 * How far a release on its way is: of its press and every step before production answers, how
 * many are done; `null` while HQ names no step of its own to count.
 */
export function releaseMeter(
  steps: ReadonlyArray<RolloutStep> | undefined,
): { readonly done: number; readonly total: number } | null {
  const own = (steps ?? []).filter((step) => step.name !== "live");
  if (own.length === 0) return null;
  return {
    done: 1 + own.filter((step) => step.state === "done").length,
    total: 1 + own.length,
  };
}

/**
 * The thin line of a release on its way: a part for each step HQ takes (its build, its deploy, its
 * check), the ones done full and the one at hand half way.
 */
export function releaseLine({ done, total }: { readonly done: number; readonly total: number }): {
  readonly parts: number;
  readonly at: number;
} {
  const parts = Math.max(1, total - 1);
  return { parts, at: Math.min(1, Math.max(0, done - 0.5) / parts) };
}

/**
 * What a release on its way does now, as its one bar says it: the step HQ is at, or the one that
 * comes once the last is done, so between two of them it never falls back to saying nothing;
 * `null` until HQ takes its first step.
 */
export function releaseDoes(steps: ReadonlyArray<RolloutStep> | undefined): string | null {
  const own = (steps ?? []).flatMap(({ name, state }) =>
    name === "live" ? [] : [{ name, state }],
  );
  const begun = own.some(({ state }) => state !== "next");
  const at =
    own.find(({ state }) => state === "now") ??
    (begun ? (own.find(({ state }) => state === "next") ?? own.at(-1)) : undefined);
  return at === undefined ? null : PROCESS_STEP_WORDS.rolloutStep(at.name, "now");
}
