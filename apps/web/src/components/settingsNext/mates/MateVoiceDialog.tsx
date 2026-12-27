import type { ReactNode } from "react";

import {
  Dialog,
  DialogHeader,
  DialogPanel,
  DialogPopup,
  DialogTitle,
} from "~/components/ui/dialog";

/** A Mate's Voice page over its conversation, for a Mate without a settings page (`mateVoiceDoor`). */
export function MateVoiceDialog({
  mateName,
  open,
  onOpenChange,
  children,
}: {
  readonly mateName: string;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly children: ReactNode;
}) {
  return (
    <Dialog onOpenChange={onOpenChange} open={open}>
      <DialogPopup className="max-w-xl">
        <DialogHeader>
          <DialogTitle>{mateName}’s voice settings</DialogTitle>
        </DialogHeader>
        <DialogPanel>{children}</DialogPanel>
      </DialogPopup>
    </Dialog>
  );
}
