/**
 * Where a Mate's work stands, as its top bar's pill and the pill's popover say it: the stops its
 * work passes — Draft, Preview, the stage `main` feeds, Production — each with this Mate's open
 * changes that stand there, and the furthest stop any of its work has reached.
 *
 * - An open change stands at Draft until it runs on Preview or a version is accepted; its row is
 *   the pill's own (`mateStandingRows`).
 * - Stage and Production are places: what they run and their address are their own line
 *   (`placeLineView`). What is merged and not live yet is counted once, on the stage's line, or on
 *   production's where the project has no stage, with the release's one press where the reader may
 *   release (`nextReleaseView`).
 * - A stop the project does not have (no stage, no production yet) is not a stop of the track.
 * - While something is going on the Preview or Stage, its build stands at that stop and supplies
 *   the quiet face. Otherwise the track places open work before past results.
 *
 * Pure: no React, no clock.
 */
import {
  buildWords,
  changeOnStage,
  offered,
  stopPreviewSentence,
  type AppAddress,
  type FlowPullRequest,
  type MateStandingLine,
} from "@t3tools/client-runtime/zerops";
import type { HqNavigationJob } from "@t3tools/shared/hqStream";

import type { CardChange, PlaceLine } from "../projects/projectCard.logic";
import { isPreviewOf, type MateAddressSite } from "@t3tools/client-runtime/zerops/appAddresses";
import type { NextReleaseView } from "../system/NextRelease.logic";
import { mergedNotLive } from "../system/projectLine.logic";

export type TrackStopId = "draft" | "preview" | "stage" | "production";

/** A stop on the pill's mini track: went through, stands there now, or not there yet. */
export type TrackDot = "passed" | "here" | "ahead";

export type TrackChangeKey = Pick<FlowPullRequest, "repository" | "number">;

/** What the track reads of one of the project's changes (`pageChanges`). */
export type TrackChange = Pick<CardChange, "open" | "where"> & {
  readonly pull: Pick<FlowPullRequest, "kind" | "mateProjectId">;
};

export interface WorkTrackInput {
  /** This Mate's open changes, as its pill lists them. */
  readonly rows: ReadonlyArray<MateStandingLine>;
  /** The Preview's parts and what runs on them, as Sites reads them. */
  readonly previews?:
    | ReadonlyArray<Pick<Extract<MateAddressSite, { kind: "preview" }>, "observation">>
    | undefined;
  /** This Mate's Preview addresses, as the application address rule answers them. */
  readonly previewAddresses?: ReadonlyArray<AppAddress> | undefined;
  /** It has work that is no draft yet (its pill's inventory): it stands before Draft. */
  readonly notDraftYet: boolean;
  /** The project as its line reads it; `undefined` while its places or changes are unread. */
  readonly project:
    | {
        /** The Mate, by its Zerops project. */
        readonly mine: string;
        /** The stage the line stands as its Stage station (`lineStage`); none: no stage. */
        readonly stage: PlaceLine | undefined;
        /** Production's line; none: the project has no production yet. */
        readonly production: PlaceLine | undefined;
        /** The project's changes, open and merged, every Mate's. */
        readonly changes: ReadonlyArray<TrackChange>;
        /** The Stage station's HQ jobs and the changes the current deploys can be taking. */
        readonly stageDeploys?:
          | {
              readonly jobs: ReadonlyArray<HqNavigationJob>;
              readonly merged: ReadonlyArray<
                Pick<FlowPullRequest, "kind" | "mateProjectId" | "mergeCommitSha" | "title"> &
                  TrackChangeKey
              >;
            }
          | undefined;
        /** The next release as every page offers it; `none` where the reader may not release. */
        readonly release: NextReleaseView;
      }
    | undefined;
}

type TrackStopPress = {
  readonly verb: "Stop";
  readonly pin: NonNullable<MateStandingLine["status"]["stop"]>;
  readonly consequence: string | undefined;
};

export interface TrackBuild {
  readonly change: TrackChangeKey;
  readonly kind: "building" | "failed";
  readonly words: string;
  readonly press:
    | TrackStopPress
    | { readonly verb: "Review" | "See progress" | "See why" }
    | undefined;
}

