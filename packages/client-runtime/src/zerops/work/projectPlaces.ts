/**
 * The project's places, as its popover lists them: where the project runs and what each place
 * holds, one row per stop from Live back to work. Live (production), Merged (the stage that follows
 * main, or the stop alone where no stage does, wearing the next release), any other stage under its own name, the reader's own Drafts that
 * have an address (In review, then In progress), then the other Mates' work, folded.
 *
 * Each row carries its up mark (does the place answer), its state, and its addresses in the address
 * list's order (own domains first). A row's state is one answer, by precedence: down, then a release
 * that failed, then a release going out, then stopped, then nothing deployed, else calm.
 *
 * Pure: the facts come from their owners (the place line, the address list, the release offer).
 *
 * @module zerops/work/projectPlaces
 */
import type { HqWork } from "@t3tools/shared/hqWork";

import { PHASE_WORDS } from "../phaseWords.ts";

/** Whether a place answers: it does, it does not, it is coming up, nothing runs there, it rests. */
export type PlaceUp = "answers" | "down" | "coming" | "none" | "stopped";

/** A row's one state (`placeState`). */
export type PlaceState =
  | "down"
  | "release-failed"
  | "releasing"
  | "build-failed"
  | "building"
  | "stopped"
  | "nothing"
  | "outside"
  | "calm";

/** One public address of a place, in the address list's order. */
export interface PlaceAddress {
  readonly key: string;
  readonly url: string;
  readonly host: string;
  /** The service it reaches. */
  readonly service: string;
  /** A domain of the project's own, not the platform's subdomain. */
  readonly ownDomain: boolean;
  readonly up: PlaceUp;
}

/** A change a place carries, or one that waits for the next release there. */
export interface PlaceChange {
  readonly key: string;
  readonly title: string;
  /** Who made it: a Mate of the project, or someone on Git outside Mate. */
  readonly by:
    | { readonly kind: "mate"; readonly projectId: string; readonly name: string }
    | { readonly kind: "git"; readonly name: string };
}

/** How a stopped place starts again: its whole project, or one service of a Mate's. */
export type PlaceStart =
  | { readonly kind: "project"; readonly projectId: string }
  | { readonly kind: "service"; readonly projectId: string; readonly service: string };

export interface ProductionFacts {
  /** Its Zerops project, where it has one. */
  readonly projectId: string | undefined;
  /** Whether it answers; `none` before its first release. */
  readonly up: PlaceUp;
  /** The version it serves. */
  readonly serves: string | undefined;
  /** A release on its way or one that failed; the version before it keeps serving. */
  readonly release?:
    | { readonly kind: "going"; readonly tag: string; readonly done?: number; readonly of?: number }
    | { readonly kind: "failed"; readonly tag: string }
    | undefined;
  /** It runs outside Mate: Mate has no release for it. */
  readonly outside?: boolean | undefined;
  /** The services the platform marks failed, while it is down. */
  readonly failed?: ReadonlyArray<string> | undefined;
  /** The version a Roll back goes to. */
  readonly rollBackTo?: string | undefined;
  readonly addresses: ReadonlyArray<PlaceAddress>;
  /** What the version it serves carried. */
  readonly carried: ReadonlyArray<PlaceChange>;
}

export interface StageFacts {
  readonly key: string;
  /** Its own name, said where it is not the stage that follows main. */
  readonly name: string;
  /** It follows main: the Merged stop, wearing the next release. */
  readonly main: boolean;
  readonly projectId: string | undefined;
  readonly up: PlaceUp;
  /** What it runs, in its own words (a version, a branch, a commit). */
  readonly runs: string | undefined;
  readonly addresses: ReadonlyArray<PlaceAddress>;
}

