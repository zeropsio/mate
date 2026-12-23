/**
 * The conversation's Design tabs: closed when the person turns Design off, and opened on a design a
 * sent chip names when it is pressed (`useDesignReveal`) or a link names (`designLinkSearch`). Read
 * only once the switch is known, so a
 * reload keeps them. On a colleague's Mate the design opens right there to look at (`designDoor`).
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect } from "react";

import { useRightPanelStore, type RightPanelSurface } from "~/rightPanelStore";

import { designLinkSearch } from "../app/designLink";
import { askedHere, useDesignReveal } from "./designReveal";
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
  // A link to a design's screen (`designLinkSearch`): shown once through the door, as a sent chip
  // is, and its search dropped, so the conversation stays where the person goes on from there.
  const linked = useSearch({ strict: false, select: designLinkSearch });
  const navigate = useNavigate();
  const linkedDesign = linked.design;
  const linkedScreen = linked.screen ?? null;
  useEffect(() => {
    if (!on || !settingsKnown || linkedDesign === undefined || threadRef === null) return;
    useDesignReveal.getState().show({ design: linkedDesign, file: linkedScreen, lines: null });
    void navigate({
      to: ".",
      search: (previous: Record<string, unknown>) => {
        const { design: _design, screen: _screen, ...rest } = previous;
        return rest;
      },
      replace: true,
    });
  }, [linkedDesign, linkedScreen, navigate, on, settingsKnown, threadRef]);
  // An ask aimed at another conversation is not this one's to open (`askedHere`).
  const asked = useDesignReveal((state) =>
    threadRef === null ? null : askedHere(state.asked, threadRef),
  );
  useEffect(() => {
    if (!on || asked === null || threadRef === null) return;
    useRightPanelStore.getState().openDesign(threadRef, asked.design);
  }, [asked, on, threadRef]);
  return on;
}
