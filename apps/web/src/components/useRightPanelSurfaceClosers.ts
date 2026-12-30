import type { EnvironmentId, ScopedThreadRef } from "@t3tools/contracts";
import type { AtomCommandResult } from "@t3tools/client-runtime/state/runtime";
import { getTerminalLabel } from "@t3tools/shared/terminalLabels";
import { useCallback } from "react";

import { confirmTerminalClose } from "../lib/terminalCloseConfirm";
import { closedWith } from "./zerops/panelDoors.logic";
import {
  useRightPanelStore,
  type RightPanelSurface,
  type ThreadRightPanelState,
} from "../rightPanelStore";

/** Closing the right panel's tabs for the conversation on screen (`ConversationView`); a closed terminal tab stops its terminals, after the person confirms. */
export function useRightPanelSurfaceClosers({
  activeThreadRef,
  rightPanelState,
  storedSurfaces,
  terminalOpens,
  storeCloseTerminal,
  closeTerminalMutation,
  activeTerminalLabelsById,
}: {
  activeThreadRef: ScopedThreadRef | null;
  /** The panel as drawn. */
  rightPanelState: ThreadRightPanelState;
  /** Every stored tab, the undrawn ones too; closing many leaves an undrawn one stored. */
  storedSurfaces: readonly RightPanelSurface[];
  /** Whether a terminal tab holds a running terminal: without one it closes like any page. */
  terminalOpens: boolean;
  storeCloseTerminal: (threadRef: ScopedThreadRef, terminalId: string) => void;
  closeTerminalMutation: (value: {
    readonly environmentId: EnvironmentId;
    readonly input: {
      readonly threadId: string;
      readonly terminalId?: string | undefined;
      readonly deleteHistory?: boolean | undefined;
    };
  }) => Promise<AtomCommandResult<unknown, unknown>>;
  activeTerminalLabelsById: Map<string, string>;
}) {
  const allDrawn = rightPanelState.surfaces.length === storedSurfaces.length;
  const cleanupRightPanelSurfaces = useCallback(
    (surfaces: readonly RightPanelSurface[]) => {
      if (!activeThreadRef) return;
      for (const surface of surfaces) {
        if (terminalOpens && surface.kind === "terminal") {
          for (const terminalId of surface.terminalIds) {
            storeCloseTerminal(activeThreadRef, terminalId);
            void closeTerminalMutation({
              environmentId: activeThreadRef.environmentId,
              input: { threadId: activeThreadRef.threadId, terminalId, deleteHistory: true },
            });
          }
        }
      }
    },
    [activeThreadRef, closeTerminalMutation, storeCloseTerminal, terminalOpens],
  );
  const closeEach = useCallback(
    (surfaces: readonly RightPanelSurface[]) => {
      if (!activeThreadRef) return;
      cleanupRightPanelSurfaces(surfaces);
      const store = useRightPanelStore.getState();
      for (const surface of closedWith(surfaces, storedSurfaces, terminalOpens))
        store.closeSurface(activeThreadRef, surface.id);
    },
    [activeThreadRef, cleanupRightPanelSurfaces, storedSurfaces, terminalOpens],
  );
  const closeRightPanelSurface = useCallback(
    (surface: RightPanelSurface) => {
      if (!activeThreadRef) return;
      const finishClose = () => closeEach([surface]);
      if (!terminalOpens || surface.kind !== "terminal") {
        finishClose();
        return;
      }
      const activeLabel =
        activeTerminalLabelsById.get(surface.activeTerminalId) ??
        getTerminalLabel(surface.activeTerminalId);
      const otherLabels = surface.terminalIds
        .filter((terminalId) => terminalId !== surface.activeTerminalId)
        .map(
          (terminalId) => activeTerminalLabelsById.get(terminalId) ?? getTerminalLabel(terminalId),
        );
      void confirmTerminalClose([activeLabel, ...otherLabels]).then((confirmed) => {
        if (confirmed) finishClose();
      });
    },
    [activeThreadRef, activeTerminalLabelsById, closeEach, terminalOpens],
  );
  const closeOtherRightPanelSurfaces = useCallback(
    (surface: RightPanelSurface) => {
      if (!activeThreadRef) return;
      const surfaces = rightPanelState.surfaces.filter((entry) => entry.id !== surface.id);
      if (!allDrawn) {
        closeEach(surfaces);
        return;
      }
      cleanupRightPanelSurfaces(surfaces);
      useRightPanelStore.getState().closeOtherSurfaces(activeThreadRef, surface.id);
    },
    [activeThreadRef, allDrawn, cleanupRightPanelSurfaces, closeEach, rightPanelState.surfaces],
  );
  const closeRightPanelSurfacesToRight = useCallback(
    (surface: RightPanelSurface) => {
      if (!activeThreadRef) return;
      const surfaceIndex = rightPanelState.surfaces.findIndex((entry) => entry.id === surface.id);
      if (surfaceIndex < 0) return;
      const surfaces = rightPanelState.surfaces.slice(surfaceIndex + 1);
      if (!allDrawn) {
        closeEach(surfaces);
        return;
      }
      cleanupRightPanelSurfaces(surfaces);
      useRightPanelStore.getState().closeSurfacesToRight(activeThreadRef, surface.id);
    },
    [activeThreadRef, allDrawn, cleanupRightPanelSurfaces, closeEach, rightPanelState.surfaces],
  );
  const closeAllRightPanelSurfaces = useCallback(() => {
    if (!activeThreadRef) return;
    if (!allDrawn) {
      closeEach(rightPanelState.surfaces);
      return;
    }
    cleanupRightPanelSurfaces(rightPanelState.surfaces);
    useRightPanelStore.getState().closeAllSurfaces(activeThreadRef);
  }, [activeThreadRef, allDrawn, cleanupRightPanelSurfaces, closeEach, rightPanelState.surfaces]);
  return {
    closeRightPanelSurface,
    closeOtherRightPanelSurfaces,
    closeRightPanelSurfacesToRight,
    closeAllRightPanelSurfaces,
  };
}
