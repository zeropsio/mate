/**
 * A change as its Mate's conversation draws it, joined once from what HQ says of it: navigation's
 * row with its current offers, the application's detail record (its Work verdict, its task, who
 * set it, how it ended), the release that carries it and its way through Production's releases. The work
 * door's `workReading` reads it; a design state hands the same sources in.
 *
 * @module data/projections/work/workReading
 */
import type { HqChange } from "@t3tools/shared/hqChanges";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

import { changeReleaseHistory, type LandedRelease } from "../../../zerops/changeHistory.ts";
import { isDesignChange, isRecipeChange } from "../../../zerops/projectFlow.ts";
import { type ChangeFold, changeFolds } from "../../../zerops/work/changeFold.ts";
import type { WorkNextRelease } from "../../../zerops/work/workCard.ts";
import { navigationRowDrawn } from "./changeRecordDrawn.ts";
import type { WorkChange } from "./index.ts";

/** What a change's work is joined from, each as HQ said it for the application. */
export interface WorkSources {
  /** The application's open changes as navigation lists them, with the reader's offers. */
  readonly rows: ReadonlyArray<HqNavigationChange>;
  /** The application's changes as its detail reads them, the ended ones included; none while unread. */
  readonly ended: ReadonlyArray<HqChange> | undefined;
  readonly nextRelease: WorkNextRelease;
  /** The releases that landed in Production, read only for a change HQ says merged or live. */
  readonly releasesLanded: () => ReadonlyArray<LandedRelease>;
}

/**
 * One change from what the application reads: navigation's row with its current offers, and its
 * detail record at the same revision for who set it; once navigation drops an ended change, its
 * detail record says how it ended. Navigation drops it a moment before its detail record says it
 * ended: in between it stands from that record, ending. Each record is HQ's at its own moment, so
 * where the detail's is newer (`updatedAt`) it stands from that record, offers included: a write
 * HQ answered shows as soon as either read holds it, never the older offers it withdrew.
 * `undefined` while HQ lists it nowhere.
 */
function workChangeOf(own: number, sources: WorkSources): WorkChange | undefined {
  const same = (candidate: { readonly number: number }) => candidate.number === own;
  const listed = sources.rows.find(same);
  const detail = sources.ended?.find(same);
  const navigation = navigationRowDrawn(listed, detail);
  const newer = listed !== undefined && navigation === undefined;
  const change =
    navigation !== undefined
      ? {
          ...navigation,
          mergedAt: detail?.mergedAt,
          ...(detail?.task === undefined ? {} : { task: detail.task }),
          ...(detail?.updatedAt === navigation.updatedAt
            ? {
                authorUserId: detail.authorUserId,
                repos: judgedRepos(navigation.repos, detail.repos),
              }
            : { authorUserId: undefined }),
        }
      : // A merged change keeps its card, in its task's chapter where a task links it: it goes out
        // with the release. A closed one keeps it as its ended row, task or none: dropped, or
        // carried by another's landing (`landedWith`), so its conversation says where it went.
        detail?.state === "merged" || detail?.state === "closed"
        ? detail
        : detail?.state === "open"
          ? newer
            ? detail
            : { ...detail, ending: true as const }
          : undefined;
  // Its Work is the detail record's, the one the pill and the sheet read: navigation carries none.
  const work = change === undefined ? undefined : detail?.work;
  if (change === undefined) return undefined;
  const named = namedDrafts(change, sources.ended);
  const releases =
    work?.state === "live" || work?.state === "merged"
      ? changeReleaseHistory(own, work, sources.releasesLanded())
      : undefined;
  return {
    ...change,
    ...(work === undefined ? {} : { work }),
    ...(releases === undefined ? {} : { releases }),
    ...(named === undefined ? {} : { named }),
    nextRelease: sources.nextRelease,
  };
}

/** Navigation's repositories of a change, each with how it merges there as its detail record judges it. */
function judgedRepos(
  listed: HqNavigationChange["repos"],
  judged: HqChange["repos"],
): ReadonlyArray<
  HqNavigationChange["repos"][number] & Pick<HqChange["repos"][number], "mergeability">
> {
  return listed.map((entry) => ({
    ...entry,
    mergeability: judged.find(({ repo }) => repo === entry.repo)?.mergeability ?? "unknown",
  }));
}

/**
 * The titles of the Drafts a change names beside it (those it holds), as their own Work names them
 * (`workTitleOf`); none before their records are read.
 */
function namedDrafts(
  change: Pick<HqChange, "holds">,
  ended: ReadonlyArray<HqChange> | undefined,
): Readonly<Record<number, string>> | undefined {
  const numbers = (change.holds ?? []).map(({ number }) => number);
  const named: Record<number, string> = {};
  for (const number of numbers) {
    const work = ended?.find((other) => other.number === number)?.work;
    if (work !== undefined && work.state !== "unknown") named[number] = work.title;
  }
  return Object.keys(named).length === 0 ? undefined : named;
}

/**
 * The application's changes whose work went into another (`changeFolds`), from navigation's
 * records of its open changes and the detail's of its settled ones.
 */
export function workFoldsOf(
  rows: ReadonlyArray<HqNavigationChange>,
  ended: ReadonlyArray<HqChange> | undefined,
): Readonly<Record<number, ChangeFold>> {
  const open = new Set(rows.map(({ number }) => number));
  return changeFolds([...rows, ...(ended ?? []).filter(({ number }) => !open.has(number))]);
}

/** Each asked change HQ lists, in the order asked, with where its work went (`workFoldsOf`). */
export function workChangesOf(
  asked: ReadonlyArray<number>,
  sources: WorkSources,
): ReadonlyArray<WorkChange> {
  const folds = workFoldsOf(sources.rows, sources.ended);
  return asked.flatMap((own) => {
    const change = workChangeOf(own, sources);
    const fold = folds[own];
    return change === undefined ? [] : [fold === undefined ? change : { ...change, fold }];
  });
}

/**
 * The asked changes whose Work verdict HQ's detail has not read: every one while the detail is
 * unread, else each navigation lists that the detail has not caught up with yet. Where such a
 * change's card goes is not known until it is read. A detail that left changes out because this
 * build could not read them (`undecoded`, `readEach`) has answered: what it left out is read, and
 * nothing waits for it.
 */
export function workUnreadOf(
  asked: ReadonlyArray<number>,
  sources: Pick<WorkSources, "rows" | "ended"> & { readonly undecoded?: number },
): ReadonlyArray<number> {
  const { rows, ended } = sources;
  if (ended === undefined) return asked;
  if ((sources.undecoded ?? 0) > 0) return [];
  return asked.filter(
    (own) =>
      rows.some(({ number }) => number === own) && !ended.some(({ number }) => number === own),
  );
}

/**
 * The open change that holds the application's setup, among the open changes navigation lists: a
 * recipe change (`isRecipeChange`), the first where there are several; a code change that adds a
 * part touches the setup repository too and is no setup change, nor is a design's own.
 */
export function setupChangeOf(
  rows: ReadonlyArray<HqNavigationChange>,
): HqNavigationChange | undefined {
  return rows
    .filter((change) => isRecipeChange(change) && !isDesignChange(change))
    .sort((left, right) => left.number - right.number)[0];
}
