/**
 * The places a work sheet gives what its card draws: over its first card what somebody asks the
 * reader (`WorkSheetAsk`), in that card where the work stands (its steps, `WorkSheetNow`), and the dock at its foot, where the reader's presses stand, in sight
 * however far the sheet is scrolled and at the thumb on a phone, instead of on their step
 * (`ProcessLine`).
 */
import { createContext, use, type ReactNode } from "react";
import { createPortal } from "react-dom";

import { AnimatedHeight } from "~/components/AnimatedHeight";
import { cn } from "~/lib/utils";

/** The dock the sheet's own steps put their presses in; `null` where none stands. */
const DockContext = createContext<HTMLElement | null>(null);

export const useWorkSheetDock = () => use(DockContext);

/** Hands `dock` to the steps in `children`. */
export const WorkSheetDockProvider = DockContext.Provider;

/** The sheet's first card, under its head; `null` where no sheet gives one. */
const NowContext = createContext<HTMLElement | null>(null);

/** Hands the sheet's first card to what its `card` draws. */
export const WorkSheetNowProvider = NowContext.Provider;

/** How far the work got and what comes next, in the sheet's first card; in place where none stands. */
export function WorkSheetNow({ children }: { readonly children: ReactNode }) {
  const now = use(NowContext);
  return now === null ? children : createPortal(children, now);
}

/** Where a question to the reader stands, over the first card; `null` where no sheet gives a place. */
const AskContext = createContext<HTMLElement | null>(null);

/** Hands that place to what the sheet's `card` draws. */
export const WorkSheetAskProvider = AskContext.Provider;

/** What waits for the reader's answer, a card of its own over the first one; in place where none stands. */
export function WorkSheetAsk({ children }: { readonly children: ReactNode }) {
  const ask = use(AskContext);
  return ask === null ? children : createPortal(children, ask);
}

/** The dock itself, no taller than its presses; it closes in one short ease once it holds none. */
export function WorkSheetDock({ ref }: { readonly ref: (element: HTMLElement | null) => void }) {
  return (
    <div
      className="relative max-h-[50%] flex-none overflow-y-auto bg-card shadow-(--zerops-shadow-tab)"
      data-work-sheet-dock=""
    >
      <AnimatedHeight>
        <div
          className={cn(
            "@container grid gap-2.5 border-t border-rule px-6 py-3.5 empty:hidden max-sm:px-4 max-sm:py-3",
            // Each press a thumb's height on a phone.
            "max-sm:[&_[data-slot=button]]:min-h-11",
          )}
          ref={ref}
        />
      </AnimatedHeight>
    </div>
  );
}

/** Presses that belong to no step of the sheet's line, at its foot. */
export function WorkSheetPresses({ children }: { readonly children: ReactNode }) {
  const dock = useWorkSheetDock();
  return dock === null ? null : <WorkSheetDocked dock={dock}>{children}</WorkSheetDocked>;
}

/** Stands `children` in the dock, at the sheet's foot. */
export function WorkSheetDocked({
  dock,
  children,
}: {
  readonly dock: HTMLElement;
  readonly children: ReactNode;
}) {
  return createPortal(
    // Its presses at a change's seat's size (`ChangeSeat`): a thumb's height and the foot's width on
    // a phone, the first as wide as the seat elsewhere.
    <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:[&>button]:min-h-11 max-sm:[&>button]:flex-1 @md:[&>button:first-child]:min-w-52">
      {children}
    </div>,
    dock,
  );
}
