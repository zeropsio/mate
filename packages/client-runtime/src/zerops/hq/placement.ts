/**
 * Where the organization's HQ places each project (ADR 0002): its application, its kind — a Mate,
 * a stage, the production — and a Mate's face. HQ is the structure's only writer; the client reads
 * it from HQ's stream and joins it onto the projects it reads from Zerops (`ZeropsProject.hq`),
 * where they enter the screen. A Mate HQ holds in no application is placed by its record alone; a
 * project HQ does not place at all is in no application, and no Mate's face is known for it. A
 * Mate's recorded name comes with its HQ placement.
 *
 * Pure: no network (rule R1).
 *
 * @module hq/placement
 */
import { HQ_OFFER_SET_UP_MATE, type HqOfferState, hqOffer } from "@t3tools/shared/hqOffers";
import { type ZeropsMateFace, readMateFace } from "@t3tools/shared/mateFaces";
import type { OverviewLogins } from "@t3tools/shared/mateLink";
import type { RoleProjectKind } from "@t3tools/shared/zeropsRoles";

import type { CandidateRow } from "../projections/candidates.ts";
import type { ZeropsProject } from "../api/project.ts";

import type { Known } from "../knowledge/known.ts";
import { keptFor } from "../keptFor.ts";
import type { HqMate, HqOperation, HqStructure } from "./client.ts";

/** Mate placement readers use app projects/births, independently of environment targets. */
type MatePlacementStructure = Pick<HqStructure, "ungrouped" | "placeable"> & {
  readonly apps: ReadonlyArray<Omit<HqStructure["apps"][number], "environments">>;
};

export type HqPlacement = {
  /** The Mate's name as HQ records it, including its application prefix where it has one. */
  readonly mateName?: string | undefined;
} & (
  | {
      readonly appId: string;
      readonly appName: string;
      readonly kind: RoleProjectKind | "plain" | "unknown";
      /** A Mate's face as HQ records it (`readMateFace`). */
      readonly mate: HqMate | null | undefined;
      /** The operation HQ runs on the project (`HqOperation`), as its navigation shows it. */
      readonly operation?: HqOperation;
      /** HQ offers the reader Set up Mate on it (a project's `offers`). */
      readonly setUpOffered?: true;
    }
  /** A Mate HQ holds in no application (`HqStructure.ungrouped`). */
  | {
      readonly appId: null;
      readonly appName: null;
      readonly kind: "mate";
      readonly mate: HqMate;
      readonly operation?: HqOperation;
      readonly setUpOffered?: true;
    }
);

/** HQ facts joined by project id: where HQ places each project. */
export type HqPlacements = ReadonlyMap<string, HqPlacement>;

/** Every project role this build reads; plain Git placement carries no role. */
const PROJECT_KINDS: Readonly<Record<RoleProjectKind, true>> = {
  mate: true,
  devstage: true,
  stage: true,
  production: true,
};

/** Whether HQ's `kind` is one this build reads. */
export const isRoleProjectKind = (kind: string): kind is RoleProjectKind =>
  Object.hasOwn(PROJECT_KINDS, kind);

/**
 * Each project HQ places — in an application or as a Mate in none — by its id; a kind this build
 * does not know places nothing. An open birth or a setup press places nothing: each is the menu's
 * member (`menuTree`), never a placement. Each Mate's record carries its logins as HQ's overview
 * of it says them (`logins`, by project), where HQ holds one for the reader.
 */
