import type { AddMateDoor } from "~/zerops/addMateDoor";

import type { SettingsPlaceRow } from "../places/places.logic";

/** `addressCount` is `undefined` while the place's addresses are read: their line is held. */
export function overviewPlaceLine(place: SettingsPlaceRow, addressCount: number | undefined) {
  return {
    text: place.text,
    tone: place.tone,
    address: place.addresses[0],
    addressRead: place.addresses.length === 0 && addressCount === undefined,
    more: Math.max(place.addresses.length - 1, (addressCount ?? 0) - 1, 0),
  };
}

interface OverviewFacts {
  /** The place owner found a problem that can be asked about. */
  readonly failing: boolean;
  /** Absent while HQ's release read has not answered: no step below it is offered meanwhile. */
  readonly releaseWaiting: boolean | undefined;
  readonly changeReady: boolean;
  readonly boardWaiting: number;
  /** Absent while the Mates list is still arriving. */
  readonly mateCount: number | undefined;
  readonly notLive: boolean;
}

interface OverviewViewer {
  readonly readOnly: boolean;
  readonly canAskFixer: boolean;
  readonly addMate: AddMateDoor;
  readonly canPutLive: boolean;
}

/**
 * A higher-priority step keeps its place even when the viewer has no press for it, and one still
 * being read holds the steps below it back (`reading`), so a step once shown is not replaced as
 * the reads land.
 */
export function overviewNextStep(facts: OverviewFacts, viewer: OverviewViewer) {
  if (viewer.readOnly) return "none";
  if (facts.failing) return viewer.canAskFixer ? "failing" : "none";
  if (facts.releaseWaiting === undefined) return "reading";
  if (facts.releaseWaiting) return "release";
  if (facts.changeReady) return "ready";
  if (facts.boardWaiting > 0) return "board";
  if (facts.mateCount === 0) return viewer.addMate.kind === "offered" ? "add" : "none";
  if (facts.notLive && viewer.canPutLive) return "not-live";
  return "none";
}
