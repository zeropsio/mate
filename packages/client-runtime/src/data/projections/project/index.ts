/**
 * A project's door: the one module a surface imports for an answer about one project (an
 * application in HQ's words). Each export answers one question by the project's key and reads its
 * own inputs; what it is made of stays in this directory.
 *
 * @module data/projections/project
 */
import type { RepoListEntry, RepoRole } from "@t3tools/shared/hqChanges";

import type { HqOperation } from "../../../zerops/hq/client.ts";
import { PLACE_WORDS } from "../../../zerops/phaseWords.ts";
import { recipeTierServices } from "../../../zerops/recipeTier.ts";
import { buildZeropsServiceMap, serviceScaling } from "../../../zerops/serviceMap.ts";
import { environmentTitle } from "../../../zerops/work/placeLine.ts";
import type { HqAppDetailValue } from "../../families/hqAppDetail.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import type { HqAppKey } from "../hqAppDetail.ts";
import { appEnvironments } from "../appEnvironments.ts";
import { inventoryTopology } from "../inventoryTopology.ts";
import { mateRow, projectMates } from "../mate/index.ts";
import { platformAccess } from "../platformAccess.ts";
import { platformMembership } from "../platformCapabilities.ts";
import {
  servicesByPlace as setSideBySide,
  type PlaceTableColumn,
  type PlaceTableProject,
} from "./servicesByPlace.ts";
import { projectPlacesOf } from "./places.ts";
import { listOfProjects, type ProjectListRead } from "./projectList.ts";
import { offersOfProject, type ProjectOffersRead } from "./projectOffers.ts";
import { setupOfProject } from "./projectSetup.ts";
import { sitesOfApplication, type ProjectSitesRead } from "./projectSites.ts";
import { applicationFlow, type ApplicationFlowKey } from "../applicationFlow.ts";
import {
  releaseOfProject,
  failedReleases,
  offeredReleases,
  type ProjectReleaseRead,
} from "./projectRelease.ts";

export type { ProjectListRead, ProjectOffersRead, ProjectReleaseRead, ProjectSitesRead };
export type {
  SitesAnswer,
  SitesChange,
  SitesLine,
  SitesTag,
  SitesTone,
  SitesWork,
} from "./projectSites.ts";

/** Which applications the reader reaches and what each is called (`project.list`, `project.name`). */
export const projectList: Projection<string, ProjectListRead> = listOfProjects;
/** What the reader may do on this application's page (`project.offers`). */
export const projectOffers: Projection<HqAppKey, ProjectOffersRead> = offersOfProject;
/** The application's next release as HQ offers it, and its last failed one (`project.release`). */
export const projectRelease: Projection<HqAppKey, ProjectReleaseRead> = releaseOfProject;
/** The application's Stage, Production or deploy key setup HQ runs, or none (`project.setup`). */
export const projectSetup: Projection<HqAppKey, HqOperation | null> = setupOfProject;
/** Each application whose next release HQ offers the reader, with its change count. */
export const releaseOffers: Projection<
  string,
  ReadonlyArray<readonly [string, number]>
> = offeredReleases;
/** Each application whose last release to Production ended without landing, by that release's tag. */
export const releaseFailures: Projection<
  string,
  ReadonlyArray<readonly [string, string]>
> = failedReleases;

/** One place of a project: Dev, a Stage or the Production, each named as HQ names it. */
export type ProjectPlace =
  | { readonly kind: "dev" }
  | {
      readonly kind: "stage" | "production";
      /** HQ's environment id: the key every surface finds the place's line by. */
      readonly environmentId: string;
      readonly name: string;
    };

export interface ProjectPlacesRead {
  /** Whether HQ has told the application's environments; an unread project lists no place. */
  readonly read: "unread" | "answered";
  readonly places: ReadonlyArray<ProjectPlace>;
  /**
   * View `delivered`: where a merged change is delivered, in the same order: each Stage that
   * builds `main`, then Production. Dev is never one.
   */
  readonly delivered: ReadonlyArray<ProjectPlace>;
}

/** What a repository is to its project, as HQ states it (`setup`, `utility` or `project`). */
export type RepositoryRole = RepoRole;

export interface RepositoryReading extends RepoListEntry {
  /** `owner/name` of the GitHub repository it is mirrored to; `null` for none or another host. */
  readonly github: string | null;
}

