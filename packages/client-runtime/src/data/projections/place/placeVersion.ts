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
import type { FlowPullRequest } from "../../../zerops/projectFlow.ts";
import { resolveCommit, sameCommit } from "../../../zerops/versionName.ts";
import { changeWorkTitle } from "../../../zerops/work/workTitle.ts";

/** A merged change, as HQ or the flow keys it: a Stage's commit names only its merge. */
export type MergedChange =
  | Pick<HqChange, "repo" | "number" | "mergedSha" | "mergedAt" | "work">
  | Pick<FlowPullRequest, "repository" | "number" | "mergeCommitSha" | "mergedAt" | "work">;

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

const shaOf = (change: MergedChange) =>
  "repo" in change ? (change.mergedSha ?? undefined) : change.mergeCommitSha;

/**
 * What a place runs: the active version, also while a different one builds. `undefined` where
 * nothing runs there or nothing says what.
 */
export function placeVersion(
  stop: Pick<GroupFlowStop, "served" | "activeWhileDeploying">,
  of: PlaceVersionOf,
): PlaceVersion | undefined {
  const version = stop.served;
  if (version === undefined) return undefined;
  const { label, sha } = version;
  if (of.role === "stage") {
    const merged = of.merged ?? [];
    const commit = sha === undefined ? undefined : resolveCommit(sha, merged.map(shaOf));
    const change =
      commit === undefined ? undefined : merged.find((entry) => sameCommit(commit, shaOf(entry)));
    return {
      role: "stage",
      label,
      sha,
      key: sha ?? label,
      ...(change === undefined ? {} : { title: changeWorkTitle(change) }),
      ...(change?.mergedAt == null ? {} : { at: change.mergedAt }),
    };
  }
  const at = label === undefined ? undefined : (stop.activeWhileDeploying?.activatedAt ?? of.since);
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
 * A place's version in words after its place's name: a Stage's merge (or `main`), its label and
 * when it merged; Production's label and since when, or that it runs outside Mate. The title
 * keeps the first position so a surface can draw it apart.
 */
export function placeVersionParts(
  version: StageVersion | ProductionVersion,
  formatMoment: PlaceMoment,
): ReadonlyArray<string | undefined> {
  if (version.role === "stage")
    return [version.title?.trim() || "main", version.label, formatMoment(version.at, "merged ")];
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
