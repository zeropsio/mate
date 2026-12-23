/**
 * A screen or element a Mate names in its answer, as a link to its file: `[Hero](app/design/
 * checkout/home.html:14)`. Pressed, the design opens and shows it (`useDesignReveal`); hovered, the
 * canvas marks it. The guide tells agents to name things so.
 */
import { create } from "zustand";

import type { PointedPlace } from "../panel/designPointing";

const DESIGN_FILE = /^(?:\.\/)?((?:[^/]+\/)*design\/[^/]+)\/([^/]+\.html?)$/iu;

/** The design place a file link names: a screen, or the element on its line; null for any other file. */
export function designPlaceOfPath(
  path: string | null,
  line: number | undefined,
): PointedPlace | null {
  if (path === null) return null;
  const match = DESIGN_FILE.exec(path.replaceAll("\\", "/"));
  if (!match) return null;
  return { design: match[1]!, file: match[2]!, lines: line === undefined ? null : [line, line] };
}

interface DesignNamedState {
  /** The place a name in a reply is hovered over, until the pointer leaves it. */
  readonly hovered: PointedPlace | null;
  readonly hover: (place: PointedPlace | null) => void;
}

export const namedHover = create<DesignNamedState>()((set) => ({
  hovered: null,
  hover: (hovered) => set({ hovered }),
}));
