import { OWN_MATE_REACH } from "@t3tools/client-runtime/zerops/mateAccess";
import type { MateReach } from "@t3tools/shared/mateReach";
import { createContext, use } from "react";

import { panelDraws, type PanelTarget } from "../zerops/panelDoors.logic";

// Controls inside the transcript render from the conversation's admission.
export const ConversationWatchContext = createContext(false);

/** An ask answered under a row that already says it (Needs you): its card draws no frame and no title. */
export const AskUnderRowContext = createContext(false);

/** What the person reaches in the conversation's Mate, by door (`useMateReach`). */
export const ConversationReachContext = createContext<MateReach>(OWN_MATE_REACH);

/** Whether a press here has a drawn surface to open; without one it is words. */
export function usePanelDraws(surface: PanelTarget): boolean {
  return panelDraws(surface, use(ConversationReachContext));
}
