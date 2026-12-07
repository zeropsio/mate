import { scopedThreadKey } from "@t3tools/client-runtime/environment";
import type { ScopedThreadRef } from "@t3tools/contracts";
import type { ReactNode } from "react";

import { reportRenderFailure } from "../connection/platform";
import { staleChunkRecovery } from "../lib/staleChunk";
import { useRightPanelStore } from "../rightPanelStore";
import { useOpenMate } from "../threadRoutes";
import { useAccountOrgId } from "../zerops/accountData";
import { RenderErrorBoundary } from "./RenderErrorBoundary";
import { PanelGlideContext, usePanelGlideAnswer } from "./rightPanelGlide";
import { Button } from "./ui/button";
import { Failure } from "./ui/failure";

export function RightPanelFailure({ onClose }: { readonly onClose: () => void }) {
  return (
    <Failure
      action={
        <Button onClick={onClose} size="sm" variant="secondary">
          Close
        </Button>
      }
      cause="The panel could not open."
      className="absolute inset-x-3 top-(--workspace-topbar-height) z-10 mt-3 sm:left-auto"
    />
  );
}

type RenderPanel = (threadRef: ScopedThreadRef) => ReactNode;

// Compute the panel's launcher and page inside the boundary, where their render can fail safely.
function RightPanelContents({
  render,
  threadRef,
}: {
  readonly render: RenderPanel;
  readonly threadRef: ScopedThreadRef;
}) {
  return render(threadRef);
}

export function RightPanelBoundary({
  activeSurfaceId,
  open,
  render,
  threadRef,
}: {
  readonly activeSurfaceId: string | null;
  readonly open: boolean;
  readonly render: RenderPanel;
  readonly threadRef: ScopedThreadRef | null;
}) {
  const orgId = useAccountOrgId();
  const { projectId } = useOpenMate();
  // The panel glides in and out only as the person opens and closes it in this conversation.
  const glides = usePanelGlideAnswer(
    threadRef === null ? null : scopedThreadKey(threadRef),
    open && threadRef !== null,
  );
  if (!open || threadRef === null) return null;

  const close = () => {
    const panel = useRightPanelStore.getState();
    if (activeSurfaceId === null) panel.close(threadRef);
    else panel.closeSurface(threadRef, activeSurfaceId);
  };

  return (
    <PanelGlideContext value={glides}>
      <RenderErrorBoundary
        fallback={<RightPanelFailure onClose={close} />}
        onError={(error) => {
          if (!staleChunkRecovery.recover(error)) {
            reportRenderFailure(orgId, {
              surface: "right-panel",
              projectId: projectId ?? undefined,
              error,
            });
          }
        }}
        // Changing tabs clears a failure while keeping healthy tabs and their contents mounted.
        resetKey={JSON.stringify([scopedThreadKey(threadRef), activeSurfaceId])}
      >
        <RightPanelContents render={render} threadRef={threadRef} />
      </RenderErrorBoundary>
    </PanelGlideContext>
  );
}
