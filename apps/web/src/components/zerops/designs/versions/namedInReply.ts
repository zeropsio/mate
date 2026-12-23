/**
 * What a reply names of a design while the pointer rests on it (a page's name in a sentence, a
 * sheet under the words): the canvas beside marks it (`NamedMark`).
 */
import { create } from "zustand";

import type { PointedPlace } from "../panel/designPointing";

interface DesignNamedState {
  /** The place a name in a reply is hovered over, until the pointer leaves it. */
  readonly hovered: PointedPlace | null;
  readonly hover: (place: PointedPlace | null) => void;
}

export const namedHover = create<DesignNamedState>()((set) => ({
  hovered: null,
  hover: (hovered) => set({ hovered }),
}));
