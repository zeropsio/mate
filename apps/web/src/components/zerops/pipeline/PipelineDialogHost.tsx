/**
 * The pipeline dialog's host on every page (`PipelineDialog.tsx`): the dialog itself, and what it
 * reads, load on the first pipeline opened, not with every page.
 */
import { useLocation } from "@tanstack/react-router";
import { Suspense, useState, type JSX } from "react";

import { appLazy } from "~/lib/appChunks";
import { pipelineOfSearch, useClosePipeline } from "~/zerops/pipelineSearch";

import { Dialog } from "../../ui/dialog";

const PipelineDialog = appLazy(() =>
  import("./PipelineDialog").then((module) => ({ default: module.PipelineDialog })),
);

/** The host every page shares: the address says which pipeline is open. */
export function PipelineDialogHost(): JSX.Element {
  const versionId = useLocation({ select: (location) => pipelineOfSearch(location.search) });
  const close = useClosePipeline();
  // The pipeline stays drawn while the dialog animates out.
  const [shown, setShown] = useState(versionId);
  if (versionId !== null && versionId !== shown) setShown(versionId);
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) close();
      }}
      onOpenChangeComplete={(open) => {
        if (!open && versionId === null) setShown(null);
      }}
      open={versionId !== null}
    >
      <Suspense fallback={null}>
        {shown === null ? null : <PipelineDialog key={shown} versionId={shown} />}
      </Suspense>
    </Dialog>
  );
}
