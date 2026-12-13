/**
 * Whether a Mate's main's previews stand broken: the parts whose main's preview did not build, as
 * its runs report says (zcp `docs/spec-mate.md` §2.8e, *The runs value*: a `main` run is `failed`
 * while its newest deploy failed). Every open change of the Mate's application is checked and
 * tried against those previews, so each surface that shows such a change reads this one answer.
 */
import type { HqRun } from "@t3tools/shared/hqChanges";

import { LINK_WORDS } from "./phaseWords.ts";
import { partName } from "./recipeTier.ts";

/** The parts whose main's preview did not build, each by the name people read it by. */
export interface MainPreviewFailure {
  readonly parts: ReadonlyArray<string>;
}

/** Its runs report's failed main's previews; none while every one built or none is reported. */
export function mainPreviewFailure(
  runs: ReadonlyArray<Pick<HqRun, "slot" | "part" | "state">> | undefined,
): MainPreviewFailure | undefined {
  const parts = new Set<string>();
  for (const run of runs ?? []) {
    if (run.slot === "main" && run.state === "failed") parts.add(partName(run.part));
  }
  return parts.size === 0 ? undefined : { parts: [...parts] };
}

/** Said in the next release's words: a person knows the main's previews as the next release. */
export const MAIN_PREVIEW_WORDS = {
  failed: ({ parts }: MainPreviewFailure) => `${LINK_WORDS.next}: ${LINK_WORDS.didntBuild(parts)}`,
  /** What "Ask <Mate> to fix it" leaves in its Mate's composer. */
  ask: (failure: MainPreviewFailure) =>
    `${MAIN_PREVIEW_WORDS.failed(failure)}. Find out why and fix it.`,
} as const;
