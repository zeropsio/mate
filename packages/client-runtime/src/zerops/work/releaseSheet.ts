/**
 * The release sheet (docs/architecture/project-board.md §2, §3.10): every change a release of the
 * application's merged work takes to Production, as HQ lists them (`releaseChanges`), each
 * repository's merges newest first, and what a release of part of `main` takes. HQ owns the cut
 * (G1): a carried merge `needs` the carried merges before it in its repository, so choosing a merge
 * takes every earlier one with it and leaving one out leaves every later one in Merged.
 *
 * @module zerops/work/releaseSheet
 */
import { changeWorkKey, type HqWork } from "@t3tools/shared/hqWork";

import type { HqAppDetailFields } from "@t3tools/shared/hqStream";

/** HQ's list of every change a release carries (app detail `releaseChanges`). */
type HqReleaseChanges = (typeof HqAppDetailFields)["releaseChanges"]["Type"];

/** Where a change a release carries stands on Stage, from its Work row; none without one. */
export type ReleaseStageMark = "on-stage" | "deploying-on-stage" | "failed-on-stage" | "none";

/** What the sheet joins to a change from its Work row: its Mate, its merge and its Stage. */
export interface ReleaseSheetRowFacts {
  readonly mate: string | null;
  readonly mergedAt: string | undefined;
  readonly stage: ReleaseStageMark;
}

/** One change the release takes, as the sheet lists it. */
export interface ReleaseSheetChange {
  /** Its Work key, `c:<repo>:<number>`: what a release of part of main names. */
  readonly key: string;
  readonly repo: string;
  readonly number: number;
  readonly title: string;
  /** The Mate that made it; none for a merge on GitHub or a change Work has no row of. */
  readonly mate: string | null;
  readonly mergedAt: string | undefined;
  readonly stage: ReleaseStageMark;
  /** The carried changes a release of it takes with it (HQ's `needs`). */
  readonly needs: ReadonlyArray<string>;
}

/** A repository's changes in the release, newest merge first. */
export interface ReleaseSheetRepo {
  readonly repo: string;
  readonly changes: ReadonlyArray<ReleaseSheetChange>;
}

/** The sheet's one answer: still read, or every change the release takes. */
export type ReleaseSheetRead =
  | { readonly s: "reading" }
  | {
      readonly s: "known";
      readonly repos: ReadonlyArray<ReleaseSheetRepo>;
      readonly count: number;
      /** HQ names what each change needs, so part of main can go; never for a single change. */
      readonly choosable: boolean;
    };

/** What the person releases: all of main, the happy path, or the changes they chose. */
export type ReleaseChoice =
  | { readonly c: "all" }
  | { readonly c: "some"; readonly goes: ReadonlySet<string> };

/**
 * The sheet from HQ's list of what a release carries, its Work answer's release (`carries`,
 * `needs`) and the Work rows it joins for each change's Mate, merge and Stage. Every listed change
 * is drawn, a change Work has no row of included; within a repository the change needing the most
 * goes first, which is `main`'s newest.
 */
export function releaseSheetOf(
  changes: HqReleaseChanges | undefined,
  release: HqWork["release"] | undefined,
  factsOf: (key: string) => ReleaseSheetRowFacts | undefined,
): ReleaseSheetRead {
  if (changes === undefined || changes.state === "pending") return { s: "reading" };
  const needs = release?.needs;
  const byRepo = new Map<string, ReleaseSheetChange[]>();
  for (const { repo, number, title } of changes.changes) {
    const key = changeWorkKey(repo, number);
    const facts = factsOf(key);
    const listed = byRepo.get(repo) ?? [];
    listed.push({
      key,
      repo,
      number,
      title,
      mate: facts?.mate ?? null,
      mergedAt: facts?.mergedAt,
      stage: facts?.stage ?? "none",
      needs: needs?.[key] ?? [],
    });
    byRepo.set(repo, listed);
  }
  const carried = new Set(release?.carries ?? []);
  const count = changes.changes.length;
  return {
    s: "known",
    repos: [...byRepo].map(([repo, listed]) => ({
      repo,
      changes: [...listed].sort((a, b) => b.needs.length - a.needs.length),
    })),
    count,
    choosable:
      count > 1 &&
      needs !== undefined &&
      release?.candidate != null &&
      changes.changes.every(({ repo, number }) => carried.has(changeWorkKey(repo, number))),
  };
}

const allKeys = (sheet: Extract<ReleaseSheetRead, { s: "known" }>) =>
  sheet.repos.flatMap((repo) => repo.changes.map((change) => change.key));

/**
 * The choice after the person turns one change on or off: on takes every change it needs with it;
 * off leaves every change that needs it in Merged too. Turned on whole, it is all of main again.
 */
export function releaseChoose(
  sheet: Extract<ReleaseSheetRead, { s: "known" }>,
  choice: ReleaseChoice,
  key: string,
  on: boolean,
): ReleaseChoice {
  const every = allKeys(sheet);
  const goes = new Set(choice.c === "all" ? every : choice.goes);
  const changes = sheet.repos.flatMap((repo) => repo.changes);
  if (on) {
    goes.add(key);
    for (const needed of changes.find((change) => change.key === key)?.needs ?? [])
      goes.add(needed);
  } else {
    goes.delete(key);
    for (const change of changes) if (change.needs.includes(key)) goes.delete(change.key);
  }
  return every.every((each) => goes.has(each)) ? { c: "all" } : { c: "some", goes };
}

/** What the release request names: nothing for all of main, else the chosen Work keys in order. */
export function releaseSelection(
  sheet: ReleaseSheetRead,
  choice: ReleaseChoice,
): ReadonlyArray<string> | undefined {
  if (choice.c === "all" || sheet.s !== "known") return undefined;
  return allKeys(sheet).filter((key) => choice.goes.has(key));
}

/** The sheet's words for a choice: the quiet way in, the way back, and what goes and stays. */
export const RELEASE_SHEET_CHOICE_WORDS = {
  choose: "Release only part of main…",
  all: "Release all of main",
  stays: "stays in Merged",
  goes: (going: number, count: number) =>
    going === 0
      ? "Choose at least one change"
      : `${String(going)} of ${String(count)} go · ${String(count - going)} stay in Merged`,
} as const;
