/**
 * Whether a Mate's main's previews stand broken: the parts whose main's preview did not build, as
 * its runs report says (zcp `docs/spec-mate.md` §2.8e, *The runs value*: a `main` run is `failed`
 * while its newest deploy failed). Every open change of the Mate's application is checked and
 * tried against those previews, so each surface that shows such a change reads this one answer.
 */
import { listWords } from "@t3tools/shared/listWords";
import type { HqRun } from "@t3tools/shared/hqChanges";

import { mainRunStanding, type ChangePartMark } from "./changeSites.ts";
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

/**
 * A part's main's preview, how it stands against main's head (`mainRunStanding`), and the address
 * zcp reports it serves at while it runs main (none while it builds, did not build, or reports none).
 */
export interface MainPreviewSite {
  readonly part: string;
  readonly mark: ChangePartMark;
  readonly url: string | undefined;
}

/**
 * The main's previews its Mates' runs reports name: what merged work runs on while the project has
 * no Stage of its own (product.md: each part's stage is its main's preview), with or without a
 * public address (zcp reports a main run without one when its service has none, as R3's and R9's
 * did on 2026-12-12). Read from the runs report alone, never from a service's name; whether each
 * runs main is the one verdict a Mate's own links read too (`mainRunStanding`).
 */
export function mainPreviewSites(
  runs: ReadonlyArray<HqRun>,
  /** Each repository's `main` head as HQ records it, by the repository's name. */
  mainHeads: ReadonlyMap<string, string>,
): ReadonlyArray<MainPreviewSite> {
  return runs.flatMap((run) => {
    if (run.slot !== "main") return [];
    const { mark, serves } = mainRunStanding(run, mainHeads);
    return [{ part: partName(run.part), mark, url: serves ? run.address : undefined }];
  });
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