export interface TrackStop {
  readonly id: TrackStopId;
  readonly name: string;
  /** This Mate's open changes standing here, in the pill's order. */
  readonly rows: ReadonlyArray<MateStandingLine>;
  readonly builds: ReadonlyArray<TrackBuild>;
  /** A place's own line, Stage's and Production's: what it runs, its address. */
  readonly place?: PlaceLine | undefined;
  readonly previews?: ReadonlyArray<PreviewLine> | undefined;
  /** What production does not run yet, or the release on its way, and its one press. */
  readonly release?: { readonly words: string; readonly verb: string | undefined } | undefined;
  /** Said where nothing of this Mate's stands here and the stop says nothing else. */
  readonly quiet: string | undefined;
}

export type TrackFace =
  /** This Mate has made nothing: no pill. */
  | { readonly kind: "none" }
  /** The project's changes are unread: the pill holds its room, its word not said yet. */
  | { readonly kind: "held" }
  | { readonly kind: "building"; readonly word: "Preview" | "Stage" }
  | { readonly kind: "failed"; readonly word: "Did not pass" }
  | { readonly kind: "reached"; readonly word: string };

export interface WorkTrack {
  readonly face: TrackFace;
  /** One per stop, in order: the pill's mini track. */
  readonly dots: ReadonlyArray<{ readonly id: TrackStopId; readonly dot: TrackDot }>;
  readonly stops: ReadonlyArray<TrackStop>;
  /** Stage and Production are not known yet: their room is held under the stops. */
  readonly held: boolean;
}

const NAMES = {
  draft: "Draft",
  preview: "Preview",
  stage: "Stage",
  production: "Production",
} as const;

const QUIET: Readonly<Partial<Record<TrackStopId, string>>> = {
  draft: "No drafts",
  stage: "Nothing on stage yet",
  production: "Nothing live yet",
};

/** The furthest any of this Mate's work went: where it stands, and how far along the stops. */
type Reached = { readonly word: string; readonly at: number; readonly here: boolean };

interface PreviewLine {
  readonly key: string;
  readonly words: string | undefined;
  readonly address: { readonly host: string; readonly url: string } | undefined;
}

function previewLine(preview: AppAddress): PreviewLine {
  const { key, line, host, url } = preview;
  return {
    key,
    words: line.length < 2 ? undefined : line.slice(1).join(" · "),
    address: offered(preview) ? { host, url } : undefined,
  };
}

function previewTrackBuild(row: MateStandingLine): TrackBuild | undefined {
  const { status } = row;
  if (status.place !== "preview" || status.build === undefined) return undefined;
  const { stop } = status;
  const press =
    stop !== undefined
      ? {
          verb: "Stop" as const,
          pin: stop,
          consequence: stopPreviewSentence(
            "expectedVersion" in stop ? stop.expectedVersion : undefined,
          ),
        }
      : status.press === "Review"
        ? { verb: status.press }
        : undefined;
  return {
    change: row,
    kind: status.kind === "failed" ? "failed" : "building",
    words: status.sentence,
    press,
  };
}

function stageTrackBuilds(project: WorkTrackInput["project"]): ReadonlyArray<TrackBuild> {
  if (project?.stageDeploys === undefined) return [];
  const { jobs, merged } = project.stageDeploys;
  const environments = [{ tier: "stage", jobs }] as const;
  return merged.flatMap((change): ReadonlyArray<TrackBuild> => {
    if (change.kind !== "code" || change.mateProjectId !== project.mine) return [];
    const state = changeOnStage(change, environments, "current");
    if (state === undefined || state.kind === "live") return [];
    const { line: words, verb } = buildWords({ place: "stage", title: change.title, state });
    return [
      {
        change,
        kind: state.kind === "failed" ? "failed" : "building",
        words,
        press: verb === "See progress" || verb === "See why" ? { verb } : undefined,
      },
    ];
  });
}