export interface WorkPlaceFacts {
  readonly key: string;
  /** In progress, or In review once HQ's Work stands it checked. */
  readonly stop: 1 | 2;
  /** The reader's own Mate made it: its own row; else it folds under the other Mates. */
  readonly own: boolean;
  readonly mate: { readonly projectId: string; readonly name: string };
  readonly number: number | undefined;
  readonly title: string;
  readonly up: PlaceUp;
  /** Its build, while one runs or once it failed. */
  readonly build?: "going" | "failed" | undefined;
  /** The service whose start brings a stopped Draft back. */
  readonly service?: string | undefined;
  readonly addresses: ReadonlyArray<PlaceAddress>;
}

export interface ProjectPlacesInput {
  /** `undefined` where the project has no production. */
  readonly production: ProductionFacts | undefined;
  readonly stages: ReadonlyArray<StageFacts>;
  /** The release offer: the next release's tag and how many changes it carries. */
  readonly release: { readonly tag: string; readonly count: number } | undefined;
  /** The changes that wait for the next release, newest first. */
  readonly waiting: ReadonlyArray<PlaceChange>;
  readonly works: ReadonlyArray<WorkPlaceFacts>;
}

export type PlaceChip =
  | { readonly form: "version"; readonly text: string; readonly muted: boolean }
  | { readonly form: "next"; readonly text: string; readonly count: number }
  | { readonly form: "change"; readonly text: string };

export interface PlaceRow {
  readonly key: string;
  readonly at: "live" | "merged" | "stage" | "review" | "progress";
  /** The stop's word, or a stage's own name; empty where the row above already said it. */
  readonly word: string;
  readonly up: PlaceUp;
  readonly state: PlaceState;
  readonly chip: PlaceChip | undefined;
  /** A work's title; absent on a place, and on a stopped Draft. */
  readonly title: string | undefined;
  /** The own domain the row shows: the first address, where it is one. */
  readonly domain: string | undefined;
  readonly addresses: ReadonlyArray<PlaceAddress>;
  /** How many addresses beyond the first. */
  readonly more: number;
  /** One of those does not answer. */
  readonly moreDown: boolean;
  /** What the row opens in the panel; `undefined` where the place does not answer. */
  readonly opens: PlaceAddress | undefined;
  /** The release the row's state speaks of: the one going out, or the one that failed. */
  readonly release: string | undefined;
  /** A release's steps, done of all, while it goes out. */
  readonly meter: { readonly done: number; readonly of: number } | undefined;
  /** What its chevron opens: what the version carried, or what waits for the release. */
  readonly holds: ReadonlyArray<PlaceChange>;
  /** How it starts again, where it is stopped and something can start it. */
  readonly start: PlaceStart | undefined;
  /** Its Zerops project: its page, its addresses, Platform. */
  readonly projectId: string | undefined;
  /** The Mate whose work it is. */
  readonly mate: { readonly projectId: string; readonly name: string } | undefined;
  /** A Roll back's version, where the place is down and an earlier one exists. */
  readonly rollBackTo: string | undefined;
  /** The services that failed, for the block under a place that is down. */
  readonly failed: ReadonlyArray<string>;
}

export interface ProjectPlaces {
  readonly rows: ReadonlyArray<PlaceRow>;
  /** The other Mates' work: their Mates in first-seen order, and the same rows. */
  readonly others: {
    readonly mates: ReadonlyArray<{ readonly projectId: string; readonly name: string }>;
    readonly rows: ReadonlyArray<PlaceRow>;
  };
  /** Every place is stopped: the project is paused. */
  readonly paused: boolean;
}

/** A row's one state, by precedence: down > release failed > releasing > stopped > nothing > calm. */
export function placeState(facts: {
  readonly up: PlaceUp;
  readonly release?: "going" | "failed" | undefined;
  readonly build?: "going" | "failed" | undefined;
  readonly outside?: boolean | undefined;
}): PlaceState {
  if (facts.outside === true) return "outside";
  if (facts.up === "down") return "down";
  if (facts.release === "failed") return "release-failed";
  if (facts.release === "going") return "releasing";
  if (facts.build === "failed") return "build-failed";
  if (facts.build === "going") return "building";
  if (facts.up === "stopped") return "stopped";
  if (facts.up === "none") return "nothing";
  return "calm";
}

