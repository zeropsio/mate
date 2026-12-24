/**
 * A sent chip pressed: its design opens in the side panel and shows what it pointed at. The
 * conversation opens the tab (`useDesignTabs`); the design's canvas shows the place and settles it.
 *
 * An ask aimed at one conversation (a colleague's design taken to the person's own Mate) is that
 * conversation's alone: the colleague's canvas, open on the same design, never settles it.
 */
import { create } from "zustand";

import type { DesignListView } from "@t3tools/client-runtime/zerops/designList";
import type { TurnThread } from "../app/turnThread";
import type { PointedPlace } from "./designPointing";
import type { RoomView } from "~/zerops/designs/designRoom";

/** Where an ask goes, and what the design is called there before that Mate has it. */
export interface RevealTo {
  readonly conversation: TurnThread;
  /** The design's name and whose Mate it comes from, said while it is on its way. */
  readonly name: string;
  readonly from: string | null;
  /** Where the person looked at it on the colleague's Mate: it opens there, at that zoom. */
  readonly look?: RoomView | null;
}

export type PlaceAsked = PointedPlace & { readonly at: number; readonly to?: RevealTo };

interface DesignRevealState {
  /** The place asked for last, until the design it names has shown it. */
  readonly asked: PlaceAsked | null;
  readonly show: (place: PointedPlace, to?: RevealTo) => void;
  readonly settle: (at: number) => void;
}

export const useDesignReveal = create<DesignRevealState>()((set) => ({
  asked: null,
  show: (place, to) =>
    set({ asked: { ...place, at: Date.now(), ...(to === undefined ? {} : { to }) } }),
  settle: (at) => set((state) => (state.asked?.at === at ? { asked: null } : state)),
}));

/** The ask as this conversation reads it: one aimed elsewhere is not its own. */
export function askedHere(asked: PlaceAsked | null, here: TurnThread): PlaceAsked | null {
  if (asked === null || asked.to === undefined) return asked;
  const to = asked.to.conversation;
  return to.environmentId === here.environmentId && to.threadId === here.threadId ? asked : null;
}

/**
 * An aimed ask for a design this Mate has not got yet (its save on the way from the colleague's):
 * it waits, said so, and opens once the design is listed, never another one in its place. Null
 * once it stands here, or while nothing aimed waits for it.
 */
export function designOnItsWay(
  asked: PlaceAsked | null,
  path: string | null,
  list: DesignListView,
): RevealTo | null {
  if (asked?.to === undefined || path === null || asked.design !== path) return null;
  if (list.state === "reading") return asked.to;
  if (list.state !== "known") return null;
  const here = [...list.designs, ...list.elsewhere].some((design) => design.path === path);
  return here ? null : asked.to;
}
