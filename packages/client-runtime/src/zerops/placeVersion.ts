/**
 * A version's label, the one owner: what runs at a place and how a version is written.
 *
 * - What runs at a place: its active version, which a build leaves running until the new one
 *   goes live; on a Stage, the merge whose commit it runs; on Production, since when.
 * - How a place writes it: the label (`DeployedVersion.label`, the tag or name, else the short
 *   commit), in the same words on Places, the Overview and the project's addresses.
 * - How a deploy's name is written where a deploy names what it shipped (`versionNameLabel`).
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module placeVersion
 */
import type { HqChange } from "@t3tools/shared/hqChanges";

import { displayVersionName } from "./activity/pipelineReadout.ts";
import type { GroupFlowStop } from "./groupFlow.ts";
import { mateProjectOfBranch } from "./mateIdentity.ts";
import { PHASE_WORDS } from "./phaseWords.ts";
import type { FlowPullRequest } from "./projectFlow.ts";
import {
  parseDirtyVersionName,
  parseVersionName,
  resolveCommit,
  sameCommit,
  SHORT_SHA_LENGTH,
} from "./versionName.ts";
import { changeWorkTitle, type WorkTitleRows } from "./work/workTitle.ts";

/** A merged change, as HQ or the flow keys it: a Stage's commit names only its merge. */
export type MergedChange =
  | Pick<HqChange, "repo" | "number" | "mergedSha" | "mergedAt">
  | Pick<FlowPullRequest, "repository" | "number" | "mergeCommitSha" | "mergedAt">;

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
      /** The application's Work rows (appWork), which name the merge it runs. */
      readonly workRows: WorkTitleRows | undefined;
    }
  | { readonly role: "production"; readonly since?: string | undefined };

const shaOf = (change: MergedChange) =>
  "repo" in change ? (change.mergedSha ?? undefined) : change.mergeCommitSha;

/**
 * What a place runs: the active version, also while a different one builds. `undefined` where
 * nothing runs there or nothing says what.
 */
export function placeVersion(
  stop: Pick<GroupFlowStop, "state" | "version" | "activeWhileDeploying">,
  of: PlaceVersionOf,
): PlaceVersion | undefined {
  const deploying = stop.state === "deploying";
  const version = deploying ? stop.activeWhileDeploying?.version : stop.version;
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
      ...(change === undefined || !("workRows" in of)
        ? {}
        : { title: changeWorkTitle(change, of.workRows) }),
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

/** One place's version line, for a place that runs a version without a public address. */
export interface PlaceVersionLine {
  readonly kind: "stage" | "production";
  readonly environmentId: string | undefined;
  readonly projectId: string | undefined;
  readonly label: string | undefined;
  readonly line: ReadonlyArray<string>;
}

/** Each place's version line, in the places' order. */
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
    line: [PHASE_WORDS[place.role], ...placeVersionParts(place, formatMoment)].filter(hasWord),
  }));
}

/** A sha with its branch or tag — a Mate's own working branch never named. */
function labelled(label: string | undefined, sha: string): string {
  return label === undefined || mateProjectOfBranch(label) !== undefined ? sha : `${label} ${sha}`;
}

/**
 * A deploy's version as a person reads it, wherever a deploy names the version it shipped (its
 * card, its row in the chat, its result row): the name zcp, HQ's Core or main's broker wrote, read
 * through `parseVersionName`, as its branch or tag and short sha (`main 7e2d4c1`,
 * `v0.1.0 7e2d4c1`); a Mate's own working branch (`mate/mate-<project>`) as its sha alone; zcp's
 * push of uncommitted changes as its sha, said uncommitted. A name that spells no commit stays as
 * written; without a name, the platform's appVersion `id`.
 */
export function versionNameLabel(name: string | undefined, id?: string): string | undefined {
  if (name === undefined || name.trim().length === 0) return id;
  const dirty = parseDirtyVersionName(name);
  if (dirty !== undefined) return `${labelled(dirty.label, dirty.sha)} · uncommitted`;
  const parsed = parseVersionName(name);
  if (parsed === undefined) return displayVersionName(name);
  return labelled(parsed.label, parsed.sha.slice(0, SHORT_SHA_LENGTH));
}
