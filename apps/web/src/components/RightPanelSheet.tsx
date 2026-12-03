import { type ReactNode } from "react";

import { cn } from "~/lib/utils";

import { Sheet, SheetDescription, SheetHeader, SheetPopup, SheetTitle } from "./ui/sheet";

export function RightPanelSheet(props: {
  children: ReactNode;
  open: boolean;
  fullWidth?: boolean;
  onClose: () => void;
}) {
  return (
    <Sheet
      open={props.open}
      onOpenChange={(open) => {
        if (!open) {
          props.onClose();
        }
      }}
    >
      <SheetPopup
        side="right"
        showCloseButton={false}
        keepMounted
        className={cn(
          "wco:mt-(--workspace-topbar-height) wco:h-[calc(100%-var(--workspace-topbar-height))] wco:max-h-[calc(100%-var(--workspace-topbar-height))]",
          props.fullWidth
            ? "w-full max-w-full"
            : "w-[min(42vw,28rem)] min-w-80 max-w-[28rem] max-[760px]:w-[min(88vw,24rem)] max-[760px]:min-w-0 max-sm:w-full max-sm:max-w-full",
        )}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Right panel</SheetTitle>
          <SheetDescription>Displays project tools and details.</SheetDescription>
        </SheetHeader>
        {props.children}
      </SheetPopup>
    </Sheet>
  );
}
