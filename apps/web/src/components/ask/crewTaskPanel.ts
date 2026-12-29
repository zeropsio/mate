/**
 * A crew task's side panel (the review's `crew-card`): the dialog stands outside the conversation,
 * where the end report, the fence's title and brief and the card's presses cannot be read, so the
 * card hands it the very answer it draws (`crewOnCard`) and its presses while the panel shows it,
 * and the panel draws that answer expanded (`CrewChangeSheet`). One answer, two sizes.
 */
import type { CrewRunLimitPart } from "@t3tools/client-runtime/zerops/crew/phrases";
import { useEffect } from "react";
import { create } from "zustand";

import type { CrewCardActions, CrewOnCard } from "./crewOnCard.logic";
import type { CrewTaskFrameRead } from "./useCrewTaskCard";

/** What a task's card hands its side panel. */
export interface CrewTaskPanelRead {
  readonly title: string;
  readonly crew: CrewOnCard;
  readonly frame: CrewTaskFrameRead;
  readonly actions: CrewCardActions;
  /** The task as its Mate wrote it for the crew; `null` where the card holds none. */
  readonly brief: string | null;
  /** What the task used of what it may use, while its run tells it. */
  readonly usage: ReadonlyArray<CrewRunLimitPart>;
  /** Why the last press did not take, until the next one, as the card says it. */
  readonly refused: string | null;
}

/** Each shown card's hand-off, by its key; the last one stays until the card hands a new one. */
const usePanels = create<{ readonly shown: ReadonlyMap<string, CrewTaskPanelRead> }>()(() => ({
  shown: new Map(),
}));

/** A card hands its side panel what it draws, while the panel shows it (`useReviewShows`). */
export function useCrewTaskPanelFeed(key: string, read: CrewTaskPanelRead | null): void {
  useEffect(() => {
    if (read === null) return;
    usePanels.setState((state) => ({ shown: new Map(state.shown).set(key, read) }));
  }, [key, read]);
}

/** What a card handed its side panel; `null` before it handed anything. */
export function useCrewTaskPanel(key: string): CrewTaskPanelRead | null {
  return usePanels((state) => state.shown.get(key) ?? null);
}
