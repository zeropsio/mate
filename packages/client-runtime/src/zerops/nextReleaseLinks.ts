/**
 * The next release, as a person knows it: everything merged and not live, against what is live.
 * One verdict (`nextReleaseStanding`) from HQ's Work on the application, which the project page's
 * rows and a merged change's card read; where it runs, Stage or nowhere, is the data layer's
 * (`nextReleaseLinksOf`).
 */
import { changeWorkKey, type HqWork } from "@t3tools/shared/hqWork";

/**
 * The next release against Live: nothing live yet (`first`), nothing merged since the live version
 * (`same`), or the merged changes it holds beyond it (`ahead`), counted where HQ says what the next
 * release carries.
 */
export type NextReleaseStanding =
  | { readonly kind: "first"; readonly count: number | undefined }
  | { readonly kind: "same"; readonly live: string }
  | { readonly kind: "ahead"; readonly live: string; readonly count: number | undefined };

/** The parts of HQ's Work answer the verdict reads. */
export type NextReleaseWork = Pick<HqWork, "live"> & {
  readonly release: Pick<HqWork["release"], "carries">;
};

/** Where the next release stands against Live; none while HQ's Work is unread. */
export function nextReleaseStanding(
  work: NextReleaseWork | undefined,
): NextReleaseStanding | undefined {
  if (work === undefined) return undefined;
  const carries = work.release.carries;
  if (work.live === null) return { kind: "first", count: carries?.length };
  const live = { live: work.live.tag };
  if (carries !== null && carries.length === 0) return { kind: "same", ...live };
  return { kind: "ahead", ...live, count: carries?.length };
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
