import { useEffect, useRef, useState, type ReactNode } from "react";

import { useResizableWidth } from "~/hooks/useResizableWidth";
import { useFoldsForFiles } from "~/zerops/useGivenFiles";

import { RightPanelResizeHandle } from "./RightPanelResizeHandle";
import { Sheet, SheetDescription, SheetHeader, SheetPopup, SheetTitle } from "./ui/sheet";

/** The narrowest a person may drag the sheet: a page's tools still fit. */
const SHEET_MIN_WIDTH = 320;
const SHEET_DEFAULT_WIDTH = 448;

/**
 * The side panel over the conversation where the window is too narrow to stand it beside: its
 * left edge drags it wider or narrower, with a finger too, and `wide` (the panel's own maximise
 * press, or a design that needs the room) gives it the whole window.
 */
export function RightPanelSheet(props: {
  children: ReactNode;
  open: boolean;
  onClose: () => void;
  wide?: boolean;
}) {
  const [room, setRoom] = useState(() =>
    typeof window === "undefined" ? 1024 : window.innerWidth,
  );
  useEffect(() => {
    const measure = () => setRoom(window.innerWidth);
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, []);
  const onInput = useFoldsForFiles(props.open, props.onClose);
  // Opened, the sheet itself takes the keys, never its first press: nobody went to the first tab,
  // which wore a ring and its name's plate at every load. Tab walks on from the sheet.
  const popup = useRef<HTMLDivElement>(null);
  const { width, handlers } = useResizableWidth({
    storageKey: "t3code:right-panel-sheet-width",
    defaultWidth: Math.min(SHEET_DEFAULT_WIDTH, Math.round(room * 0.42)),
    minWidth: Math.min(SHEET_MIN_WIDTH, room),
    maxWidth: room,
    edge: "left",
  });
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
        initialFocus={popup}
        onInput={onInput}
        ref={popup}
        side="right"
        showCloseButton={false}
        keepMounted
        variant="page"
        className="max-w-full max-sm:w-full wco:mt-(--workspace-topbar-height) wco:h-[calc(100%-var(--workspace-topbar-height))] wco:max-h-[calc(100%-var(--workspace-topbar-height))]"
        style={{ width: props.wide ? "100%" : width }}
      >
        <SheetHeader className="sr-only">
          <SheetTitle>Right panel</SheetTitle>
          <SheetDescription>Displays project tools and details.</SheetDescription>
        </SheetHeader>
        {props.wide ? null : (
          <RightPanelResizeHandle className="max-sm:hidden" handlers={handlers} />
        )}
        {props.children}
      </SheetPopup>
    </Sheet>
  );
}
