/**
 * A work sheet's foot bar in the Board's panel (`WorkCardSheet`): its presses, pinned at the
 * panel's foot, the quiet ones before the reader's next act. A part of the sheet that holds
 * presses gives them to `SheetBarPresses`, which stands them in the bar where the sheet is a
 * panel and where they are drawn everywhere else (the chat's sheet).
 */
import { createContext, useContext, type ReactNode } from "react";
import { createPortal } from "react-dom";

/** Where a panel's presses stand in its foot bar: the quiet ones, then the reader's next act. */
export interface SheetBarSlots {
  readonly secondary: HTMLElement | null;
  readonly primary: HTMLElement | null;
}

export const SheetBarContext = createContext<SheetBarSlots | null>(null);

/** The sheet's presses go to its panel's foot bar (`SheetBarPresses`), not under its steps. */
export function useSheetBar(): boolean {
  return useContext(SheetBarContext) !== null;
}

/**
 * Presses that stand in the panel's foot bar where the sheet is a panel (`at`: the quiet ones
 * before the reader's next act), and where they are drawn everywhere else.
 */
export function SheetBarPresses({
  at = "primary",
  children,
}: {
  readonly at?: keyof SheetBarSlots;
  readonly children: ReactNode;
}) {
  const bar = useContext(SheetBarContext);
  if (bar === null) return children;
  const slot = bar[at];
  return slot === null ? null : createPortal(children, slot);
}
