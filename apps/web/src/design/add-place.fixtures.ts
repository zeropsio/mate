/**
 * Almanac putting its production live, as `add-place.flow.tsx` draws it: who it can be for, what
 * it creates, the sheet as `putLiveSheetOf` says it unpicked, picked and after a stop, and the
 * change that goes out. Data only.
 */
import type {
  ProcessReader,
  PutLiveProcess,
} from "@t3tools/client-runtime/zerops/work/processSteps";
import type { RolloutStep } from "@t3tools/client-runtime/zerops/work/releaseSteps";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";

import type { FirstMergeDoor } from "~/zerops/useFirstMerge";
import type { ReviewReleaseRow } from "~/components/zerops/review/ZeropsReviewSurface";
import type { ProductionSlot, PutLiveSheetView } from "~/zerops/putLive.logic";

import { NOW } from "./time.fixtures";

const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

export const LIVE_SHAPES = [
  {
    shape: "small",
    title: "Standard",
    figures:
      "Goes offline for 3 to 10 minutes when its server is updated, sometimes weekly. Longer if it fails.",
    from: 3.99,
    monthly: "About $4\u201315 a month",
    range: "$4 a month at rest, up to $15 at its busiest.",
    online: [
      { name: "App", stays: false },
      { name: "Database", stays: false },
    ],
  },
  {
    shape: "available",
    title: "High availability",
    figures: "Stays online while servers are updated, and if one fails.",
    from: 20.6,
    monthly: "About $21\u201361 a month",
    range: "$21 a month at rest, up to $61 at its busiest.",
    online: [
      { name: "App", stays: true },
      { name: "Database", stays: true },
    ],
  },
] as const;

/** The answers where HQ's review could not be read: what holds of any plan, no price of the dearer one. */
export const LIVE_SHAPES_UNPRICED = [
  LIVE_SHAPES[0],
  {
    shape: "available",
    title: "High availability",
    figures: "Stays online while servers are updated, and if one fails, wherever it can.",
    online: [
      { name: "App", stays: undefined },
      { name: "Database", stays: true },
    ],
  },
] as const;

export const LIVE_CREATES = [
  { hostname: "db", kind: "PostgreSQL 18" },
  { hostname: "app", kind: "Bun 1.4" },
] as const;

const READY: PutLiveSheetView = {
  at: "ready",
  title: "Put live",
  press: { act: "put-live", label: "Put live", held: true },
  hold: undefined,
  reading: false,
  elsewhere: true,
  shapeOpen: true,
  wentOut: false,
};

export const LIVE_VIEW = {
  unpicked: READY,
  picked: { ...READY, press: { act: "put-live", label: "Put live", held: false } },
  /** Nothing merged: HQ's verdict holds the press with its sentence, nothing to ask yet. */
  unmerged: { ...READY, hold: "Nothing is merged to put live yet.", shapeOpen: false },
  checking: {
    ...READY,
    press: { act: "put-live", label: "Put live", held: true },
    hold: "Checking that its first release can go out…",
    reading: true,
  },
  moved: {
    ...READY,
    press: { act: "check-again", label: "Check again", held: false },
    hold: "Something new was merged since. Check it again.",
  },
  otherSetup: {
    ...READY,
    hold: "Renaming the project is under way on Almanac. Put live once it ends.",
  },
  findings: { ...READY, press: { act: "ask-to-fix", label: "Ask Lark to fix it", held: false } },
  /** Only Mate on Zerops is offered: no other way to pick. */
  alone: { ...READY, elsewhere: false },
} as const satisfies Record<string, PutLiveSheetView>;

/** What HQ found: a part the tier's setup file leaves out, the Mate's to add. */
export const lacksPart = (tier: "production" | "stage", file: string) => [
  {
    code: "tier_runtime_missing",
    what: `${tier === "stage" ? "Stage" : "Production"}'s tier has no api, which the application runs as apistage; add api to ${file}.`,
    where: { appId: "g-1", repo: "group", head: "4f1c2a9e0b7d", tier, file, service: "api" },
    rule: { source: "hq" as const, code: "tier_runtime_missing" },
    next: {
      actor: "application-mate",
      action: "Add the part to this tier in a recipe change and merge it, then ask again.",
    },
  },
];

