/**
 * A sent design chip pressed: its design opens in the side panel and shows what it pointed at. The
 * conversation opens the tab (`useDesignTabs`); the design's canvas shows the place and settles it.
 */
import { create } from "zustand";

import type { PointedPlace } from "./designPointing";

interface DesignRevealState {
  /** The place asked for last, until the design it names has shown it. */
  readonly asked: (PointedPlace & { readonly at: number }) | null;
  readonly show: (place: PointedPlace) => void;
  readonly settle: (at: number) => void;
}

export const useDesignReveal = create<DesignRevealState>()((set) => ({
  asked: null,
  show: (place) => set({ asked: { ...place, at: Date.now() } }),
  settle: (at) => set((state) => (state.asked?.at === at ? { asked: null } : state)),
}));
