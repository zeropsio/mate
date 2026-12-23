/**
 * The places the drawing of the way work goes hangs after main, as `wayPlacesOf` answers them
 * from place rows: a Stage built from main, Production live, and one built from a branch people
 * push to, which is behind it.
 */
import type { WayPlace } from "~/components/zerops/workWay/workWay.logic";

const place = (fields: Omit<WayPlace, "page" | "moving"> & Partial<WayPlace>): WayPlace => ({
  moving: false,
  page: fields.id,
  ...fields,
});

const PRODUCTION = place({
  id: "production",
  kind: "production",
  name: "Production",
  from: "main",
  word: "v0.4.1 live",
  brief: "Live",
  tone: "success",
});
const STAGE = place({
  id: "stage",
  kind: "stage",
  name: "Stage",
  from: "main",
  word: "Running",
  tone: "success",
});
const RELEASE_STAGE = place({
  id: "release-stage",
  kind: "stage",
  name: "Release check",
  from: "release",
  word: "Behind release",
  brief: "Behind",
  tone: "warning",
});

/** Stage on main, Production live, and a Stage on the release branch, behind it. */
export const WAY_PLACES: ReadonlyArray<WayPlace> = [STAGE, PRODUCTION, RELEASE_STAGE];

/** Production alone: no Stage yet. */
export const WAY_PRODUCTION_ONLY: ReadonlyArray<WayPlace> = [PRODUCTION];

/**
 * Many places at once: Production's release failed, a Stage deploying, one on main behind by its
 * rule, and two branches' Stages.
 */
export const WAY_MANY_PLACES: ReadonlyArray<WayPlace> = [
  { ...STAGE, word: "Deploying", brief: "Building", tone: "info", moving: true },
  place({
    id: "demo",
    kind: "stage",
    name: "Customer demo",
    from: "main",
    word: "Behind main",
    brief: "Behind",
    tone: "warning",
  }),
  { ...PRODUCTION, word: "Release failed", brief: "Failed", tone: "danger" },
  place({
    id: "next",
    kind: "stage",
    name: "Next version",
    from: "next",
    word: "Deploy failed",
    brief: "Failed",
    tone: "danger",
  }),
  RELEASE_STAGE,
];

/** Production alone, released from outside Mate: no Stage, nothing to say of its version. */
export const WAY_OUTSIDE: ReadonlyArray<WayPlace> = [
  { ...PRODUCTION, word: "Outside Mate", brief: "Outside", tone: undefined },
];
