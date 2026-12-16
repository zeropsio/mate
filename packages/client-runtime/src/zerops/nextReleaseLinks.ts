/**
 * The next release, as a person knows it: everything merged and not live, against what is live.
 * One verdict (`nextReleaseStanding`) from HQ's Work on the application, which the Mate's links,
 * the project page's rows and a merged change's card read; where it runs is the data layer's
 * (`nextReleaseLinksOf`).
 */
import type { HqRun } from "@t3tools/shared/hqChanges";
import { changeWorkKey, type HqWork } from "@t3tools/shared/hqWork";

import { mateMainSites, type ChangeSites } from "./changeSites.ts";
import { mainPreviewFailure, type MainPreviewFailure } from "./mainPreview.ts";
import type { FlowReleaseRow } from "./release.ts";

/**
 * The newest release where it went live on some of its parts and failed on the rest: its tag, how
 * many parts run it and how many it deploys.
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

/**
 * The newest release production was moved to, where it went out partly (`FlowReleaseRow.partly`):
 * releases newest first, past one HQ refused and one whose deploy failed on every part, as
 * neither moved production.
 */
export function releasePartly(
  releases: ReadonlyArray<Pick<FlowReleaseRow, "tag" | "verdict" | "standing" | "partly">>,
): ReleasePartly | undefined {
  const newest = releases.find(
    ({ verdict, standing, partly }) =>
      verdict !== "refused" && (standing !== "deploy-failed" || partly !== undefined),
  );
  return newest?.partly === undefined ? undefined : { tag: newest.tag, ...newest.partly };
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
): MateNextRelease {
  return {
    sites: mateMainSites(runs, mainHeads, place),
    failure: mainPreviewFailure(runs),
    runs: runs?.some(({ slot }) => slot === "main") === true,
  };
}
