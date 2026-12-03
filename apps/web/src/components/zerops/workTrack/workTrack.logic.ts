/**
 * The stops a Mate's work passes and the furthest stop it reaches.
 * The Work bubble uses the current stop to mark its phase's build or failure.
 *
 * - An open change's place comes from its own status.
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
  changeStatus,
  PHASE_WORDS,
  type BuildState,
  type ChangePlacement,
  type ChangeStatus,
  type FlowPullRequest,
  type MateStandingLine,
} from "@t3tools/client-runtime/zerops";

import type { CardChange, PlaceLine } from "../projects/projectCard.logic";
import type { NextReleaseView } from "../system/NextRelease.logic";
import { mergedNotLive } from "../system/projectLine.logic";

export type TrackStopId = keyof typeof PHASE_WORDS;

/** A stop on the track the work passed, stands at, or has yet to reach. */
export type TrackDot = "passed" | "here" | "ahead";

export type TrackChangeKey = Pick<FlowPullRequest, "repository" | "number">;

/** What the track reads of one of the project's changes (`pageChanges`). */
export type TrackChange = Pick<CardChange, "open" | "where"> & {
  readonly pull: Pick<FlowPullRequest, "kind" | "mateProjectId">;
};

export interface WorkTrackInput {
  /** This Mate's open changes. */
  readonly rows: ReadonlyArray<MateStandingLine>;
  /** It has work that has yet to reach Draft. */
  readonly notDraftYet: boolean;
  /** The project as its line reads it; `undefined` while its places or changes are unread. */
  readonly project:
    | {
        /** The Mate, by its Zerops project. */
        readonly mine: string;
        readonly ladder?: ChangePlacement["ladder"];
        /** The first Stage the application ladder says a merge feeds, with its place and deploys. */
        readonly stage:
          | {
              readonly place: PlaceLine | undefined;
              readonly deploys?:
                | {
                    readonly environment: NonNullable<ChangePlacement["environments"]>[number];
                    readonly merged: ReadonlyArray<
                      Pick<FlowPullRequest, "kind" | "mateProjectId" | "mergeCommitSha" | "title"> &
                        TrackChangeKey
                    >;
                  }
                | undefined;
            }
          | undefined;
        /** Production's line; none: the project has no production yet. */
        readonly production: PlaceLine | undefined;
        /** The project's changes, open and merged, every Mate's. */
        readonly changes: ReadonlyArray<TrackChange>;
        /** The next release as every page offers it; `none` where the reader may not release. */
        readonly release: NextReleaseView;
      }
    | undefined;
}

export interface TrackBuild {
  readonly change: TrackChangeKey;
  readonly title: string;
  readonly status: ChangeStatus;
}

export interface TrackStop {
  readonly id: TrackStopId;
  readonly name: string;
  readonly builds: ReadonlyArray<TrackBuild>;
  /** A place's own line, Stage's and Production's: what it runs, its address. */
  readonly place?: PlaceLine | undefined;
  /** What production does not run yet, or the release on its way, and its one press. */
  readonly release?: { readonly words: string; readonly verb: string | undefined } | undefined;
}

export type TrackFace =
  /** This Mate has made nothing. */
  | { readonly kind: "none" }
  /** The project's changes are unread. */
  | { readonly kind: "held" }
  | {
      readonly kind: "building";
      readonly word: "Checking" | "Building";
      readonly progress?: Extract<BuildState, { readonly kind: "building" }>["progress"];
    }
  | { readonly kind: "failed"; readonly word: string }
  | { readonly kind: "reached"; readonly word: string };

export interface WorkTrack {
  readonly face: TrackFace;
  /** One per stop, in order. */
  readonly dots: ReadonlyArray<{ readonly id: TrackStopId; readonly dot: TrackDot }>;
  readonly stops: ReadonlyArray<TrackStop>;
}

/** The furthest any of this Mate's work went: where it stands, and how far along the stops. */
type Reached = { readonly word: string; readonly at: number; readonly here: boolean };

