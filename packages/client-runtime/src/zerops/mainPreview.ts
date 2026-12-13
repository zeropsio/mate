/**
 * Whether a Mate's main's previews stand broken: the parts whose main's preview did not build, as
 * its runs report says (zcp `docs/spec-mate.md` §2.8e, *The runs value*: a `main` run is `failed`
 * while its newest deploy failed). Every open change of the Mate's application is checked and
 * tried against those previews, so each surface that shows such a change reads this one answer.
 */
import { listWords } from "@t3tools/shared/listWords";
import type { HqRun } from "@t3tools/shared/hqChanges";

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

/** A part's main's preview, the address zcp reports it serves at (none while it reports none), and how its run stands. */
export interface MainPreviewSite {
  readonly part: string;
  readonly url: string | undefined;
  readonly state: HqRun["state"];
}

/**
 * The main's previews its Mates' runs reports name: what merged work runs on while the project has
 * no Stage of its own (product.md: each part's stage is its main's preview), with or without a
 * public address (zcp reports a main run without one when its service has none, as R3's and R9's
 * did on 2026-12-12). Read from the runs report alone, never from a service's name.
 */
export function mainPreviewSites(
  runs: ReadonlyArray<Pick<HqRun, "slot" | "part" | "address" | "state">>,
): ReadonlyArray<MainPreviewSite> {
  return runs.flatMap((run) =>
    run.slot === "main" ? [{ part: partName(run.part), url: run.address, state: run.state }] : [],
  );
}

export const MAIN_PREVIEW_WORDS = {
  failed: ({ parts }: MainPreviewFailure) => `Main's preview of ${listWords(parts)} didn't build`,
  /** A Mate whose runs report names no main's preview yet: nothing stable to open. */
  none: "No main's preview yet",
  /** Where a project without a Stage runs its merged work. */
  runs: "Merged work runs on main's preview",
  /** What "Ask <Mate> to fix it" leaves in its Mate's composer. */
  ask: (failure: MainPreviewFailure) =>
    `${MAIN_PREVIEW_WORDS.failed(failure)}. Find out why and fix it.`,
} as const;