export function placementsOf(
  structure: MatePlacementStructure,
  logins: ReadonlyMap<string, OverviewLogins> = new Map(),
  readyAgents: ReadonlyMap<string, boolean> = new Map(),
): HqPlacements {
  const withLogins = (projectId: string, mate: HqMate): HqMate => {
    const told = logins.get(projectId);
    const ready = readyAgents.get(projectId);
    return told === undefined && ready === undefined
      ? mate
      : {
          ...mate,
          ...(told === undefined ? {} : { logins: told }),
          ...(ready === undefined ? {} : { runsWithoutSignIn: ready }),
        };
  };
  const placements = new Map<string, HqPlacement>();
  for (const app of structure.apps) {
    for (const project of app.projects) {
      const { kind } = project;
      if (!isRoleProjectKind(kind) && kind !== "plain" && kind !== "unknown") continue;
      placements.set(project.projectId, {
        appId: app.id,
        appName: app.name,
        kind,
        mate: project.mate == null ? project.mate : withLogins(project.projectId, project.mate),
        ...(project.mate != null && project.name !== undefined ? { mateName: project.name } : {}),
        ...(project.operation === undefined ? {} : { operation: project.operation }),
        ...(project.offers?.includes(HQ_OFFER_SET_UP_MATE) === true
          ? { setUpOffered: true as const }
          : {}),
      });
    }
  }
  for (const { projectId, mate, name, operation, offers } of structure.ungrouped) {
    placements.set(projectId, {
      appId: null,
      appName: null,
      kind: "mate",
      mate: withLogins(projectId, mate),
      ...(name === undefined ? {} : { mateName: name }),
      ...(operation === undefined ? {} : { operation }),
      ...(offers?.includes(HQ_OFFER_SET_UP_MATE) === true ? { setUpOffered: true as const } : {}),
    });
  }
  return placements;
}

/** What HQ holds a project as, from where it places it: `none` where it places it nowhere. */
export function heldOf(project: {
  readonly hq?: HqPlacement | undefined;
}): RoleProjectKind | "plain" | "none" | "unknown" {
  const placed = project.hq;
  if (placed === undefined) return "none";
  return placed.appId === null ? "mate" : placed.kind;
}

/**
 * The project with where HQ places it now: a project it does not place carries no placement — one
 * it placed before and no longer does loses its. The same object where nothing changes.
 */
function placeProject<P extends { readonly id: string; readonly hq?: HqPlacement }>(
  project: P,
  placements: HqPlacements,
): P {
  const placement = placements.get(project.id);
  if (project.hq === placement) return project;
  const { hq: _placement, ...rest } = project;
  return { ...rest, ...(placement === undefined ? {} : { hq: placement }) } as P;
}

/** The projects, each with where HQ places it now (`placeProject`). */
export function placeProjects<P extends { readonly id: string; readonly hq?: HqPlacement }>(
  projects: ReadonlyArray<P>,
  placements: HqPlacements,
): ReadonlyArray<P> {
  return projects.map((project) => placeProject(project, placements));
}

/**
 * A listing's rows, each with its project where HQ places it now (`placeProject`): the same listing
 * where it holds no rows, and the same row where its project's place did not change.
 */
export function placeListing<
  R extends {
    readonly project: { readonly id: string; readonly hq?: HqPlacement };
  },
>(listing: Known<ReadonlyArray<R>>, placements: HqPlacements): Known<ReadonlyArray<R>> {
  if (listing.state !== "known") return listing;
  return {
    ...listing,
    value: listing.value.map((row) => {
      const project = placeProject(row.project, placements);
      return project === row.project ? row : { ...row, project };
    }),
  };
}

/**
 * Where a Mate born under intent `birthId` goes, and with which face (`HqBirth`): its application
 * and its face, while HQ holds the intent open — none once its attach closed it, or where HQ's
 * structure is not known.
 */
export function birthIntentOf(
  structure: {
    readonly apps: ReadonlyArray<Pick<HqStructure["apps"][number], "id" | "births">>;
  } | null,
  birthId: string,
): { readonly appId: string; readonly face: string } | undefined {
  for (const app of structure?.apps ?? []) {
    const birth = app.births?.find((entry) => entry.id === birthId);
    if (birth !== undefined) return { appId: app.id, face: birth.face };
  }
  return undefined;
}

/**
 * The face picked for a Mate at its birth, by the project its open birth intent names: what it
 * wears until its attach records the face (a reload, or another browser, has no press to ask).
 * None where its birth recorded no face, or where HQ's structure is not known.
 */
export function birthFaceOf(
  structure: MatePlacementStructure | null,
  projectId: string,
): ZeropsMateFace | undefined {
  for (const app of structure?.apps ?? []) {
    const birth = app.births?.find((entry) => entry.projectId === projectId);
    if (birth === undefined) continue;
    const face = readMateFace(birth.face);
    return face?.tint === undefined || face.shape === undefined
      ? undefined
      : { tint: face.tint, shape: face.shape };
  }
  return undefined;
}