/** A project's repositories, each view `undefined` until HQ said them. */
export interface ProjectRepositories {
  /** Every repository HQ holds, with the role HQ states. */
  readonly all: ReadonlyArray<RepositoryReading> | undefined;
  /** The ones a person works with: those HQ states are the project's code. */
  readonly shown: ReadonlyArray<RepositoryReading> | undefined;
  /** The `owner/name` of each GitHub repository the project mirrors to, once each. */
  readonly onGithub: ReadonlyArray<string> | undefined;
}

/** `owner/name` of a GitHub repository's address; null for any other host. */
function githubRepoOf(url: string): string | null {
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }
  if (parsed.hostname.toLowerCase() !== "github.com") return null;
  const [owner, name] = parsed.pathname
    .replace(/^\/+|\/+$/gu, "")
    .replace(/\.git$/u, "")
    .split("/");
  return owner === undefined || name === undefined || owner === "" || name === ""
    ? null
    : `${owner}/${name}`;
}

/** The project's records HQ said, by record key; one it did not say is absent. */
function recordsOf(read: ProjectionReads, { appId }: HqAppKey, records: ReadonlyArray<string>) {
  const held = new Map<string, HqAppDetailValue>();
  for (const record of records) {
    const fact = read.fact("hqAppDetail", `${appId}/${record}`);
    if (fact.kind === "known") held.set(record, fact.value);
  }
  return held;
}

const UNREAD: ProjectRepositories = { all: undefined, shown: undefined, onGithub: undefined };

/**
 * Facts: each repository HQ holds for the project, the role HQ states for it and its GitHub
 * mirror. Question: which repositories does this project have, and which of them does a person
 * work with? Demand: the project's `app-detail`.
 */
export const projectRepositories: Projection<HqAppKey, ProjectRepositories> = {
  name: "projectRepositories",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, key) => {
    const repos = recordsOf(read, key, ["repos"]).get("repos");
    if (repos?.kind !== "repos") return UNREAD;
    const all = repos.value.map((repo): RepositoryReading => ({
      ...repo,
      github: repo.remote == null ? null : githubRepoOf(repo.remote.url),
    }));
    const shown = all.filter((repo) => repo.role === "project");
    return {
      all,
      shown,
      onGithub: [...new Set(all.flatMap(({ github }) => (github === null ? [] : [github])))],
    };
  },
  equals: sameValue,
};

/**
 * `project.places` · navigation (HQ's environments of the application) · which places the project
 * has, in the one order work moves through them: Dev, then each Stage in HQ's order, then
 * Production (an outside production included). Unread until HQ has told the environments.
 */
export const projectPlaces: Projection<HqAppKey, ProjectPlacesRead> = {
  name: "projectPlaces",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: projectPlacesOf,
  equals: (left, right) =>
    left.read === right.read &&
    samePlaces(left.places, right.places) &&
    samePlaces(left.delivered, right.delivered),
};

function samePlaces(left: ReadonlyArray<ProjectPlace>, right: ReadonlyArray<ProjectPlace>) {
  return (
    left.length === right.length && left.every((place, index) => samePlace(place, right[index]))
  );
}

function samePlace(
  left: ProjectPlacesRead["places"][number],
  right: ProjectPlacesRead["places"][number] | undefined,
) {
  if (right === undefined || left.kind !== right.kind) return false;
  if (left.kind === "dev" || right.kind === "dev") return true;
  return left.environmentId === right.environmentId && left.name === right.name;
}

/** Where a column's 30 days' cost stands in the project's place totals (`placeTotals`). */
export type ServicesByPlaceCost =
  | { readonly kind: "dev" }
  | { readonly kind: "project"; readonly projectId: string };

/** What a place holds of a row: what it runs, a dash where it runs none, or not read yet. */
export type ServicesByPlaceCell =
  | { readonly kind: "runs"; readonly said: string }
  | { readonly kind: "lacks" }
  | { readonly kind: "reading" }
  | { readonly kind: "unknown" };

/** A column of Services by place: its title, why it runs nothing, and where its cost stands. */
export interface ServicesByPlaceColumn {
  readonly key: string;
  readonly title: string;
  /** Under the title: why a place runs nothing here. */
  readonly note: string | undefined;
  readonly cost: ServicesByPlaceCost | undefined;
}

/** A row of Services by place: a service by its hostname, or a Mate by its name. */
export interface ServicesByPlaceRow {
  readonly key: string;
  readonly title: string;
  readonly type: string | undefined;
  /** A Mate's row: its project, by which its own cost stands (`placeTotals.byMate`). */
  readonly mate: string | undefined;
  readonly cells: ReadonlyArray<ServicesByPlaceCell>;
}

