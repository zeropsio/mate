/**
 * The conversation's Design tabs: closed when the person turns Design off, and opened on a design a
 * sent chip names when it is pressed (`useDesignReveal`). Read only once the switch is known, so a
 * reload keeps them.
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useEffect } from "react";

import { useRightPanelStore, type RightPanelSurface } from "~/rightPanelStore";

import { useDesignReveal } from "./designReveal";
import { useDesignOn } from "./useDesignOn";

export function useDesignTabs(
  threadRef: ScopedThreadRef | null,
  surfaces: ReadonlyArray<RightPanelSurface>,
  settingsKnown: boolean,
): boolean {
  const on = useDesignOn();
  const open = surfaces
    .flatMap((surface) => (surface.kind === "design" ? [surface.id] : []))
    .join("\n");
  useEffect(() => {
    if (on || !settingsKnown || open === "" || threadRef === null) return;
    for (const id of open.split("\n")) useRightPanelStore.getState().closeSurface(threadRef, id);
  }, [on, open, settingsKnown, threadRef]);
  const asked = useDesignReveal((state) => state.asked);
  useEffect(() => {
    if (!on || asked === null || threadRef === null) return;
    useRightPanelStore.getState().openDesign(threadRef, asked.design);
  }, [asked, on, threadRef]);
  return on;
}
