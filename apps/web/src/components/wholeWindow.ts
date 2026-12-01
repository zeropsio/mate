/**
 * A page that is the whole window: while it is mounted the app's frame draws no menu around it
 * (`AppSidebarLayout`), and the page draws its own bar or entry screen. Pages with a single job,
 * such as first run and the application preview window, decide when to claim the frame.
 *
 * The claim is made and let go in layout effects: leaving the page draws the menu in the same frame
 * the next page lands in, inside that navigation's view transition.
 */
import { useLayoutEffect } from "react";
import { create } from "zustand";

const useWholeWindowStore = create<{ readonly claimed: boolean }>(() => ({ claimed: false }));

/** Claims the whole window while the calling page is mounted. */
export function useClaimWholeWindow(): void {
  useLayoutEffect(() => {
    useWholeWindowStore.setState({ claimed: true });
    return () => useWholeWindowStore.setState({ claimed: false });
  }, []);
}

/** Whether a page holds the whole window now: the frame then draws no menu. */
export function useWholeWindowClaimed(): boolean {
  return useWholeWindowStore((state) => state.claimed);
}
