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
 * - The face: the furthest stop reached, live over on stage over merged over Preview over Draft
 *   over work that is no draft yet, with open work taking precedence over a past result.
 *
 * Pure: no React, no clock.
 */
import type { FlowPullRequest } from "@t3tools/client-runtime/zerops";

import { formatShortTimestamp } from "~/timestampFormat";
import { addressTime } from "../browserSites.logic";
import type { CardChange, PlaceLine } from "../projects/projectCard.logic";
import { isPreviewOf, type MatePreview } from "../SidebarProjectSites.logic";
import type { NextReleaseView } from "../system/NextRelease.logic";
import { placeLineView } from "../system/PlaceLine.logic";
import { mergedNotLive } from "../system/projectLine.logic";

export type TrackStopId = "draft" | "preview" | "stage" | "production";

/** A stop on the pill's mini track: went through, stands there now, or not there yet. */
export type TrackDot = "passed" | "here" | "ahead";

/** What the track reads of a row: whether a version of it is accepted. */
type TrackRow = Pick<FlowPullRequest, "repository" | "number"> & {
  readonly kind: "draft" | "change";
};

/** What the track reads of one of the project's changes (`pageChanges`). */
export type TrackChange = Pick<CardChange, "open" | "where"> & {
  readonly pull: Pick<FlowPullRequest, "kind" | "mateProjectId">;
};

export interface WorkTrackInput<Row extends TrackRow> {
  /** This Mate's open changes, as its pill lists them. */
  readonly rows: ReadonlyArray<Row>;
  /** The Preview's parts and what runs on them, as Sites reads them. */
  readonly previews?: ReadonlyArray<MatePreview> | undefined;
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
        /** When Production took the release it serves. */
        readonly productionActivatedAt?: string | undefined;
        /** The project's changes, open and merged, every Mate's. */
        readonly changes: ReadonlyArray<TrackChange>;
        /** The next release as every page offers it; `none` where the reader may not release. */
        readonly release: NextReleaseView;
      }
    | undefined;
}

export interface TrackStop<Row> {
  readonly id: TrackStopId;
  readonly name: string;
  /** This Mate's open changes standing here, in the pill's order. */
  readonly rows: ReadonlyArray<Row>;
  /** A place's own line, Stage's and Production's: what it runs, its address. */
  readonly place?: PlaceLine | undefined;
  /** Production's activation time on its address line. */
  readonly activationTime?: string | undefined;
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
  | { readonly kind: "reached"; readonly word: string };

export interface WorkTrack<Row> {
  readonly face: TrackFace;
  /** One per stop, in order: the pill's mini track. */
  readonly dots: ReadonlyArray<{ readonly id: TrackStopId; readonly dot: TrackDot }>;
  readonly stops: ReadonlyArray<TrackStop<Row>>;
  /** Stage and Production are not known yet: their room is held under the stops. */
  readonly held: boolean;
}

const NAMES: Readonly<Record<TrackStopId, string>> = {
  draft: "Draft",
  preview: "Preview",
  stage: "Stage",
  production: "Production",
};

const QUIET: Readonly<Partial<Record<TrackStopId, string>>> = {
  draft: "No drafts",
  stage: "Nothing on stage yet",
  production: "Nothing live yet",
};

/** The furthest any of this Mate's work went: where it stands, and how far along the stops. */
type Reached = { readonly word: string; readonly at: number; readonly here: boolean };

interface PreviewLine {
  readonly key: string;
  readonly title: string | undefined;
  readonly words: string | undefined;
  readonly address: { readonly host: string; readonly url: string } | undefined;
}

function previewLine({ key, standing, host, url }: MatePreview): PreviewLine {
  const clock = (at: string) => formatShortTimestamp(at, "24-hour");
  let title: string | undefined;
  let words: ReadonlyArray<string | undefined> = [];
  switch (standing.kind) {
    case "version": {
      const { has } = standing;
      if (has !== undefined) {
        title = has.title;
        words = [
          `version ${String(has.version)}`,
          has.at === undefined ? undefined : `accepted ${clock(has.at)}`,
        ];
      }
      break;
    }
    case "work":
      title = standing.title;
      words = ["built while working", "not accepted"];
      break;
    case "birth":
      words = ["nothing accepted yet"];
      break;
    case "unpassed":
      if (standing.failed)
        words = ["did not pass", standing.at === undefined ? undefined : clock(standing.at)];
      break;
  }
  return {
    key,
    title,
    words: words.length === 0 ? undefined : words.filter(Boolean).join(" · "),
    address: host === undefined || url === undefined ? undefined : { host, url },
  };
}

export function workTrack<Row extends TrackRow>(input: WorkTrackInput<Row>): WorkTrack<Row> {
  const { rows, project, previews: placed = [] } = input;
  const onPreview = (row: Row) =>
    row.kind === "change" ||
    placed.some((preview) => isPreviewOf(preview, row.repository, row.number));
  const drafts = rows.filter((row) => !onPreview(row));
  const previews = rows.filter(onPreview);
  const ids: TrackStopId[] = ["draft", "preview"];
  if (project?.stage !== undefined) ids.push("stage");
  if (project?.production !== undefined) ids.push("production");

  // What production does not run yet is said once, on the last stop before it.
  const waiting = project === undefined ? [] : mergedNotLive(project.changes);
  const since =
    project?.production === undefined ? undefined : placeLineView(project.production).version;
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

  const stops = ids.map((id): TrackStop<Row> => {
    const here = id === "draft" ? drafts : id === "preview" ? previews : [];
    const place =
      id === "stage" ? project?.stage : id === "production" ? project?.production : undefined;
    const said = id === releaseOn ? release : undefined;
    const empty =
      place === undefined
        ? here.length === 0 && (id !== "draft" || !previews.some((row) => row.kind === "draft"))
        : said === undefined && place.nothingDeployed === true;
    return {
      id,
      name: NAMES[id],
      rows: here,
      ...(place === undefined ? {} : { place }),
      ...(id === "production"
        ? { activationTime: addressTime(project?.productionActivatedAt) }
        : {}),
      ...(id === "preview" ? { previews: placed.map(previewLine) } : {}),
      ...(said === undefined ? {} : { release: said }),
      quiet: empty ? QUIET[id] : undefined,
    };
  });

  const reached = furthest(input, previews.length > 0);
  const face: TrackFace =
    project === undefined
      ? rows.length === 0 && !input.notDraftYet
        ? { kind: "none" }
        : { kind: "held" }
      : reached === undefined
        ? { kind: "none" }
        : { kind: "reached", word: reached.word };
  const dots = ids.map((id, at) => ({
    id,
    dot:
      reached === undefined || project === undefined || at > reached.at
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
function furthest<Row extends TrackRow>(
  { rows, project, notDraftYet }: WorkTrackInput<Row>,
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