/** The mark a state wears: a release going out comes up; trouble that leaves it serving keeps it. */
function upOf(state: PlaceState, up: PlaceUp): PlaceUp {
  if (state === "releasing" || state === "building") return "coming";
  if (state === "build-failed") return "none";
  return up;
}

/** A place that is down, stopped or holds nothing opens nothing, whatever its addresses say. */
const addressFacts = (addresses: ReadonlyArray<PlaceAddress>, state: PlaceState) => {
  const [first, ...rest] = addresses;
  const serving = state !== "down" && state !== "stopped" && state !== "nothing";
  return {
    addresses,
    domain: first?.ownDomain === true ? first.host : undefined,
    more: rest.length,
    moreDown: rest.some(({ up }) => up === "down"),
    opens: serving ? addresses.find(({ up }) => up === "answers") : undefined,
  };
};

const NO_ROW = {
  title: undefined,
  release: undefined,
  meter: undefined,
  holds: [],
  start: undefined,
  mate: undefined,
  rollBackTo: undefined,
  failed: [],
} as const;

function liveRow(production: ProductionFacts): PlaceRow {
  const release = production.release;
  const state = placeState({
    up: production.up,
    release: release?.kind,
    outside: production.outside,
  });
  const chipTag = release?.kind === "going" ? release.tag : production.serves;
  return {
    ...NO_ROW,
    key: "live",
    at: "live",
    word: PHASE_WORDS.production,
    up: upOf(state, production.up),
    state,
    chip:
      chipTag === undefined
        ? undefined
        : release?.kind === "going"
          ? { form: "next", text: chipTag, count: 0 }
          : { form: "version", text: chipTag, muted: state === "stopped" || state === "outside" },
    ...addressFacts(production.addresses, state),
    // Its own domain stands on the row only while it is calm; trouble says its word there instead.
    domain:
      state === "calm" && production.addresses[0]?.ownDomain === true
        ? production.addresses[0].host
        : undefined,
    release: release?.tag,
    meter:
      release?.kind === "going" && release.done !== undefined && release.of !== undefined
        ? { done: release.done, of: release.of }
        : undefined,
    holds: state === "stopped" || state === "nothing" ? [] : production.carried,
    start:
      state === "stopped" && production.projectId !== undefined
        ? { kind: "project", projectId: production.projectId }
        : undefined,
    projectId: production.projectId,
    rollBackTo: state === "down" ? production.rollBackTo : undefined,
    failed: state === "down" ? (production.failed ?? []) : [],
  };
}

function stageRow(
  stage: StageFacts,
  release: ProjectPlacesInput["release"],
  waiting: ReadonlyArray<PlaceChange>,
): PlaceRow {
  const state = placeState({ up: stage.up });
  const offer = stage.main && release !== undefined && release.count > 0 ? release : undefined;
  return {
    ...NO_ROW,
    key: `stage:${stage.key}`,
    at: stage.main ? "merged" : "stage",
    word: stage.main ? PHASE_WORDS.stage : stage.name,
    up: upOf(state, stage.up),
    state,
    chip:
      offer !== undefined
        ? { form: "next", text: offer.tag, count: offer.count }
        : stage.runs === undefined
          ? undefined
          : { form: "version", text: stage.runs, muted: true },
    ...addressFacts(stage.addresses, state),
    // A stage shows no address on its row: its chip says what it runs.
    domain: undefined,
    holds: offer === undefined ? [] : waiting,
    start:
      state === "stopped" && stage.projectId !== undefined
        ? { kind: "project", projectId: stage.projectId }
        : undefined,
    projectId: stage.projectId,
  };
}

/**
 * Merged where no stage follows main: the stop alone, at no address, wearing the next release with
 * its count and opening the changes that wait for it.
 */
