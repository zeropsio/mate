/**
 * Almanac putting its production live, as `add-place.flow.tsx` draws it: who it can be for, what
 * it creates, the sheet as `putLiveSheetOf` says it unpicked, picked and after a stop, and the
 * change that goes out. Data only.
 */
import type { RepoListEntry } from "@t3tools/shared/hqChanges";

import type { ReviewReleaseRow } from "~/components/zerops/review/ZeropsReviewSurface";
import type { ContainerNote } from "~/zerops/containerNote.logic";
import type { ProductionSlot, PutLiveSheetView } from "~/zerops/putLive.logic";

import { NOW } from "./time.fixtures";

const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

export const LIVE_SHAPES = [
  {
    shape: "small",
    title: "Trying it out",
    figures:
      "Lower cost: the app is down for a while when a server fails or Zerops does maintenance.",
    runs: "db and app on one copy each, on the Lightweight core. The core can be upgraded later, but db can't be made highly available.",
    costs: "What its 2 copies use; the Lightweight core adds no monthly fee.",
  },
  {
    shape: "available",
    title: "For real customers",
    figures:
      "Higher cost: every part highly available, so the app keeps running when a server fails or Zerops does maintenance.",
    runs: "db on 3 servers, app on at least 2 copies, on the highly available Serious core.",
    needs:
      "An app that works as several copies at once: sessions and uploads in the database or storage, not in one copy; jobs and migrations run once; a reconnect when the database switches servers.",
    costs: "What its 5 copies use, plus the Serious core's monthly fee.",
  },
] as const;

/** What each part's comment in `zerops.yaml` says: one of each kind. */
export const PART_NOTES: Readonly<Record<string, ContainerNote>> = {
  web: { kind: "several" },
  bot: { kind: "one-fine", why: "Only one may answer the chat." },
  chat: { kind: "one-for-now", why: "people would miss each other's messages." },
  jobs: { kind: "not-known" },
};

/** The answers once the comments are read: no promise that every part is highly available. */
export const NOTED_SHAPES = [
  LIVE_SHAPES[0],
  {
    ...LIVE_SHAPES[1],
    figures:
      "Higher cost: the database and every part that is ready run on several servers, and keep running when one fails or Zerops does maintenance.",
  },
] as const;

export const LIVE_CREATES = [
  { hostname: "db", kind: "PostgreSQL 18" },
  { hostname: "app", kind: "Bun 1.4" },
] as const;

const READY: PutLiveSheetView = {
  at: "ready",
  title: "First release",
  press: { act: "put-live", label: "Put live", held: true },
  hold: undefined,
  elsewhere: true,
  shapeOpen: true,
  wentOut: false,
};

export const LIVE_VIEW = {
  unpicked: READY,
  picked: { ...READY, press: { act: "put-live", label: "Put live", held: false } },
  /** Nothing merged: HQ's verdict holds the press with its sentence, nothing to ask yet. */
  unmerged: { ...READY, hold: "Nothing is merged to put live yet.", shapeOpen: false },
  /** No setup file for Production on main, though changes are merged. */
  setupMissing: { ...READY, hold: "No setup files for Production yet.", shapeOpen: false },
  checking: {
    ...READY,
    press: { act: "put-live", label: "Put live", held: true },
    hold: "Checking that its first release can go out…",
  },
  moved: {
    ...READY,
    press: { act: "check-again", label: "Check again", held: false },
    hold: "Something new was merged since. Check it again.",
  },
  otherSetup: { ...READY, hold: "Waits for another change on this project to finish." },
  findings: { ...READY, press: { act: "ask-to-fix", label: "Ask Lark to fix it", held: false } },
  /** Only Mate on Zerops is offered: no other way to pick. */
  alone: { ...READY, elsewhere: false },
  failed: {
    ...READY,
    at: "failed",
    title: "Didn't go live",
    press: { act: "put-live", label: "Release again", held: false },
  },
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
  unreadable: "Mate can't read the setup files right now.",
} as const;

/** Why the typed draft cannot be sent (`stageDraftProblem`), by state. */
export const STAGE_PROBLEMS: Readonly<Record<string, string>> = {
  "stage-name-taken": "This project already has Production.",
  "stage-name-empty": "Name the Stage.",
  "stage-branch": "Name the branch.",
};