export function workTrack(input: WorkTrackInput): WorkTrack {
  const { rows, project, previews: placed = [] } = input;
  const onPreview = (row: MateStandingLine) =>
    row.kind === "change" ||
    placed.some((preview) => isPreviewOf(preview, row.repository, row.number));
  const drafts: MateStandingLine[] = [];
  const previews: MateStandingLine[] = [];
  const previewBuilds: TrackBuild[] = [];
  let hasPreviewDraft = false;
  for (const row of rows) {
    const build = previewTrackBuild(row);
    if (build !== undefined || onPreview(row)) {
      hasPreviewDraft ||= row.kind === "draft";
      if (build === undefined) previews.push(row);
      else previewBuilds.push(build);
    } else {
      drafts.push(row);
    }
  }
  const stageBuilds = stageTrackBuilds(project);
  const ids: TrackStopId[] = ["draft", "preview"];
  if (project?.stage !== undefined || stageBuilds.length > 0) ids.push("stage");
  if (project?.production !== undefined) ids.push("production");

  // What production does not run yet is said once, on the last stop before it.
  const waiting = project === undefined ? [] : mergedNotLive(project.changes);
  const since = project?.production?.addressVersion?.release;
  const view = project?.release ?? { kind: "none" };
  const release =
    view.kind === "releasing"
      ? { words: view.title, verb: view.verb }
      : view.kind === "failed"
        ? { words: view.pill, verb: view.verb }
        : waiting.length > 0
          ? {
              words: `${String(waiting.length)} merged${since === undefined ? "" : ` since ${since}`}`,
              verb: view.kind === "ready" ? view.verb : undefined,
            }
          : undefined;
  const releaseOn: TrackStopId | undefined = ids.includes("stage")
    ? "stage"
    : ids.includes("production")
      ? "production"
      : undefined;

  const stops = ids.map((id): TrackStop => {
    const here = id === "draft" ? drafts : id === "preview" ? previews : [];
    const builds = id === "preview" ? previewBuilds : id === "stage" ? stageBuilds : [];
    const place =
      id === "stage" ? project?.stage : id === "production" ? project?.production : undefined;
    const said = id === releaseOn ? release : undefined;
    const empty =
      builds.length === 0 &&
      (place === undefined
        ? here.length === 0 && (id !== "draft" || !hasPreviewDraft)
        : said === undefined && place.nothingDeployed === true);
    return {
      id,
      name: NAMES[id],
      rows: here,
      builds,
      ...(place === undefined ? {} : { place }),
      ...(id === "preview" ? { previews: input.previewAddresses?.map(previewLine) } : {}),
      ...(said === undefined ? {} : { release: said }),
      quiet: empty ? QUIET[id] : undefined,
    };
  });

  const previewFailed = previewBuilds.some((build) => build.kind === "failed");
  const stageFailed = stageBuilds.some((build) => build.kind === "failed");
  const active = previewFailed
    ? "preview"
    : stageFailed
      ? "stage"
      : previewBuilds.length > 0
        ? "preview"
        : stageBuilds.length > 0
          ? "stage"
          : undefined;
  const reached =
    active === undefined
      ? furthest(input, previews.length > 0)
      : { word: NAMES[active], at: ids.indexOf(active), here: true };
  const face: TrackFace =
    previewFailed || stageFailed
      ? { kind: "failed", word: "Did not pass" }
      : active !== undefined
        ? { kind: "building", word: NAMES[active] }
        : project === undefined
          ? rows.length === 0 && !input.notDraftYet
            ? { kind: "none" }
            : { kind: "held" }
          : reached === undefined
            ? { kind: "none" }
            : { kind: "reached", word: reached.word };
  const dots = ids.map((id, at) => ({
    id,
    dot:
      reached === undefined || (project === undefined && active === undefined) || at > reached.at
        ? ("ahead" as const)
        : at === reached.at && reached.here
          ? ("here" as const)
          : at === reached.at
            ? ("ahead" as const)
            : ("passed" as const),
  }));
  return { face, dots, stops, held: project === undefined };
}

/**
 * The furthest stop of this Mate's open work, or where its finished work reached once it closes.
 */
function furthest(
  { rows, project, notDraftYet }: WorkTrackInput,
  onPreview: boolean,
): Reached | undefined {
  if (onPreview) return { word: "Preview", at: 1, here: true };
  if (rows.length > 0) return { word: "Draft", at: 0, here: true };
  if (notDraftYet) return { word: "Not a draft yet", at: 0, here: false };
  const mine = (project?.changes ?? []).filter(
    (change) => change.pull.mateProjectId === project?.mine && change.pull.kind === "code",
  );
  const stageAt = project?.stage === undefined ? undefined : 2;
  const productionAt = 2 + (stageAt === undefined ? 0 : 1);
  if (mine.some((change) => change.where?.kind === "released" && change.where.live))
    return { word: "Live", at: productionAt, here: true };
  if (stageAt !== undefined && mine.some((change) => change.where?.kind === "on-stage"))
    return { word: "On stage", at: stageAt, here: true };
  if (mine.some((change) => !change.open && change.where !== undefined))
    return { word: "Merged", at: stageAt ?? productionAt, here: false };
  return undefined;
}
