import type { ScopedThreadRef } from "@t3tools/contracts";
import type { EnvironmentProject } from "@t3tools/client-runtime/state/shell";
import { useCallback, useMemo } from "react";

import { useDiffPanelStore } from "../diffPanelStore";
import { useRightPanelStore } from "../rightPanelStore";

/** The pages a conversation opens as they are, with nothing to ask of them first. */
type PlainPage = "agents" | "data" | "git" | "crew" | "vault" | "services" | "persona" | "express";

/** The right panel's tab openers for the conversation on screen (`ConversationView`'s launcher, header and composer). */
export function useRightPanelSurfaceOpeners({
  activeThreadRef,
  activeProject,
}: {
  activeThreadRef: ScopedThreadRef | null;
  activeProject: EnvironmentProject | null;
}) {
  const addFilesSurface = useCallback(() => {
    if (!activeThreadRef || !activeProject) return;
    useRightPanelStore.getState().open(activeThreadRef, "files");
  }, [activeProject, activeThreadRef]);
  const plain = useMemo(() => {
    const opener = (kind: PlainPage) => () => {
      if (!activeThreadRef) return;
      useRightPanelStore.getState().open(activeThreadRef, kind);
    };
    return {
      addAgentsSurface: opener("agents"),
      addDataSurface: opener("data"),
      addGitSurface: opener("git"),
      addCrewSurface: opener("crew"),
      addVaultSurface: opener("vault"),
      addServicesSurface: opener("services"),
      addPersonaSurface: opener("persona"),
      addExpressSurface: opener("express"),
    };
  }, [activeThreadRef]);
  /** Code at "What changed" (the launcher's D). */
  const addCodeChangesSurface = useCallback(() => {
    if (!activeThreadRef) return;
    useDiffPanelStore.getState().askChanges(activeThreadRef);
    useRightPanelStore.getState().open(activeThreadRef, "git");
  }, [activeThreadRef]);
  return { addFilesSurface, addCodeChangesSurface, ...plain };
}
