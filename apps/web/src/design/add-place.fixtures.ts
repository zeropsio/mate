/**
 * Almanac putting its production live, as `add-place.flow.tsx` draws it: who it can be for, what
 * it creates, the sheet as `putLiveSheetOf` says it unpicked, picked and after a stop, and the
 * change that goes out. Data only.
 */
import type { ReviewReleaseRow } from "~/components/zerops/review/ZeropsReviewSurface";
import type { ProductionSlot, PutLiveSheetView } from "~/zerops/putLive.logic";

import { NOW } from "./time.fixtures";

const ago = (minutes: number) => new Date(NOW - minutes * 60_000).toISOString();

export const LIVE_SHAPES = [
  { shape: "small", title: "Trying it out", figures: "2 copies · free" },
  { shape: "available", title: "For real customers", figures: "4 copies · paid" },
] as const;

export const LIVE_CREATES = [
  { hostname: "db", kind: "PostgreSQL 18" },
  { hostname: "app", kind: "Bun 1.4" },
] as const;

const READY: PutLiveSheetView = {
  at: "ready",
  title: "Put it live",
  press: { act: "put-live", label: "Put it live", held: true },
  hold: undefined,
  note: undefined,
  elsewhere: true,
  shapeOpen: true,
  wentOut: false,
};

export const LIVE_VIEW = {
  unpicked: READY,
  picked: { ...READY, press: { act: "put-live", label: "Put it live", held: false } },
  /** Nothing merged: HQ's verdict holds the press with its sentence, nothing to ask yet. */
  unmerged: { ...READY, hold: "Nothing is merged to put live yet.", shapeOpen: false },
  failed: {
    ...READY,
    at: "failed",
    title: "Didn't go live",
    press: { act: "put-live", label: "Put it live again", held: false },
  },
} as const satisfies Record<string, PutLiveSheetView>;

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

/** Creates with nothing merged: no setup file on main to read it from (`putLiveSetupWords`). */
export const LIVE_UNMERGED_SETUP = "Known once a change is merged";

/** Production's row: its offer, its set-up under way, and again after a stop. */
export const LIVE_SLOTS = {
  offer: { kind: "offer" },
  creating: { kind: "run", step: "setting-up", meter: { done: 0, total: 4 }, since: NOW - 136_000 },
  failed: { kind: "again", may: true },
} as const satisfies Record<string, ProductionSlot>;