/**
 * The menu's rows HQ places, each enriched with the platform's facts by project id: a project HQ
 * places that no inventory row or store fact names yet is drawn by HQ's name for it, its presence
 * unknown. One its person's own read proved deleted (`gone`) is drawn gone on Zerops, HQ still
 * holding it (`projectGone`), never dropped as if HQ had let it go.
 */
export function placedMenuRows(input: {
  readonly organizationId: string;
  /** Where HQ places each project (`placementsOf`). */
  readonly placements: HqPlacements;
  /** HQ's name for each project it places. */
  readonly names: ReadonlyMap<string, string | undefined>;
  readonly projects: ReadonlyArray<ZeropsProject>;
  readonly candidates: ReadonlyArray<CandidateRow>;
  readonly gone: ReadonlySet<string>;
}): ReadonlyArray<CandidateRow> {
  const projects = new Map(input.projects.map((project) => [project.id, project]));
  const candidates = new Map<string, CandidateRow>();
  for (const row of input.candidates) {
    if (!candidates.has(row.project.id) || row.group === "connected")
      candidates.set(row.project.id, row);
  }
  return [...input.placements].flatMap(([id, placement]): ReadonlyArray<CandidateRow> => {
    const gone = input.gone.has(id);
    // A gone project's last row is no longer what it is: none of its container is carried on.
    const row = gone ? undefined : candidates.get(id);
    const project = projects.get(id) ??
      row?.project ?? {
        id,
        name: input.names.get(id) ?? id,
        status: { unknown: "UNKNOWN" },
        clientId: input.organizationId,
      };
    return [
      {
        ...(row ??
          (gone
            ? { key: id, group: "unavailable", presence: "known", projectGone: true }
            : { key: id, group: "unavailable", presence: "unknown" })),
        project: { ...project, hq: placement },
      },
    ];
  });
}

/** HQ's name for each project its structure places. */
export function placedNames(
  structure: MatePlacementStructure,
): ReadonlyMap<string, string | undefined> {
  return new Map([
    ...structure.apps.flatMap((app) =>
      app.projects.map((project) => [project.projectId, project.name] as const),
    ),
    ...structure.ungrouped.map((project) => [project.projectId, project.name] as const),
  ]);
}

/**
 * What the reader of a project is offered (`can`, `@t3tools/shared/hqOffers`), decided from their
 * live Zerops roles: of a Mate it holds, its record and leaving its application; of a project it holds nowhere, writing its Mate's record. HQ decides the write
 * again at the press.
 * Whether the Mate opens for the reader is no offer: it is HQ's `person.entry`
 * (`mateEntryVisibility`).
 */
export type HqMateOfferStates =
  | {
      readonly held: true;
      readonly edit: HqOfferState;
      readonly detach: HqOfferState;
      readonly setUp: HqOfferState;
    }
  | { readonly held: false; readonly createRecord: HqOfferState };

/** Each Mate the structure holds, by its project: in no application first, then in the first that does. */
const matesOf = keptFor((structure: MatePlacementStructure) => {
  const mates = new Map<
    string,
    | MatePlacementStructure["ungrouped"][number]
    | MatePlacementStructure["apps"][number]["projects"][number]
  >();
  for (const mate of [
    ...structure.ungrouped,
    ...structure.apps.flatMap((app) => app.projects.filter((project) => project.mate != null)),
  ])
    if (!mates.has(mate.projectId)) mates.set(mate.projectId, mate);
  return mates;
});

export function hqMateOffers(
  structure: MatePlacementStructure,
  projectId: string,
): HqMateOfferStates {
  const mate = matesOf(structure).get(projectId);
  if (mate === undefined) {
    return {
      held: false,
      createRecord: hqOffer(structure.placeable?.[projectId], "create_mate_record"),
    };
  }
  return {
    held: true,
    edit: hqOffer(mate.can, "edit_mate_record"),
    detach: hqOffer(mate.can, "detach"),
    setUp: hqOffer(mate.can, "set_up"),
  };
}
