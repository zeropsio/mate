import type { MateStandingLine } from "../SidebarProjectReview.logic";
/**
 * Where a Mate's work stands, as its top bar's pill and the pill's popover say it: the stops its
 * work passes — Draft, Preview, the stage `main` feeds, Production — each with this Mate's open
 * changes that stand there, and the furthest stop any of its work has reached.
 *
 * - An open change's place comes from its own status. Accepted changes away from Preview
 *   still have a row in the pill.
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
  stageWorkStatus,
  offered,
  type AppAddress,
  type BuildState,
  type ChangePlacement,
  type ChangeStatus,
  type FlowPullRequest,
} from "@t3tools/client-runtime/zerops";
import { workLadder } from "@t3tools/client-runtime/zerops/work/workLadder";
import { workStep } from "@t3tools/client-runtime/zerops/work/workStep";

import type { CardChange, PlaceLine } from "../projects/projectCard.logic";
import type { NextReleaseView } from "../system/NextRelease.logic";
import { mergedNotLive } from "../system/projectLine.logic";

export type TrackStopId = "draft" | "preview" | "stage" | "production";

/** A stop on the pill's mini track: went through, stands there now, or not there yet. */
export type TrackDot = "passed" | "here" | "ahead";

export type TrackChangeKey = Pick<FlowPullRequest, "repository" | "number">;

/** What the track reads of one of the project's changes (`pageChanges`). */
export type TrackChange = Pick<CardChange, "open" | "where"> & {
  readonly pull: Pick<FlowPullRequest, "kind" | "mateProjectId" | "work">;
};

export interface WorkTrackInput {
  /** This Mate's open changes, as its pill lists them. */
  readonly rows: ReadonlyArray<MateStandingLine>;
  /** This Mate's Preview addresses, as the application address rule answers them. */
  readonly previewAddresses?: ReadonlyArray<AppAddress> | undefined;
  /** It has work that is no draft yet (its pill's inventory): it stands before Draft. */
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
                      Pick<
                        FlowPullRequest,
                        "kind" | "mateProjectId" | "mergeCommitSha" | "title" | "work"
                      > &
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
  | {
      readonly kind: "building";
      readonly word: "Preview" | "Stage";
      readonly progress?: Extract<BuildState, { readonly kind: "building" }>["progress"];
    }
  | { readonly kind: "failed"; readonly word: string }
  | { readonly kind: "reached"; readonly word: string };

export interface WorkTrack {
  readonly face: TrackFace;
  /** One per stop, in order: the pill's mini track. */
  readonly dots: ReadonlyArray<{ readonly id: TrackStopId; readonly dot: TrackDot }>;
  readonly stops: ReadonlyArray<TrackStop>;
  readonly unplaced: ReadonlyArray<MateStandingLine>;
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
    const status = stageWorkStatus(
      { ...change, repo: change.repository, mergedSha: change.mergeCommitSha ?? null },
      placement,
    );
    if (status === undefined || status.kind === "arrived") return [];
    return [{ change, title: change.title, status }];
  });
}

export function workTrack(input: WorkTrackInput): WorkTrack {
  const { rows, project } = input;
  const drafts: MateStandingLine[] = [];
  const previews: MateStandingLine[] = [];
  const unplaced: MateStandingLine[] = [];
  const previewBuilds: TrackBuild[] = [];
  let hasPreviewDraft = false;
  for (const row of rows) {
    const { status } = row;
    const { current } = workLadder(row.step);
    if (status.place === "preview") {
      hasPreviewDraft ||= row.kind === "draft";
      if (status.build !== undefined) previewBuilds.push({ change: row, title: row.title, status });
      else previews.push(row);
    } else if (current === "working-on" && status.place === "draft") {
      drafts.push(row);
    } else {
      unplaced.push(row);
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
    const here = id === "draft" ? drafts : id === "preview" ? previews : [];
    const builds = id === "preview" ? previewBuilds : id === "stage" ? stageBuilds : [];
    const place =
      id === "stage"
        ? project?.stage?.place
        : id === "production"
          ? project?.production
          : undefined;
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
      ? furthest(input, { preview: previews.length > 0, draft: drafts.length > 0 })
      : { word: NAMES[active], at: ids.indexOf(active), here: true };
  const previewBuild = previewBuilds.find(({ status }) => status.kind === "building")?.status.build;
  const face: TrackFace =
    failure !== undefined
      ? { kind: "failed", word: failure }
      : active !== undefined
        ? {
            kind: "building",
            word: NAMES[active],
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
  return { face, dots, stops, unplaced, held: project === undefined };
}

/**
 * The furthest stop of this Mate's open work, or where its finished work reached once it closes.
 */
function furthest(
  { rows, project, notDraftYet }: WorkTrackInput,
  placed: { readonly preview: boolean; readonly draft: boolean },
): Reached | undefined {
  if (placed.preview) return { word: "Preview", at: 1, here: true };
  if (placed.draft) return { word: "Draft", at: 0, here: true };
  if (notDraftYet) return { word: "Not a draft yet", at: 0, here: false };
  if (rows.length > 0) return { word: "View", at: -1, here: false };
  const mine = (project?.changes ?? []).flatMap(({ pull, open }) => {
    if (
      open ||
      pull.mateProjectId !== project?.mine ||
      pull.kind !== "code" ||
      pull.work === undefined
    )
      return [];
    const step = workStep(pull.work, {}, { mateName: "Its Mate", person: () => undefined });
    const { current } = workLadder(step);
    return [{ current, step, stage: pull.work.stands?.stage === true }];
  });
  const stageAt = project?.stage === undefined ? undefined : 2;
  const productionAt = 2 + (stageAt === undefined ? 0 : 1);
  const live = mine.find(({ current, step }) => current === "live" && step.state === "live");
  if (live !== undefined) return { word: live.step.word, at: productionAt, here: true };
  const staged = mine.find(({ current, stage }) => current === "merged" && stage);
  if (stageAt !== undefined && staged !== undefined)
    return { word: staged.step.word, at: stageAt, here: true };
  const merged = mine.find(({ step }) => step.state === "merged");
  if (merged !== undefined)
    return { word: merged.step.word, at: stageAt ?? productionAt, here: false };
  return undefined;
}
