import { useNavigate } from "@tanstack/react-router";
import { useRef, useState, type ReactNode } from "react";

import { Dialog, DialogPopup, DialogTitle } from "~/components/ui/dialog";
import { projectBoardLocation } from "~/zerops/projectBoardLocation";
import { usePutLive } from "~/zerops/putLive";
import { useOpenReview } from "~/zerops/review";
import { useAddEnvironment } from "~/zerops/useAddEnvironment";
import { useZeropsSession } from "~/zerops/ZeropsSessionProvider";

import { MergedStep } from "./work/MergedStep";

export function PutLiveFrame({
  open,
  onClose,
  onClosed,
  children,
}: {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly onClosed?: (() => void) | undefined;
  readonly children: ReactNode;
}) {
  return (
    <Dialog
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      onOpenChangeComplete={(open) => {
        if (!open) onClosed?.();
      }}
      open={open}
    >
      {children}
    </Dialog>
  );
}

/** Project doors use Work's first production step in a dialog when they have no detail panel. */
export function PutLivePopup({ children }: { readonly children: ReactNode }) {
  return (
    <DialogPopup className="flex min-h-0 flex-col overflow-hidden" showCloseButton={false}>
      <DialogTitle className="sr-only">Put it live</DialogTitle>
      {children}
    </DialogPopup>
  );
}

export function PutLiveHost() {
  const { status } = useZeropsSession();
  const asked = usePutLive((state) => state.asked);
  const close = usePutLive((state) => state.close);
  const [shown, setShown] = useState(asked);
  if (asked !== null && asked !== shown) setShown(asked);
  const then = useRef<(() => void) | null>(null);
  const addEnvironment = useAddEnvironment();
  const navigate = useNavigate();
  const openReview = useOpenReview();
  if (status !== "signed-in") return null;
  const leave = (next: () => void) => {
    then.current = next;
    close();
  };
  return (
    <PutLiveFrame
      onClose={close}
      onClosed={() => {
        if (usePutLive.getState().asked !== null) return;
        setShown(null);
        const next = then.current;
        then.current = null;
        next?.();
      }}
      open={asked !== null}
    >
      {shown === null ? null : (
        <PutLivePopup>
          <MergedStep
            groupId={shown.groupId}
            key={shown.groupId}
            onBack={close}
            onLive={() => leave(() => void navigate(projectBoardLocation(shown.groupId)))}
            onSeeCode={(work) =>
              leave(() => openReview({ ...work, kind: "change", groupId: shown.groupId }))
            }
            onSetUpYourself={() => leave(() => addEnvironment(shown.groupId, "production"))}
            step="put-live"
          />
        </PutLivePopup>
      )}
    </PutLiveFrame>
  );
}
