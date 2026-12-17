/**
 * `place.version`: what a Stage or the Production runs, also while a different version builds, and
 * the words a place says it in. The place directory's address list reads it (`appAddresses`).
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module data/projections/place/placeVersion
 */
import type { HqChange } from "@t3tools/shared/hqChanges";

import type { GroupFlowStop } from "../../../zerops/groupFlow.ts";
import type { PlaceVersionLine } from "../../../zerops/placeAddresses.ts";
import { PLACE_WORDS } from "../../../zerops/phaseWords.ts";
import { resolveCommit, sameCommit } from "../../../zerops/versionName.ts";
import { changeWorkTitle } from "../../../zerops/work/workTitle.ts";

/**
 * A merged change, as HQ or the flow keys it: a Stage's commit names only a merge, one per
 * repository it merged into.
 */
export type MergedChange = {
  readonly number: number;
  readonly mergedAt?: string | null | undefined;
  readonly work?: HqChange["work"] | undefined;
  readonly repos: ReadonlyArray<{ readonly mergedSha?: string | null | undefined }>;
};

/** The version a Stage runs, with the merge that produced it where one is known. */
export interface StageVersion {
  readonly role: "stage";
  /** The label a place writes for it; `undefined` while nothing runs there. */
  readonly label?: string | undefined;
  readonly title?: string;
  /** When its merge landed. */
  readonly at?: string;
}

/** The version Production runs, or the statement that it runs outside Mate. */
export interface ProductionVersion {
  readonly role: "production";
  readonly label?: string;
  /** Since when it runs. */
  readonly at?: string;
  readonly outside?: true;
}

export type PlaceVersion = (StageVersion | ProductionVersion) & {
  /** The commit as the name spells it, compared with `sameCommit`; `undefined` for a hand name. */
  readonly sha?: string | undefined;
  /** What tells one running version from another (a new deploy of the same commit included). */
  readonly key: string | undefined;
};

export type PlaceVersionOf =
  | { readonly role: "stage"; readonly merged?: undefined }
  | {
      readonly role: "stage";
      readonly merged: ReadonlyArray<MergedChange> | undefined;
    }
  | { readonly role: "production"; readonly since?: string | undefined };

const shasOf = (change: MergedChange) =>
  change.repos.flatMap(({ mergedSha }) => (mergedSha == null ? [] : [mergedSha]));

/**
 * What a place runs: the active version, also while a different one builds. `undefined` where
 * nothing runs there or nothing says what.
 */
export function placeVersion(
  stop: Pick<GroupFlowStop, "served">,
  of: PlaceVersionOf,
): PlaceVersion | undefined {
  const version = stop.served;
  if (version === undefined) return undefined;
  const { label, sha } = version;
  if (of.role === "stage") {
    const merged = of.merged ?? [];
    const commit = sha === undefined ? undefined : resolveCommit(sha, merged.flatMap(shasOf));
    const change =
      commit === undefined
        ? undefined
        : merged.find((entry) => shasOf(entry).some((each) => sameCommit(commit, each)));
    return {
      role: "stage",
      label,
      sha,
      key: sha ?? label,
      ...(change === undefined ? {} : { title: changeWorkTitle(change) }),
      ...(change?.mergedAt == null ? {} : { at: change.mergedAt }),
    };
  }
  // Since HQ ended the release it runs live (`releaseLiveAt`), never since a deploy of it: a
  // release that changed no code reuses the deploy before it.
  const at = label === undefined ? undefined : of.since;
  return {
    role: "production",
    ...(label === undefined ? {} : { label }),
    sha,
    ...(at === undefined ? {} : { at }),
    key: label === undefined ? undefined : JSON.stringify([sha ?? label, at]),
  };
}

export type PlaceMoment = (at: string | undefined, prefix?: string) => string | undefined;

const hasWord = (word: string | undefined): word is string => word !== undefined && word !== "";

/**
 * A place's version in words after its place's name: a Stage's merge and when it merged, or
 * `main` and its label where no merge names it (a Stage of several parts runs a commit in each,
 * so one part's commit never stands beside the merge that names them all); Production's label and
 * since when, or that it runs outside Mate. The title keeps the first position so a surface can
 * draw it apart.
 */
export function placeVersionParts(
  version: StageVersion | ProductionVersion,
  formatMoment: PlaceMoment,
): ReadonlyArray<string | undefined> {
  if (version.role === "stage") {
    const title = version.title?.trim();
    return title
      ? [title, formatMoment(version.at, "merged ")]
      : ["main", version.label, formatMoment(version.at, "merged ")];
  }
  return version.outside ? [undefined, "outside Mate"] : [version.label, formatMoment(version.at)];
}

/** Each place's version line, in the places' order, opening on the place's name. */
export function placeVersionLines(
  places: ReadonlyArray<
    (StageVersion | ProductionVersion) & {
      readonly environmentId?: string;
      readonly projectId: string | undefined;
    }
  >,
  formatMoment: PlaceMoment,
): ReadonlyArray<PlaceVersionLine> {
  return places.map((place) => ({
    kind: place.role,
    environmentId: place.environmentId,
    projectId: place.projectId,
    label: place.label,
    ...(place.role === "stage" && place.title !== undefined ? { title: place.title } : {}),
    line: [PLACE_WORDS[place.role], ...placeVersionParts(place, formatMoment)].filter(hasWord),
  }));
}
