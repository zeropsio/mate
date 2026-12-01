/**
 * The line: a picture of where each of a project's changes is. Its shape is the project's setup
 * alone — Mates' work, `main`, the stage where it has one, production. Activity only moves beads
 * along it and changes its counts: a change is one bead in its Mate's tint, capped by the room its
 * segment has, then a count.
 *
 * Closed, it is a picture and nothing more: a place's state, its address, its vault and every verb
 * are the project's Places and the place's own page (the owner, 2026-11-10: "the visualisation
 * shouldn't replace prod/stages setup/navigation/state"). Open in full it says a place's state and
 * the line's verbs too, beside Places and never in its stead; an address and a door it never holds.
 *
 * Behind the picture stands the line in full (`projectLineFull`), the line as its board drew it:
 * the same stations, segments and beads, with what each station is under its name (its Mates, its
 * repositories by their hostnames, a place's state and the way to its page), under each segment its
 * count and the one verb where something on it waits on the person (review the next change, the
 * release, put it live), and a row under `main` for each copy of the code elsewhere and each
 * further place. It reads the picture it stands behind, so what the picture counts the full line
 * counts. Which change a bead is, the Changes list under it says in words: a bead and its row
 * share a key (`lineChangeKey`).
 *
 * Read from the project's flow, its places, its change rows and its next release. The caption
 * before main comes from the same standing as the Board's. Pure: no React, no clock.
 */
import {
  displayChangeTitle,
  PRODUCTION_OUTSIDE_MATE,
  type FlowPullRequest,
  type GroupFlow,
} from "@t3tools/client-runtime/zerops";
import type { MateTintId } from "@t3tools/shared/brand";
import { stageAddressVersion } from "@t3tools/client-runtime/zerops/mateAddresses";

import { addressVersionDetails } from "../browserSites.logic";
import {
  placeLabel,
  type CardChange,
  type CardReady,
  type PlaceLine,
} from "../projects/projectCard.logic";
import { changeRowLine } from "./ChangeRow.logic";
import { type NextReleaseView } from "./NextRelease.logic";

/** A word of the line: muted unless toned; in full, a version in mono and a name in ink. */
export interface LineWord {
  readonly text: string;
  readonly tone?: "danger" | "info" | "warning" | "dim" | undefined;
  readonly mono?: true | undefined;
  readonly strong?: true | undefined;
}

/**
 * One change on the line. `waits`: on the viewer's review (a blue ring); `stuck`: conflicts or
 * failed checks, its Mate's to fix (amber); `work`: not a change yet (a dashed outline).
 */
export interface LineBead {
  readonly key: string;
  readonly tint: MateTintId | undefined;
  readonly mark: "waits" | "stuck" | "work" | undefined;
  readonly title: string;
  /** "Wren · Ready to merge": whose, and where it stands. */
  readonly line: string;
  /** The change it opens, as its row in the Changes list does; none for work not yet a change. */
  readonly pull: FlowPullRequest | undefined;
  /**
   * The person cannot merge it and nobody asked yet (HQ offers Ask to merge): what it
   * waits on is their ask to merge, and the segment's verb says so.
   */
  readonly asks?: true | undefined;
}

export interface LineStation {
  readonly kind: "mates" | "main" | "stage" | "production";
  readonly name: string;
  /** `absent`: no production yet, a dashed ring. */
  readonly node: "solid" | "absent";
}

/** The group of the Changes list a segment's caption counts: its caption leads there. */

/** What lies between two stations: the changes on their way from one to the next. */
export interface LineSegment {
  readonly key: "work" | "stage" | "release";
  /** `auto`: deploys by itself; `ready`: a release waits; `failed`; `none`: no production yet. */
  readonly track: "solid" | "auto" | "ready" | "failed" | "none";
  /** Farthest from the next station first: the ones that wait on the viewer stand nearest it. */
  readonly beads: ReadonlyArray<LineBead>;
  /** Changes counted here that have no bead of their own. */
  readonly more: number;
  readonly caption: ReadonlyArray<LineWord>;
  /** Its caption where the line is compact. */
  readonly short: ReadonlyArray<LineWord>;
  /** The beads' accessible description. */
  readonly label: string;
  /** Its changes are not read yet: no bead and no count is said. */
  readonly held: boolean;
}