/** What each place runs, side by side, one column per place and one row per service or Mate. */
export interface ServicesByPlace {
  readonly columns: ReadonlyArray<ServicesByPlaceColumn>;
  readonly rows: ReadonlyArray<ServicesByPlaceRow>;
}

/** One project of a place as Services by place reads it: its services, or why there are none. */
function placeTableProject(
  read: ProjectionReads,
  orgId: string,
  projectId: string,
): PlaceTableProject {
  const { viewer } = platformMembership.derive(read, orgId);
  const key = { orgId, projectId, viewer };
  const access = platformAccess.derive(read, key);
  if (access.kind === "denied" || access.kind === "deleted")
    return { projectId, services: "unknown" };
  const snapshot = inventoryTopology.derive(read, key);
  if (snapshot.view === undefined)
    return { projectId, services: snapshot.error === undefined ? "reading" : "unknown" };
  const rows = buildZeropsServiceMap(snapshot.view)?.groups.flatMap((group) => group.rows) ?? [];
  return {
    projectId,
    services: rows.map((row) => ({
      hostname: row.service.hostname,
      type: row.typeShort ?? row.typeLabel,
      computer: row.isControlPlane,
      scaling: serviceScaling(row.service),
    })),
  };
}

/**
 * Facts: each place's Zerops services and how each scales, the project's Mates and their
 * computers, the services its recipe declares. Question: what does each place of this project
 * run, side by side, and where does each place's and each Mate's cost stand? Unread until HQ told
 * the environments and the Mates; none where fewer than two places run something. Demand:
 * navigation, the project's `app-detail`, the organization's Zerops listing, and each place's use
 * while its band shows it.
 */
export const projectServicesByPlace: Projection<HqAppKey, ServicesByPlace | undefined> = {
  name: "projectServicesByPlace",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, key) => {
    const { environments } = appEnvironments.derive(read, key);
    const mates = projectMates.derive(read, { orgId: key.orgId, groupId: key.appId });
    if (environments === undefined || mates === undefined) return undefined;
    const records = recordsOf(read, key, ["recipe:stage", "recipe:production"]);
    const declared = (["recipe:production", "recipe:stage"] as const).flatMap((record) => {
      const tier = records.get(record);
      return tier?.kind === "recipe" && tier.value.state === "present"
        ? (recipeTierServices(tier.value.importYaml) ?? []).map(({ hostname }) => hostname)
        : [];
    });
    const mateIds = mates.flatMap(({ projectId }) => (projectId === null ? [] : [projectId]));
    const delivered = new Map<string, (typeof environments)[number]>(
      environments.map((environment) => [environment.id, environment]),
    );
    // The order is projectPlaces' answer; a place HQ delivers to outside Zerops has no environment
    // here and runs nothing.
    const columns = projectPlacesOf(read, key).places.flatMap((place): PlaceTableColumn[] => {
      if (place.kind === "dev")
        return mateIds.length === 0
          ? []
          : [
              {
                key: "dev",
                title: PLACE_WORDS.dev,
                projects: mateIds.map((projectId) => placeTableProject(read, key.orgId, projectId)),
                onZerops: true,
                cost: { kind: "dev" },
              },
            ];
      const environment = delivered.get(place.environmentId);
      const projectId =
        environment?.target.kind === "zerops" ? environment.target.projectId : undefined;
      return [
        {
          key: place.environmentId,
          title:
            environment === undefined
              ? environmentTitle(place.kind)
              : environmentTitle(environment.tier, environment.name),
          projects: projectId === undefined ? [] : [placeTableProject(read, key.orgId, projectId)],
          onZerops: projectId !== undefined,
          cost: projectId === undefined ? undefined : { kind: "project", projectId },
        },
      ];
    });
    return setSideBySide({
      application: [...new Set(declared)],
      columns,
      mates: mateIds.map((projectId) => ({
        projectId,
        name: mateRow.derive(read, { orgId: key.orgId, projectId }).name,
      })),
    });
  },
  equals: sameValue,
};

/**
 * `project.sites` · the application's places' lines (`placeLine`), its flow and the platform's
 * projects, the builds Zerops runs, HQ's Stage jobs and the operation HQ runs on it · the menu's
 * one tag for the project's places, and each place's standing a tab watches land; the menu's row
 * reads it and derives no tag of its own.
 */
export const projectSites: Projection<ApplicationFlowKey, ProjectSitesRead> = {
  name: "projectSites",
  keyOf: (key) => JSON.stringify(key),
  derive: sitesOfApplication,
  equals: sameValue,
  demand: (read, key) => applicationFlow.demand?.(read, key) ?? [],
};
