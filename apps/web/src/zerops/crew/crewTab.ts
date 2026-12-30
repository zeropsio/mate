/**
 * A view of the Crew tab asked for from outside it: a crewmate's menu on the
 * conversation's line asks for that crewmate, the app bar's crews for one crew,
 * before the tab has drawn. The ask waits
 * here, one per Mate, until that Mate's tab draws and takes it up: the view
 * opens as the tab's own state, and the ask is spent — so a tab that goes
 * away with a view open never opens it again by itself. *Crew* drops an ask
 * no tab took up. In memory only: a reload forgets it.
 */
import type { CrewMemberKind, EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import { useEffect, useState } from "react";
import { create } from "zustand";

import { useRightPanelStore } from "~/rightPanelStore";

/**
 * What the Crew tab shows in place of its crews: one crewmate of `crew` (the Mate's first where
 * none is named), by its handle, or someone new (`null`) seated in `seat`.
 */
export type CrewTabView = {
  readonly kind: "crewmate";
  readonly handle: string | null;
  readonly seat?: CrewMemberKind;
  readonly deliveryId?: string;
  readonly crew?: string;
};

/**
 * What the Crew tab is asked to show: a crewmate (`CrewTabView`), one crew in full, or a crew's
 * task's card in the conversation its run reports to (a crew's Needs you row; `crew` `null`: the
 * crew at work).
 */
export type CrewTabAsk =
  | CrewTabView
  | { readonly kind: "crew"; readonly crew: string }
  | { readonly kind: "task"; readonly crew: string | null };

/** The crew a crewmate's conversation is of (`crew-<crew>-<handle>-<n>`); none for another's. */
export const crewOfThread = (threadId: string): string | undefined =>
  threadId.startsWith("crew-") ? threadId.split("-")[1] : undefined;

interface CrewViewAskState {
  /** The view each Mate's tab is asked to open, by environment. */
  readonly asked: ReadonlyMap<EnvironmentId, CrewTabAsk>;
  readonly ask: (environmentId: EnvironmentId, view: CrewTabAsk | null) => void;
}

export const useCrewViewAskStore = create<CrewViewAskState>()((set) => ({
  asked: new Map(),
  ask: (environmentId, view) =>
    set((state) => {
      if (view === null && !state.asked.has(environmentId)) return state;
      const next = new Map(state.asked);
      if (view === null) next.delete(environmentId);
      else next.set(environmentId, view);
      return { asked: next };
    }),
}));

/**
 * One Mate's Crew tab view: the tab's own state, which an ask from the
 * conversation's line opens as the tab draws.
 */
export function useCrewView(
  environmentId: EnvironmentId,
): readonly [CrewTabAsk | null, (view: CrewTabAsk | null) => void] {
  const asked = useCrewViewAskStore((state) => state.asked.get(environmentId) ?? null);
  const [view, setView] = useState<CrewTabAsk | null>(null);
  const [taken, setTaken] = useState<CrewTabAsk | null>(null);
  // Taken up while drawing, so the view opens with the tab rather than a
  // frame after it; spent once drawn.
  if (asked !== null && asked !== taken) {
    setTaken(asked);
    setView(asked);
  }
  useEffect(() => {
    if (asked !== null) useCrewViewAskStore.getState().ask(environmentId, null);
  }, [asked, environmentId]);
  return [view, setView];
}

/** A Mate's conversation opened on its Crew tab, as its menu's *Crew* does. */
export function openCrewTab(ref: ScopedThreadRef): void {
  openCrewView(ref, null);
}

/** The Crew tab opened on one crewmate, on one crew, or on its crews. */
export function openCrewView(ref: ScopedThreadRef, view: CrewTabAsk | null): void {
  useRightPanelStore.getState().open(ref, "crew");
  useCrewViewAskStore.getState().ask(ref.environmentId, view);
}