function stageTrackBuilds(project: WorkTrackInput["project"]): ReadonlyArray<TrackBuild> {
  if (project?.stage?.deploys === undefined) return [];
  const { environment, merged } = project.stage.deploys;
  const placement = {
    ladder: project.ladder,
    environments: [environment],
    stageScope: "current",
  } as const;
  return merged.flatMap((change): ReadonlyArray<TrackBuild> => {
    if (change.kind !== "code" || change.mateProjectId !== project.mine) return [];
    const status = changeStatus(
      {
        repo: change.repository,
        number: change.number,
        title: change.title,
        state: "merged",
        mergedSha: change.mergeCommitSha,
      },
      undefined,
      placement,
    );
    return status.kind === "arrived" ? [] : [{ change, title: change.title, status }];
  });
}

export function workTrack(input: WorkTrackInput): WorkTrack {
  const { rows, project } = input;
  const previewBuilds: TrackBuild[] = [];
  let hasDraft = false;
  let hasPreview = false;
  for (const row of rows) {
    const { status } = row;
    if (status.place === "preview") {
      if (status.build !== undefined) previewBuilds.push({ change: row, title: row.title, status });
      else hasPreview = true;
    } else if (status.place === "draft") {
      hasDraft = true;
    }
  }
  const stageBuilds = stageTrackBuilds(project);
  const ids: TrackStopId[] = ["draft", "preview"];
  if (project?.stage !== undefined) ids.push("stage");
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
    const builds = id === "preview" ? previewBuilds : id === "stage" ? stageBuilds : [];
    const place =
      id === "stage"
        ? project?.stage?.place
        : id === "production"
          ? project?.production
          : undefined;
    const said = id === releaseOn ? release : undefined;
    return {
      id,
      name: PHASE_WORDS[id],
      builds,
      ...(place === undefined ? {} : { place }),
      ...(said === undefined ? {} : { release: said }),
    };
  });

  const previewFailure = previewBuilds.find(({ status }) => status.failureLabel !== undefined)
    ?.status.failureLabel;
  const stageFailure = stageBuilds.find(({ status }) => status.failureLabel !== undefined)?.status
    .failureLabel;
  const failure = previewFailure ?? stageFailure;
  const active =
    previewFailure !== undefined
      ? "preview"
      : stageFailure !== undefined
        ? "stage"
        : previewBuilds.length > 0
          ? "preview"
          : stageBuilds.length > 0
            ? "stage"
            : undefined;
  const reached =
    active === undefined
      ? furthest(input, { preview: hasPreview, draft: hasDraft })
      : { word: PHASE_WORDS[active], at: ids.indexOf(active), here: true };
  const previewBuild = previewBuilds.find(({ status }) => status.kind === "building")?.status.build;
  const face: TrackFace =
    failure !== undefined
      ? { kind: "failed", word: failure }
      : active !== undefined
        ? {
            kind: "building",
            word: active === "preview" ? "Checking" : "Building",
            progress:
              active === "preview" && previewBuild?.kind === "building"
                ? previewBuild.progress
                : undefined,
          }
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
  return { face, dots, stops };
}

/**
 * The furthest stop of this Mate's open work, or where its finished work reached once it closes.
 */
function furthest(
  { rows, project, notDraftYet }: WorkTrackInput,
  placed: { readonly preview: boolean; readonly draft: boolean },
): Reached | undefined {
  if (placed.preview) return { word: PHASE_WORDS.preview, at: 1, here: true };
  if (placed.draft) return { word: PHASE_WORDS.draft, at: 0, here: true };
  if (notDraftYet) return { word: "Not a draft yet", at: 0, here: false };
  if (rows.length > 0) return { word: "View", at: -1, here: false };
  const mine = (project?.changes ?? []).filter(
    (change) => change.pull.mateProjectId === project?.mine && change.pull.kind === "code",
  );
  const stageAt = project?.stage === undefined ? undefined : 2;
  const productionAt = 2 + (stageAt === undefined ? 0 : 1);
  if (mine.some((change) => change.where?.kind === "released" && change.where.live))
    return { word: PHASE_WORDS.production, at: productionAt, here: true };
  if (stageAt !== undefined && mine.some((change) => change.where?.kind === "on-stage"))
    return { word: PHASE_WORDS.stage, at: stageAt, here: true };
  if (mine.some((change) => !change.open && change.where !== undefined))
    return { word: PHASE_WORDS.stage, at: stageAt ?? productionAt, here: false };
  return undefined;
}