export const LIVE_CHANGES: ReadonlyArray<ReviewReleaseRow> = [
  {
    key: "#4",
    title: "Pick a dish by season, with a note for each",
    change: { number: 4 },
    mateProjectId: "lark",
    mergedAt: ago(90),
    stage: "none",
    face: { tint: "coral", shape: "pentagon" },
    mate: "Lark",
    sub: "Lark · merged 1 hour ago",
  },
];

/** Production's row: its offer, its set-up under way, and again after a stop. */
export const LIVE_SLOTS = {
  offer: { kind: "offer" },
  unmerged: { kind: "nothing-yet", reason: "Nothing is merged to put live yet." },
  creating: { kind: "run", step: "setting-up", meter: { done: 0, total: 4 }, since: NOW - 136_000 },
  failed: { kind: "again", may: true },
} as const satisfies Record<string, ProductionSlot>;

/** The repositories Mate may push to: one kept with its address. */
export const LIVE_REPOS: ReadonlyArray<typeof RepoListEntry.Type> = [
  {
    name: "almanac",
    role: "project",
    remote: {
      url: "https://github.com/acme/almanac",
      repositoryId: "1",
      keptAt: ago(600),
      keptBy: "dana",
      expiresAt: null,
      invalidSince: null,
      via: "token",
      githubAppId: null,
    },
    mainHead: null,
    updatedAt: ago(60),
    main: { branch: "main", head: null, movedAt: null, movedBy: null },
  },
];

/** Why Add a Stage waits, as `stageSheetNow` says it in each state (`addStage.logic`). */
export const STAGE_HOLDS_SAID = {
  reading: "Reading how the project runs…",
  otherStage: "Waits until Stage 2 is up.",
  otherSetup: "Waits for another change on this project to finish.",
  setupMissing: "The project has no setup files for a Stage yet: ask the Mate to add them.",
  unreadable: "Mate can't read the setup files right now. It tries again by itself.",
  tooLarge:
    "The project's setup files are too large for Mate to read. Its Mate can make them smaller.",
  moved: "The setup files changed. Here is what the Stage gets now.",
} as const;

/** Why the typed draft cannot be sent (`stageDraftProblem`), by state. */
export const STAGE_PROBLEMS: Readonly<Record<string, string>> = {
  "stage-name-taken": "This project already has Production.",
  "stage-name-empty": "Name the Stage.",
  "stage-branch": "Name the branch.",
};

/** Who reads the window once it was pressed: the one who pressed it. */
export const LIVE_READER: ProcessReader = {
  person: { id: "dana", name: "Dana" },
  now: NOW,
  clock: () => "2:14 PM",
};

const releaseSteps = (states: ReadonlyArray<RolloutStep["state"]>): ReadonlyArray<RolloutStep> =>
  (["build", "deploy", "check", "live"] as const).map((name, index) => ({
    name,
    state: states[index] ?? "next",
    at: states[index] === "done" ? ago(4 - index) : null,
  }));

const AHEAD = releaseSteps([]);
const PRESSED = { by: LIVE_READER.person, at: ago(3) };

type LiveProcess = Pick<PutLiveProcess, "started" | "setup" | "steps" | "site" | "opening">;

/** The window once it was pressed, by state: what it says and how far its steps are. */
const LIVE_RUNS = {
  "live-going": {
    view: { at: "running", title: "Putting it live" },
    process: { started: PRESSED, setup: { state: "now", since: NOW - 136_000 }, steps: AHEAD },
  },
  "live-releasing": {
    view: { at: "running", title: "Putting it live" },
    process: { started: PRESSED, setup: { state: "done" }, steps: releaseSteps(["done", "now"]) },
  },
  "live-waiting": {
    view: {
      at: "waiting",
      title: "On hold",
      press: { act: "continue", label: "Continue", held: false },
      hold: "Your Zerops sign-in ran out before it finished.",
    },
    process: { started: PRESSED, setup: { state: "next" }, steps: AHEAD },
  },
  "live-waiting-other": {
    view: { at: "waiting", title: "Waits for Ada to continue" },
    process: {
      started: { by: { id: "ada", name: "Ada" }, at: ago(3) },
      setup: { state: "next" },
      steps: AHEAD,
    },
  },
  "live-failed": {
    view: {
      at: "failed",
      title: "Didn't go live",
      press: { act: "put-live", label: "Put live again", held: false },
      shapeOpen: true,
    },
    process: {
      started: PRESSED,
      setup: {
        state: "failed",
        cause: "Zerops refused it: this organization has reached its number of projects.",
      },
      steps: AHEAD,
    },
  },
  "live-opening": {
    view: { at: "live", title: "Live", wentOut: true },
    process: {
      started: PRESSED,
      setup: { state: "done" },
      steps: releaseSteps(["done", "done", "done", "done"]),
      opening: true,
    },
  },
  "live-live": {
    view: { at: "live", title: "Live", wentOut: true },
    process: {
      setup: { state: "done" },
      steps: releaseSteps(["done", "done", "done", "done"]),
      site: {
        host: "almanac-af95-3000.prg1.zerops.app",
        url: "https://almanac-af95-3000.prg1.zerops.app",
      },
    },
  },
} as const satisfies Record<
  string,
  {
    readonly view: Pick<PutLiveSheetView, "at" | "title"> & Partial<PutLiveSheetView>;
    readonly process: LiveProcess;
  }