export type LineCaption = Pick<LineSegment, "caption" | "short" | "label">;

export interface ProjectLineView {
  readonly stations: ReadonlyArray<LineStation>;
  /** One between each two stations, in order. */
  readonly segments: ReadonlyArray<LineSegment>;
  /** Explain the marks in the picture, with these words for a dashed bead. */
  readonly legend?: { readonly work: string | undefined };
}

/** Work a Mate has that is not a change yet: uncommitted or unpushed. */
export interface LineWork {
  readonly key: string;
  readonly mateProjectId: string;
  readonly title: string;
  /** "Not a change yet". */
  readonly words: string;
}

export interface ProjectLineInput {
  readonly flow: Pick<GroupFlow, "mates" | "production" | "stages">;
  /** Its places as lines (`placeLines`): the stage's name, and whether its deploy failed. */
  readonly places: ReadonlyArray<PlaceLine>;
  readonly tintOf: (mateProjectId: string) => MateTintId | undefined;
  /** Its changes, open and merged (`pageChanges`). */
  readonly changes: ReadonlyArray<CardChange>;
  /** Its changes are read: before that no bead and no count is said. */
  readonly changesKnown: boolean;
  /** The changes that wait for the viewer's review, by `lineChangeKey`. */
  readonly waiting: ReadonlySet<string>;
  readonly release: {
    /** The next release as the page offers it (`nextReleaseView`); `none` where it offers none. */
    readonly view: NextReleaseView;
    readonly ready: CardReady | undefined;
  };
  /** One Mate's line: its beads in full, everybody else's as "+N from others". */
  readonly mine: string;
  readonly work?: ReadonlyArray<LineWork> | undefined;
}

/** A change by its repository and number. */
export const lineChangeKey = (pull: Pick<FlowPullRequest, "repository" | "number">) =>
  `${pull.repository}#${String(pull.number)}`;

/**
 * A change's mark, on the line and on its row under it: the ring of one that waits on the person
 * (`waiting`, by `lineChangeKey`), the dashed outline of a Draft, or the ring of a stuck change.
 */
export function lineMarkOf(
  change: Pick<CardChange, "pull" | "tone" | "standing">,
  waiting: ReadonlySet<string>,
): LineBead["mark"] {
  if (waiting.has(lineChangeKey(change.pull))) return "waits";
  if (change.standing?.draft === true) return "work";
  return change.tone === "attention" || change.tone === "failed" ? "stuck" : undefined;
}

/**
 * A merged change that production does not run: on `main`, on the stage or on its way there, or in
 * a release that is not live (one that didn't go live, or was rolled back past).
 */
/** What `mergedNotLive` reads of a change: whether it is open, where it went, its kind. */
type LandedChange = Pick<CardChange, "open" | "where"> & {
  readonly pull: Pick<FlowPullRequest, "kind">;
};

const notLive = (change: LandedChange): boolean =>
  !change.open &&
  change.pull.kind === "code" &&
  change.where !== undefined &&
  change.where.kind !== "setup" &&
  // Where production is deployed outside Mate, what is on `main` waits for nothing here.
  change.where.kind !== "on-main" &&
  (change.where.kind !== "released" || !change.where.live);

/**
 * The merged changes production does not run yet, newest first as the page lists them. While a
 * release is on its way production's commits answer to no release, so none reads live and every
 * released change would stand before production: then only the newest release's are on their way,
 * and what earlier releases took, production runs.
 */
export function mergedNotLive<Change extends LandedChange>(
  changes: ReadonlyArray<Change>,
): ReadonlyArray<Change> {
  const waiting = changes.filter(notLive);
  if (changes.some((change) => change.where?.kind === "released" && change.where.live)) {
    return waiting;
  }
  const newest = waiting.find((change) => change.where?.kind === "released")?.where;
  const tag = newest?.kind === "released" ? newest.tag : undefined;
  return waiting.filter((change) => change.where?.kind !== "released" || change.where.tag === tag);
}

const count = (n: number, one: string, many: string) => `${String(n)} ${n === 1 ? one : many}`;

/**
 * The stage `main` feeds, which stands on the line as its Stage station: the one that follows
 * `main`, else one that runs something, else the first. A stage delivered to a branch is no
 * station of the line.
 */
