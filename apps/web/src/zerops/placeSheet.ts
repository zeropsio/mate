/**
 * Adding a place to an application across the app: which application's sheet is open, and for
 * which place — *Put it live* (production, `putLive.logic.ts`), from production's row on the
 * project's card and page, or *Add a Stage* (`addStage.logic.ts`). Either sheet opens over whatever
 * is on screen, and the address stays the page's; its press is one start at HQ, and how that run
 * stands is the application's navigation operation, on every device. Nothing of it is kept in the
 * tab or the browser. None outlives its account: another account on the tab starts with no sheet
 * open.
 */
import { useCallback } from "react";
import { create } from "zustand";

import { onAccountLifetimeClose } from "./accountLifetime";

/**
 * The sheet, asked for a project from its own doors. A change never asks for production's: its
 * door is its review's Merge (the owner, 2026-10-18).
 */
export interface PlaceSheetAsk {
  readonly groupId: string;
  readonly place: "production" | "stage";
  /** Production's sheet opens at *Already live elsewhere…*: nothing here is ready to go live. */
  readonly elsewhere?: true;
  /** Opened from a place's row being created: its run's steps, whoever pressed it. */
  readonly details?: true;
  /** That row's Stage, by its Zerops project, where HQ placed it: its own creation's steps. */
  readonly projectId?: string;
}

/** Production's other answer, on its row and in its sheet: its repository ships elsewhere. */
export const ALREADY_LIVE_ELSEWHERE = "Already live elsewhere";

interface PlaceSheetState {
  readonly asked: PlaceSheetAsk | null;
  readonly ask: (ask: PlaceSheetAsk) => void;
  readonly close: () => void;
}

export const usePlaceSheet = create<PlaceSheetState>((set) => ({
  asked: null,
  ask: (ask) => set({ asked: ask }),
  close: () => set({ asked: null }),
}));

onAccountLifetimeClose(() => {
  usePlaceSheet.setState({ asked: null });
});

/** Opens *Put it live* from production's row: what is merged goes live. */
export function useOpenPutLive(): (groupId: string) => void {
  const ask = usePlaceSheet((state) => state.ask);
  return useCallback((groupId) => ask({ groupId, place: "production" }), [ask]);
}

/** Opens *Already live elsewhere…* from production's row while nothing is merged to put live. */
export function useOpenLiveElsewhere(): (groupId: string) => void {
  const ask = usePlaceSheet((state) => state.ask);
  return useCallback((groupId) => ask({ groupId, place: "production", elsewhere: true }), [ask]);
}

/** Opens a Stage's run from its row being created: its steps, whichever device pressed it. */
export function useOpenStageDetails(): (groupId: string, projectId?: string) => void {
  const ask = usePlaceSheet((state) => state.ask);
  return useCallback(
    (groupId, projectId) =>
      ask({
        groupId,
        place: "stage",
        details: true,
        ...(projectId === undefined ? {} : { projectId }),
      }),
    [ask],
  );
}

/** Opens *Add a Stage* from any door to it: *No Stage*'s card, Places, a failed setup. */
export function useOpenAddStage(): (groupId: string) => void {
  const ask = usePlaceSheet((state) => state.ask);
  return useCallback((groupId) => ask({ groupId, place: "stage" }), [ask]);
}
