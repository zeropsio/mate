/**
 * The next release, as a person knows it: everything merged and not live, against what is live.
 * One verdict (`nextReleaseStanding`) from HQ's Work on the application, which the Mate's links,
 * the project page's rows and a merged change's card read; where it runs is the data layer's
 * (`nextReleaseLinksOf`).
 */
import type { HqRun } from "@t3tools/shared/hqChanges";
import { changeWorkKey, type HqWork } from "@t3tools/shared/hqWork";

import { mateMainSites, type ChangeSites, type StageHold } from "./changeSites.ts";
import { mainPreviewFailure, type MainPreviewFailure } from "./mainPreview.ts";
import type { FlowReleaseRow } from "./release.ts";
import { sameCommit } from "./versionName.ts";

/**
 * The newest release where it went live on some of the parts it moved and failed on the rest: its
 * tag, how many of those parts run it, and how many it moved.
 */
export interface ReleasePartly {
  readonly tag: string;
  readonly live: number;
  readonly of: number;
}

/**
 * The next release against Live: nothing live yet (`first`), nothing merged since the live version
 * (`same`), or the merged changes it holds beyond it (`ahead`), counted where HQ says what the next
 * release carries. `partly`: the newest release failed on some parts and runs on the others, so
 * Live is not the whole story; HQ's count is per part, from what each runs.
 */
export type NextReleaseStanding =
  | {
      readonly kind: "first";
      readonly count: number | undefined;
      readonly partly?: ReleasePartly | undefined;
    }
  | { readonly kind: "same"; readonly live: string }
  | {
      readonly kind: "ahead";
      readonly live: string;
      readonly count: number | undefined;
      readonly partly?: ReleasePartly | undefined;
    };

/** The parts of HQ's Work answer the verdict reads. */
export type NextReleaseWork = Pick<HqWork, "live"> & {
  readonly release: Pick<HqWork["release"], "carries">;
};

/** A release row as `releasePartly` reads it. */
type PartlyRow = Pick<
  FlowReleaseRow,
  "tag" | "verdict" | "standing" | "entries" | "failedEntries" | "running"
>;

/** Which releases deployed nothing: the tags whose creation of services HQ could not make. */
type NotCreated = ReadonlySet<string>;

/**
 * A release that never moved production: one HQ refused, or one whose creation did not go through
 * (HQ refuses every deploy of it) and that production does not run.
 */
const neverRan = (release: PartlyRow, notCreated: NotCreated): boolean =>
  release.verdict === "refused" || (notCreated.has(release.tag) && release.standing !== "live");

/**
 * The commit an older release ran on `service`: the newest of `older` (newest first) that moved
 * production and whose deploy there did not fail; none where no release ran it.
 */
function ranBefore(
  service: string,
  older: ReadonlyArray<PartlyRow>,
  notCreated: NotCreated,
): string | undefined {
  for (const release of older) {
    if (neverRan(release, notCreated)) continue;
    if (release.failedEntries.some((entry) => entry.service === service)) continue;
    const entry = release.entries.find((listed) => listed.service === service);
    if (entry !== undefined) return entry.commit;
  }
  return undefined;
}

/**
 * How a failed release went out over the parts it moved: each whose deploy failed, as HQ ran it,
 * and each whose commit differs from what the release before it ran there. A release lists every
 * part, so one it left as it was runs whatever happened; a first release moved only what failed.
 * None where production runs none of them; else how many it runs, of how many — never each, as a
 * failed part is moved and does not run.
 */
function partsMoved(
  release: PartlyRow,
  older: ReadonlyArray<PartlyRow>,
  notCreated: NotCreated,
): { readonly live: number; readonly of: number } | undefined {
  const moved = release.entries.filter(({ service, commit }) => {
    if (release.failedEntries.some((entry) => entry.service === service)) return true;
    const before = ranBefore(service, older, notCreated);
    return before !== undefined && !sameCommit(before, commit);
  });
  const live = moved.filter(({ service, commit }) =>
    (release.running ?? []).some(
      (running) => running.service === service && sameCommit(running.commit, commit),
    ),
  ).length;
  return live === 0 ? undefined : { live, of: moved.length };
}

/**
 * The newest release production was moved to, where it went out partly: releases newest first,
 * past one that never ran (`neverRan`: HQ refused it, or could not create its services) and one
 * whose deploy failed on every part it moved; counted over the parts it moved (`partsMoved`).
 * `notCreated`: the tags whose creation failed (`releaseCreationsFailed`).
 */
export function releasePartly(
  releases: ReadonlyArray<PartlyRow>,
  notCreated: NotCreated,
): ReleasePartly | undefined {
  for (const [index, release] of releases.entries()) {
    if (neverRan(release, notCreated)) continue;
    if (release.standing !== "deploy-failed") return undefined;
    const parts = partsMoved(release, releases.slice(index + 1), notCreated);
    if (parts !== undefined) return { tag: release.tag, ...parts };
  }
  return undefined;
}

/**
 * Where the next release stands against Live; none while HQ's Work is unread. `partly`
 * (`releasePartly`) is said beside what waits, never in place of it: HQ's Work counts each part
 * from the commit it runs, so a failed part's changes still wait.
 */
export function nextReleaseStanding(
  work: NextReleaseWork | undefined,
  partly?: ReleasePartly,
): NextReleaseStanding | undefined {
  if (work === undefined) return undefined;
  const carries = work.release.carries;
  const its = partly === undefined ? {} : { partly };
  if (work.live === null) return { kind: "first", count: carries?.length, ...its };
  const live = { live: work.live.tag };
  if (carries !== null && carries.length === 0) return { kind: "same", ...live };
  return { kind: "ahead", ...live, count: carries?.length, ...its };
}

/**
 * How many other merged changes go out with this one in the next release, as HQ's Work counts what
 * it carries; none where HQ does not say.
 */
export function nextReleaseOthers(
  carries: ReadonlyArray<string> | null | undefined,
  number: number,
): number | undefined {
  if (carries == null) return undefined;
  const key = changeWorkKey(number);
  return carries.filter((carried) => carried !== key).length;
}

/** A Mate's part of the next release, in a project with no Stage: its main's previews. */
export interface MateNextRelease {
  /** Its tiles (`mateMainSites`); none where no part has an address or is on its way to one. */
  readonly sites: ChangeSites | undefined;
  /** The parts whose main's preview did not build (`mainPreviewFailure`). */
  readonly failure: MainPreviewFailure | undefined;
  /**
   * Its runs report names a main's preview, with or without a public address (zcp reports a main
   * run without one when its service has none, as R3's and R9's did on 2026-12-12): merged work
   * runs there, so the project has a next release to try even where no tile opens it.
   */
  readonly runs: boolean;
}

/** A Mate's part of the next release from its runs report, judged against main's heads. */
export function mateNextRelease(
  runs: ReadonlyArray<HqRun> | undefined,
  /** Each repository's `main` head as HQ records it, by the repository's name. */
  mainHeads: ReadonlyMap<string, string>,
  place: { readonly groupId: string; readonly mateProjectId: string },
  /** The parts another part calls (`calledParts`): each tile stands after its callers. */
  called: ReadonlySet<string>,
  /** Its stage, where HQ names it (`mateMainSites`). */
  stage?: StageHold | undefined,
): MateNextRelease {
  return {
    sites: mateMainSites(runs, mainHeads, place, called, stage),
    failure: mainPreviewFailure(runs),
    runs: runs?.some(({ slot }) => slot === "main") === true,
  };
}
