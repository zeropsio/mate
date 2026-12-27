/**
 * The dock at a work sheet's foot: the reader's presses stand in it, in sight however far the sheet
 * is scrolled and at the thumb on a phone, instead of on their step (`ProcessLine`).
 */
import { createContext, use, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { cn } from "~/lib/utils";

/** The dock the sheet's own steps put their presses in; `null` where none stands. */
const DockContext = createContext<HTMLElement | null>(null);

export const useWorkSheetDock = () => use(DockContext);

/** Hands `dock` to the steps in `children`. */
export const WorkSheetDockProvider = DockContext.Provider;

/** The dock itself, no taller than its presses, gone while it holds none. */
export function WorkSheetDock({ ref }: { readonly ref: (element: HTMLElement | null) => void }) {
  return (
    <div
      className={cn(
        "@container grid max-h-[50%] flex-none gap-2.5 overflow-y-auto border-t border-rule bg-card px-6 py-3.5 empty:hidden max-sm:px-4 max-sm:py-3",
        // Each press a thumb's height on a phone.
        "max-sm:[&_[data-slot=button]]:min-h-11",
      )}
      data-work-sheet-dock=""
      ref={ref}
    />
  );
}

/** Stands `children` in the dock, at the sheet's foot. */
export function WorkSheetDocked({
  dock,
  lead,
  children,
}: {
  readonly dock: HTMLElement;
  /** Before them: whose they are, where no step over them says it. */
  readonly lead?: ReactNode;
  readonly children: ReactNode;
}) {
  return createPortal(
    <div className="flex min-w-0 items-center gap-3">
      {lead}
      <div className="flex min-w-0 flex-1 flex-wrap items-center gap-2">{children}</div>
    </div>,
    dock,
  );
}