function stationStage(stages: GroupFlow["stages"]) {
  const own = stages.filter((stop) => stop.git === undefined);
  return (
    own.find((stop) => stop.source === "main") ??
    own.find((stop) => stop.state === "deployed") ??
    own[0]
  );
}

/** The stage that stands on the line, and its line among the project's places. */
export function lineStage(input: Pick<ProjectLineInput, "flow" | "places" | "changes">) {
  const stop = stationStage(input.flow.stages);
  const line =
    stop === undefined
      ? undefined
      : input.places.find((each) => each.kind === "stage" && each.projectId === stop.id);
  if (line?.dot !== "running" || line.addresses.length === 0) return { stop, line };
  const version = stageAddressVersion(
    stop?.version?.sha,
    input.changes.map(({ pull }) => pull),
  );
  return {
    stop,
    line:
      version.title === undefined
        ? line
        : { ...line, words: [addressVersionDetails(version).filter(Boolean).join(" · ")] },
  };
}

/** One Mate's line of its project, from the project's setup and what is on its way. */
export function projectLine(input: ProjectLineInput): ProjectLineView {
  const { flow, mine } = input;
  const mateName = (projectId: string) =>
    flow.mates.find((mate) => mate.projectId === projectId)?.name;
  const owned = (projectId: string) => projectId === mine;
  const beadOf = (change: CardChange, mark: LineBead["mark"]): LineBead => ({
    key: lineChangeKey(change.pull),
    tint: input.tintOf(change.pull.mateProjectId),
    mark,
    title: displayChangeTitle(change.pull),
    line: changeRowLine(mateName(change.pull.mateProjectId), change.words),
    pull: change.pull,
    ...(change.standing?.presses.includes("ask") === true ? { asks: true as const } : {}),
  });
  const others = (changes: ReadonlyArray<{ readonly mateProjectId: string }>) =>
    changes.filter((change) => !owned(change.mateProjectId)).length;
  const fromOthers = (n: number): ReadonlyArray<LineWord> =>
    n === 0 ? [] : [{ text: `+${String(n)} from others`, tone: "dim" }];

  // Stations: the project's setup, and nothing else.
  const { stop: stageStop, line: stageLine } = lineStage(input);
  const absent = flow.production.kind === "absent";
  // Deployed outside Mate: nothing here releases it, and nothing waits before it.
  const outside = flow.production.kind === "outside";
  const stageName = stageLine === undefined ? undefined : placeLabel(stageLine);
  const stations: ReadonlyArray<LineStation> = [
    {
      kind: "mates",
      name: `${mateName(mine) ?? "This Mate"}'s work`,
      node: "solid",
    },
    { kind: "main", name: "main", node: "solid" },
    ...(stageName === undefined
      ? []
      : [{ kind: "stage" as const, name: stageName, node: "solid" as const }]),
    { kind: "production", name: "Production", node: absent ? "absent" : "solid" },
  ];

  // What is between them.
  const open = input.changes.filter((change) => change.open);
  const merged = mergedNotLive(input.changes);
  const markOf = (change: CardChange) => lineMarkOf(change, input.waiting);
  const rank = (mark: LineBead["mark"]) => (mark === "waits" ? 2 : mark === "stuck" ? 1 : 0);
  const opened = open
    .map((change) => beadOf(change, markOf(change)))
    // Newest first as listed: the newest that waits ends nearest the station.
    .toReversed()
    .toSorted((left, right) => rank(left.mark) - rank(right.mark));
  const mineOnly = (beads: ReadonlyArray<LineBead>) =>
    beads.filter((bead) => bead.pull === undefined || owned(bead.pull.mateProjectId));
  const working = (input.work ?? []).filter((work) => owned(work.mateProjectId));
  const workBeads: ReadonlyArray<LineBead> = [
    ...working.map((work): LineBead => ({
      key: `work:${work.key}`,
      tint: input.tintOf(work.mateProjectId),
      mark: "work",
      title: work.title,
      line: changeRowLine(mateName(work.mateProjectId), work.words),
      pull: undefined,
    })),
    ...mineOnly(opened),
  ];
  const otherMates = input.changesKnown
    ? fromOthers(others(open.map((change) => change.pull)))
    : [];
  const workSegment: LineSegment = {
    key: "work",
    track: "solid",
    beads: input.changesKnown ? workBeads : [],
    more: 0,
    caption: otherMates,
    short: otherMates,
    label: "Changes before main",
    held: !input.changesKnown,
  };

  // On their way to the stage, where it has one; everything else merged waits for production.
  const deploying =
    stageName === undefined
      ? []
      : merged.filter((change) => change.where?.kind === "deploying-to-stage");
  const ready = merged.filter((change) => !deploying.includes(change));
  const beadsOf = (changes: ReadonlyArray<CardChange>) =>
    mineOnly(changes.map((change) => beadOf(change, undefined)).toReversed());
  const stageFailed = stageLine?.dot === "failed" || stageLine?.dot === "down";
  const carrying = input.changesKnown && deploying.length > 0;
  const stageSegment: LineSegment | undefined =
    stageName === undefined
      ? undefined
      : {
          key: "stage",
          // Dotted while it follows `main` by itself; drawn through while a deploy carries a change.
          track: stageFailed ? "failed" : carrying ? "solid" : "auto",
          beads: input.changesKnown ? beadsOf(deploying) : [],
          more: 0,
          // Why it failed is the stage's own line, in Places and on its page.
          caption: stageFailed
            ? [
                {
                  text: (stageLine?.words[0] ?? "Deploy failed").toLocaleLowerCase(),
                  tone: "danger",
                },
              ]
            : carrying
              ? [
                  {
                    text:
                      deploying.length === 1
                        ? "1 on its way"
                        : `${String(deploying.length)} on their way`,
                    tone: "dim",
                  },
                ]
              : stageStop?.source === "main" && input.changesKnown
                ? [{ text: "deploys by itself", tone: "dim" }]
                : [],
          short: [],
          label:
            deploying.length === 0
              ? `Nothing on its way to ${stageName}`
              : `${count(deploying.length, "change", "changes")} on ${
                  deploying.length === 1 ? "its" : "their"
                } way to ${stageName}`,
          held: !input.changesKnown,
        };

  const { view } = input.release;
  const readyOthers = input.changesKnown
    ? fromOthers(others(ready.map((change) => change.pull)))
    : [];
  const releaseSegment: LineSegment = {
    key: "release",
    track: absent
      ? "none"
      : outside
        ? "auto"
        : view.kind === "failed"
          ? "failed"
          : view.kind === "none"
            ? "solid"
            : "ready",
    beads: input.changesKnown ? beadsOf(ready) : [],
    more: 0,
    caption: readyOthers,
    short: readyOthers,
    label: outside
      ? PRODUCTION_OUTSIDE_MATE
      : absent
        ? `${count(ready.length, "change", "changes")} on main`
        : `${count(ready.length, "change", "changes")} ready for production`,
    held: !input.changesKnown,
  };

  return {
    stations,
    segments: [workSegment, ...(stageSegment === undefined ? [] : [stageSegment]), releaseSegment],
  };
}

/** A bead's side and the gap to the next, as the track lays them. */
const BEAD_PITCH = 17;

/** The count's chip, as wide as its digits need. */
export const moreChipWidth = (more: number) => (more < 10 ? 28 : 34);

/**
 * The beads a segment has room for, packed toward its far station: past that, a count. `width` is
 * the distance between its two stations; a station's dot and the gap before the next take 38 px of
 * it. The beads nearest the next station stay.
 */
export function fitBeads<Bead>(
  beads: ReadonlyArray<Bead>,
  more: number,
  width: number,
): { readonly beads: ReadonlyArray<Bead>; readonly more: number } {
  const room = Math.max(0, Math.floor(width) - 38);
  let shown = beads.length;
  let rest = more;
  // The chip takes room from the beads, and may grow a digit as it counts them.
  for (let pass = 0; pass <= beads.length; pass += 1) {
    const chip = rest === 0 ? 0 : moreChipWidth(rest) + 6;
    const fits = Math.max(0, Math.floor((room - chip) / BEAD_PITCH));
    if (shown <= fits) break;
    rest = more + (beads.length - fits);
    shown = fits;
  }
  return { beads: beads.slice(beads.length - shown), more: rest };
}
