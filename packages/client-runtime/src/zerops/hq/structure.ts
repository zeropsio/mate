/**
 * HQ's structure as `GET /api/structure` answers it: the organization's applications and the Mates
 * it holds in no application — read through their shapes; what this build cannot read is none, and
 * never takes the structure beside it down. What the person may do with each is the client's own
 * verdict over their live Zerops roles, never read from here.
 *
 * Pure.
 *
 * @module hq/structure
 */
import type { MateLiveView } from "@t3tools/shared/hqMates";
import { HqApplicationModes } from "@t3tools/shared/hqModes";
import { HqNavigationEnvironments } from "@t3tools/shared/hqStream";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { HqAppContents, HqBirth, HqStructure } from "./client.ts";

const readEnvironments = Schema.decodeUnknownOption(HqNavigationEnvironments);
const readModes = Schema.decodeUnknownOption(HqApplicationModes);

type HqApp = HqStructure["apps"][number];
type HqUngrouped = HqStructure["ungrouped"];

/** Each Mate HQ relays to the reader, by its project: its presence, and its overview's sections. */
export type HqMates = ReadonlyMap<string, MateLiveView>;

const isApp = (value: unknown): value is HqApp =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { readonly id?: unknown }).id === "string" &&
  Array.isArray((value as { readonly projects?: unknown }).projects);

const isUngrouped = (value: unknown): value is HqUngrouped =>
  Array.isArray(value) &&
  value.every(
    (entry: unknown) =>
      typeof entry === "object" &&
      entry !== null &&
      typeof (entry as { readonly projectId?: unknown }).projectId === "string" &&
      typeof (entry as { readonly mate?: unknown }).mate === "object" &&
      (entry as { readonly mate?: unknown }).mate !== null,
  );

/** A birth intent as HQ sent it: one whose shape this build cannot read is none. */
const isBirth = (value: unknown): value is HqBirth =>
  typeof value === "object" &&
  value !== null &&
  typeof (value as { readonly id?: unknown }).id === "string" &&
  typeof (value as { readonly face?: unknown }).face === "string";

const isContents = (value: unknown): value is HqAppContents => {
  if (typeof value !== "object" || value === null) return false;
  const { empty, deletingProjectIds } = value as {
    readonly empty?: unknown;
    readonly deletingProjectIds?: unknown;
  };
  return (
    typeof empty === "boolean" &&
    Array.isArray(deletingProjectIds) &&
    deletingProjectIds.every((id: unknown) => typeof id === "string") &&
    (!empty || deletingProjectIds.length === 0)
  );
};

/**
 * An application as HQ sent it, its environments read through their shape or not known, and each
 * of its birth intents read through its own.
 */
function appOf(value: HqApp): HqApp {
  const {
    environments: sent,
    births: told,
    contents: held,
    draftMode: _draftMode,
    automaticSteps: _automaticSteps,
    newWorkStart: _newWorkStart,
    dropDeletesBranch: _dropDeletesBranch,
    ...app
  } = value as HqApp & {
    readonly environments?: unknown;
    readonly births?: unknown;
    readonly contents?: unknown;
  };
  const environments =
    sent === undefined ? undefined : Option.getOrUndefined(readEnvironments(sent));
  return {
    ...app,
    projects: app.projects,
    ...Option.getOrUndefined(readModes(value)),
    ...(environments === undefined ? {} : { environments }),
    ...(Array.isArray(told) ? { births: told.filter(isBirth) } : {}),
    ...(isContents(held) ? { contents: held } : {}),
  };
}

/**
 * The structure as HQ answers it (`GET /api/structure`, a snapshot): each part read through its
 * shape; none where its applications or its Mates in no application cannot be read.
 */
export function hqStructureOf(value: unknown): HqStructure | undefined {
  if (typeof value !== "object" || value === null) return undefined;
  const { apps, ungrouped } = value as { readonly apps?: unknown; readonly ungrouped?: unknown };
  if (!(Array.isArray(apps) && apps.every(isApp) && isUngrouped(ungrouped))) return undefined;
  return { ungrouped, apps: apps.map(appOf) };
}
