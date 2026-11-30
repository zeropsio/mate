import { createContext, use } from "react";

import { panelDraws, type PanelTarget } from "../zerops/watcherPanel.logic";

// Controls inside the transcript render from the conversation's admission.
export const ConversationWatchContext = createContext(false);

/** Whether a press here has a drawn surface to open; without one it is words. */
export function usePanelDraws(surface: PanelTarget): boolean {
  return panelDraws(surface, use(ConversationWatchContext));
}
