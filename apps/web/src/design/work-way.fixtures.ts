/**
 * The places the drawing of the way work goes hangs after main (`wayPlacesOf`), from place rows
 * as `placeRows` answers them: Production live, a Stage built from main, and one built from a
 * branch people push to, which is behind it.
 */
import type { PlaceRowRead } from "@t3tools/client-runtime/data/projections/place";

import { wayPlacesOf, type WayPlace } from "~/components/zerops/workWay/workWay.logic";

const row = (
  fields: Partial<PlaceRowRead> & Pick<PlaceRowRead, "id" | "kind" | "name">,
): PlaceRowRead => ({
  state: undefined,
  version: undefined,
  when: undefined,
  why: undefined,
  cause: undefined,
  raw: undefined,
  addresses: [],
  addressCount: 0,
  noAddress: undefined,
  unmarkedDoor: undefined,
  git: undefined,
  page: fields.id,
  projectId: fields.id,
  action: undefined,
  ...fields,
});

const PRODUCTION = row({
  id: "production",
  kind: "production",
  name: "Production",
  version: "v0.4.1",
  state: { word: "Live", tone: "success", moving: false },
});
const STAGE = row({
  id: "stage",
  kind: "stage",
  name: "Stage",
  state: { word: "Running", tone: "success", moving: false },
  source: { branch: "main", behind: false },
});
const RELEASE_STAGE = row({
  id: "release-stage",
  kind: "stage",
  name: "Release check",
  state: { word: "Running", tone: "success", moving: false },
  source: { branch: "release", behind: true },
});
const DEV = row({ id: "dev", kind: "dev", name: "Dev" });

/** Production live, Stage on main, and a Stage on the release branch, behind it. */
export const WAY_PLACES: ReadonlyArray<WayPlace> = wayPlacesOf([
  PRODUCTION,
  STAGE,
  RELEASE_STAGE,
  DEV,
]);

/** Production alone: no Stage yet. */
export const WAY_PRODUCTION_ONLY: ReadonlyArray<WayPlace> = wayPlacesOf([PRODUCTION, DEV]);

/**
 * Many places at once: Production's release failed, a Stage deploying, one on main behind by its
 * rule, and two branches' Stages.
 */
export const WAY_MANY_PLACES: ReadonlyArray<WayPlace> = wayPlacesOf([
  { ...PRODUCTION, state: { word: "Release failed", tone: "danger", moving: false } },
  { ...STAGE, state: { word: "Deploying", tone: "info", moving: true } },
  row({
    id: "demo",
    kind: "stage",
    name: "Customer demo",
    state: { word: "Running", tone: "success", moving: false },
    source: { branch: "main", behind: true },
  }),
  RELEASE_STAGE,
  row({
    id: "next",
    kind: "stage",
    name: "Next version",
    state: { word: "Deploy failed", tone: "danger", moving: false },
    source: { branch: "next", behind: false },
  }),
  DEV,
]);
