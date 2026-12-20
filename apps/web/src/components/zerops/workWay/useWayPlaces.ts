/** The places an application's drawing hangs after main, from its place rows (`wayPlacesOf`). */
import type { PlaceAsker } from "@t3tools/client-runtime/data/projections/place";
import { useAtomValue } from "@effect/atom-react";
import { useMemo } from "react";

import { placeRowsAtom } from "~/zerops/applicationFlow";

import { wayPlacesOf, type WayPlace } from "./workWay.logic";

/** The drawing asks no Mate of a place: it only shows where each stands. */
const NO_ASKER: PlaceAsker = { kind: "none" };

export function useWayPlaces(appId: string): ReadonlyArray<WayPlace> {
  const { rows } = useAtomValue(placeRowsAtom(appId, NO_ASKER));
  return useMemo(() => wayPlacesOf(rows), [rows]);
}
