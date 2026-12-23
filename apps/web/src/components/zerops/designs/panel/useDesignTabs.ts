/**
 * The conversation's Design tabs: closed when the person turns Design off, and opened on a design a
 * sent chip names when it is pressed (`useDesignReveal`) or a link names (`designLinkSearch`). Read
 * only once the switch is known, so a
 * reload keeps them. On a colleague's Mate there is no Design tab (only the person using a Mate may
 * use its design): a press that names a design opens it in the person's own Mate of the project,
 * whose conversation then opens the tab (`useDesignDoor`).
 */
import type { ScopedThreadRef } from "@t3tools/contracts";
import { useNavigate, useSearch } from "@tanstack/react-router";
import { useEffect } from "react";

import { useRightPanelStore, type RightPanelSurface } from "~/rightPanelStore";

import { noticeDoor } from "~/lib/notices";
import { useOpenMate } from "~/zerops/useOpenMate";

import { designLinkSearch } from "../app/designLink";
import { noDoorWords } from "../people/designDoor";

import { useDesignDoor } from "../people/useDesignDoor";
import { useDesignReveal } from "./designReveal";
import { useDesignOn } from "./useDesignOn";

export function useDesignTabs(
  threadRef: ScopedThreadRef | null,
  surfaces: ReadonlyArray<RightPanelSurface>,
  settingsKnown: boolean,
): boolean {
  const door = useDesignDoor(threadRef?.environmentId ?? null);
  const openMate = useOpenMate();
  const switchedOn = useDesignOn();
  const on = switchedOn && door.kind === "here";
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
  const nowhere = door.kind === "none" ? noDoorWords(door) : null;
  useEffect(() => {
    if (!switchedOn || !settingsKnown || linkedDesign === undefined || threadRef === null) return;
    if (nowhere === null)
      useDesignReveal.getState().show({ design: linkedDesign, file: linkedScreen, lines: null });
    else noticeDoor.add({ type: "info", title: nowhere });
    void navigate({
      to: ".",
      search: (previous: Record<string, unknown>) => {
        const { design: _design, screen: _screen, ...rest } = previous;
        return rest;
      },
      replace: true,
    });
  }, [linkedDesign, linkedScreen, navigate, nowhere, settingsKnown, switchedOn, threadRef]);
  const asked = useDesignReveal((state) => state.asked);
  const ownMate = door.kind === "own" ? door.projectId : null;
  useEffect(() => {
    if (!switchedOn || asked === null || threadRef === null) return;
    if (on) useRightPanelStore.getState().openDesign(threadRef, asked.design);
    // The ask stays asked: the own Mate's conversation opens it when it stands.
    else if (ownMate !== null) openMate({ projectId: ownMate });
    else useDesignReveal.getState().settle(asked.at);
  }, [asked, on, openMate, ownMate, switchedOn, threadRef]);
  return on;
}