function mergedRow(
  release: NonNullable<ProjectPlacesInput["release"]>,
  waiting: ReadonlyArray<PlaceChange>,
): PlaceRow {
  return {
    ...NO_ROW,
    ...addressFacts([], "nothing"),
    key: "merged",
    at: "merged",
    word: PHASE_WORDS.stage,
    up: "none",
    state: "calm",
    chip: { form: "next", text: release.tag, count: release.count },
    holds: waiting,
    projectId: undefined,
  };
}

function workRow(work: WorkPlaceFacts): PlaceRow {
  const state = placeState({ up: work.up, build: work.build });
  return {
    ...NO_ROW,
    key: `work:${work.key}`,
    at: work.stop === 2 ? "review" : "progress",
    word: work.stop === 2 ? PHASE_WORDS.preview : PHASE_WORDS.draft,
    up: upOf(state, work.up),
    state,
    chip: work.number === undefined ? undefined : { form: "change", text: `#${work.number}` },
    // A stopped Draft is its number and the word: its title waits until it runs again.
    title: state === "stopped" ? undefined : work.title,
    ...addressFacts(work.addresses, state),
    domain: undefined,
    start:
      state === "stopped" && work.service !== undefined
        ? { kind: "service", projectId: work.mate.projectId, service: work.service }
        : undefined,
    projectId: work.mate.projectId,
    mate: work.mate,
  };
}

/** A work has a row only where its Draft or Preview has an address, or its build failed. */
const listed = (work: WorkPlaceFacts) => work.addresses.length > 0 || work.build === "failed";

/** The stop's word stands once: a row under one of the same stop leaves it empty. */
function wordOnce(rows: ReadonlyArray<PlaceRow>): ReadonlyArray<PlaceRow> {
  return rows.map((row, index) =>
    index > 0 && rows[index - 1]?.at === row.at && (row.at === "review" || row.at === "progress")
      ? { ...row, word: "" }
      : row,
  );
}

/** In review before In progress, in the works' own order within each. */
const byStop = (works: ReadonlyArray<WorkPlaceFacts>) =>
  [...works.filter(({ stop }) => stop === 2), ...works.filter(({ stop }) => stop === 1)].map(
    workRow,
  );

export function projectPlaces(input: ProjectPlacesInput): ProjectPlaces {
  const main = input.stages.filter(({ main }) => main);
  const extra = input.stages.filter(({ main }) => !main);
  const works = input.works.filter(listed);
  const own = works.filter(({ own }) => own);
  const others = works.filter(({ own }) => !own);
  const live = input.production === undefined ? [] : [liveRow(input.production)];
  const stages = [
    ...main.map((stage) => stageRow(stage, input.release, input.waiting)),
    ...extra.map((stage) => stageRow(stage, input.release, input.waiting)),
  ];
  const placeRows = [...live, ...stages];
  // With no stage that follows main, the merged changes still stand under Live, waiting.
  const merged =
    main.length === 0 && input.release !== undefined && input.release.count > 0
      ? [mergedRow(input.release, input.waiting)]
      : [];
  const rows = [...live, ...merged, ...stages, ...wordOnce(byStop(own))];
  const mates = [...new Map(others.map(({ mate }) => [mate.projectId, mate] as const)).values()];
  return {
    rows,
    // By Mate, in the order they first stand; each Mate's work by stop.
    others: {
      mates,
      rows: mates.flatMap((mate) =>
        byStop(others.filter((work) => work.mate.projectId === mate.projectId)),
      ),
    },
    paused: placeRows.length > 0 && placeRows.every(({ state }) => state === "stopped"),
  };
}

/**
 * What waits for the next release, from HQ's release answer: its proposed tag and the Work keys it
 * would carry. While a release is in flight HQ's carries are that release's own, so nothing is
 * known to wait for the next one; with no proposed tag, nothing stands to wear one.
 */
export function waitingRelease(
  release: Pick<HqWork["release"], "carries" | "tag" | "inFlight"> | undefined,
): { readonly tag: string; readonly carries: ReadonlyArray<string> } | undefined {
  if (release === undefined || release.inFlight !== null || release.tag === null) return undefined;
  return { tag: release.tag, carries: release.carries ?? [] };
}