>;

export type PressedRun = keyof typeof LIVE_RUNS;
export const isPressedRun = (state: string): state is PressedRun => state in LIVE_RUNS;

/** What the pressed window draws in a state: its view and its steps. */
export function liveRunOf(state: PressedRun): {
  readonly view: PutLiveSheetView;
  readonly process: PutLiveProcess;
} {
  const run: { readonly view: Partial<PutLiveSheetView>; readonly process: LiveProcess } =
    LIVE_RUNS[state];
  const view: PutLiveSheetView = {
    ...READY,
    press: undefined,
    elsewhere: false,
    shapeOpen: false,
    ...run.view,
  };
  return {
    view,
    process: {
      ...run.process,
      process: "put-live",
      tag: "v0.1.0",
      mayPress: view.press !== undefined,
      waitsOnReader: view.press?.act === "continue",
      parts: LIVE_CREATES.map(({ hostname }) => hostname),
    },
  };
}

/** What stands before a first release, as `useFirstMerge` answers it in each state. */
const go = () => undefined;
export const LIVE_AHEAD: Readonly<Record<string, FirstMergeDoor>> = {
  "live-unmerged": {
    steps: [
      { title: "Merge \u201cPick a dish by season\u201d", state: "yours" },
      { title: "Put it live", state: "ahead" },
    ],
    press: { label: "Review change", go },
  },
  "live-setup-missing": {
    steps: [
      { title: "Lark writes what Almanac runs on", state: "yours" },
      { title: "Merge it", state: "ahead" },
      { title: "Put it live", state: "ahead" },
    ],
    press: { label: "Ask Lark to write it\u2026", go },
  },
  "live-unmerged-several": {
    steps: [
      { title: "Merge a change", said: "3 are ready", state: "yours" },
      { title: "Put it live", state: "ahead" },
    ],
    press: { label: "Review 3 changes", go },
  },
  "live-unmerged-making": {
    steps: [
      { title: "Lark is building \u201cPick a dish by season\u201d", state: "busy" },
      { title: "Merge it", state: "ahead" },
      { title: "Put it live", state: "ahead" },
    ],
    press: { label: "Open Lark", go },
  },
  "live-unmerged-waits": {
    steps: [
      { title: "Merge \u201cPick a dish by season\u201d", said: "waits for Ada", state: "ahead" },
      { title: "Put it live", state: "ahead" },
    ],
    press: undefined,
  },
  "live-unmerged-no-mate": {
    steps: [
      { title: "Add a Mate to build it", state: "yours" },
      { title: "Merge its change", state: "ahead" },
      { title: "Put it live", state: "ahead" },
    ],
    press: { label: "Add a Mate", go },
  },
  "live-unmerged-sign-in": {
    steps: [
      { title: "Sign Lark in", state: "yours" },
      { title: "Tell Lark what to build", state: "ahead" },
      { title: "Merge its change", state: "ahead" },
      { title: "Put it live", state: "ahead" },
    ],
    press: { label: "Open Lark", go },
  },
  "live-unmerged-nothing": {
    steps: [
      { title: "Tell Lark what to build", state: "yours" },
      { title: "Merge its change", state: "ahead" },
      { title: "Put it live", state: "ahead" },
    ],
    press: { label: "Open Lark", go },
  },
};
