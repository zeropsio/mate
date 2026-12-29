/**
 * A project's door: the one module a surface imports for an answer about one project (an
 * application in HQ's words). Each export answers one question by the project's key and reads its
 * own inputs; what it is made of stays in this directory.
 *
 * @module data/projections/project
 */
import type { RepoListEntry, RepoRole } from "@t3tools/shared/hqChanges";
import type { HqAppRepositories } from "@t3tools/shared/hqStream";
import { HQ_REMOTE_WRITE_VERB, hqOffer } from "@t3tools/shared/hqOffers";
import type { HqSourceHealth } from "@t3tools/shared/hqIntake";
import type { HqBoardCard } from "@t3tools/shared/hqStream";
import type { DesignSummary } from "@t3tools/contracts";

import type { HqOperation } from "../../../zerops/hq/client.ts";
import { repoRelationship } from "../../../zerops/repoState.ts";
import type { HqAppDetailValue } from "../../families/hqAppDetail.ts";
import { hqAppBoardScope, knownAppBoard } from "../../families/hqNavigation.ts";
import { designsOfProject } from "./projectDesigns.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import type { DetailDemand } from "../../demand.ts";
import { historyIn, type BoardHistoryChange, type BoardHistoryRelease } from "./boardHistory.ts";
import type { HqAppKey } from "../hqAppDetail.ts";
import { projectPlacesOf } from "./places.ts";
import { repositoriesOfOrganization } from "./organizationRepositories.ts";
import { listOfProjects, type ProjectListRead } from "./projectList.ts";
import { offersOfProject, type ProjectOffersRead } from "./projectOffers.ts";
import { readAheadOfProject, type ProjectPageKey } from "./projectPageAhead.ts";
import { projectsGrantsSeen, type ProjectGrantsRead, type ProjectsKey } from "../projectGrants.ts";
import { newProjectOfOrganization, type NewProjectRead } from "./newProject.ts";
import { setupOfProject } from "./projectSetup.ts";
import { productionOfProject } from "./projectProduction.ts";
import { pressProgress, type PressProgress } from "./pressProgress.ts";
import { repositoryLinesOf, type RepositoryLinesRead } from "./repositoryLines.ts";
import { intakeDownOfProject } from "./projectIntakeDown.ts";
import { discordDownOfProject } from "./projectDiscordDown.ts";
import { sitesOfApplication, type ProjectSitesRead } from "./projectSites.ts";
import {
  changeHeldRead,
  type ChangeHeldPress,
  stagesBeingCreatedOf,
  type StageBeingCreated,
  stagesBeingRemovedOf,
} from "./stagesBeingRemoved.ts";
import { applicationFlow, type ApplicationFlowKey } from "../applicationFlow.ts";
import type { MergedGateState } from "../../../zerops/work/mergedGate.ts";
import type { ReleaseCarried } from "../../../zerops/carriedWords.ts";
import type { AppProduction } from "../../../zerops/phaseWords.ts";
import { gateOfMerged } from "./mergedGate.ts";
import {
  releaseOfProject,
  failedReleases,
  offeredReleases,
  waitingReleases,
  type ProjectReleaseRead,
  type ReleaseWaits,
} from "./projectRelease.ts";

export type {
  NewProjectRead,
  ProjectListRead,
  ProjectOffersRead,
  ProjectReleaseRead,
  ProjectSitesRead,
  ReleaseWaits,
};
export type {
  ProjectAccessFacts,
  ProjectAccessPresses,
  ProjectAccessRead,
} from "./projectAccess.ts";
export type {
  RepositoryFix,
  RepositoryLine,
  RepositoryLineParts,
  RepositoryLinesRead,
  RepositoryTone,
} from "./repositoryLines.ts";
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
/** Every application's repositories, as HQ last listed them all at once. */
export interface OrganizationRepositoriesRead {
  /** By application; one is absent while HQ has not said it, or shows this person none of it. */
  readonly apps: Readonly<Record<string, HqAppRepositories["repos"]>>;
  /** HQ answered the whole list: an application absent from it is not this person's to see. */
  readonly complete: boolean;
  /** Why the list could not be read last, in HQ's words; null once HQ says it again. */
  readonly failure: string | null;
}

/** Every application's repositories in brief, for the page that lists them all. */
export const organizationRepositories: Projection<string, OrganizationRepositoriesRead> =
  repositoriesOfOrganization;
/** What the reader may do on this application's page (`project.offers`). */
export const projectOffers: Projection<HqAppKey, ProjectOffersRead> = offersOfProject;

/** The application's projects, with what its own page draws of them from Zerops held (`project.page`). */
export const projectPageAhead: Projection<
  ProjectPageKey,
  ReadonlyArray<string>
> = readAheadOfProject;

/** Everybody's grants on some projects, for a line that says how many reach them (`project.people`). */
export const projectPeopleGrants: Projection<
  ProjectsKey,
  Readonly<Record<string, ProjectGrantsRead>>
> = projectsGrantsSeen;

/** May the reader make a project in the organization, by its id (`project.create`). */
export const newProject: Projection<string, NewProjectRead> = newProjectOfOrganization;
/** The application's next release as HQ offers it, and its last failed one (`project.release`). */
export const projectRelease: Projection<HqAppKey, ProjectReleaseRead> = releaseOfProject;
/** The application's Merged gate: its one state on the way to Production (`mergedGateOf`). */
export const mergedGate: Projection<HqAppKey, MergedGateState> = gateOfMerged;
/**
 * The application's Production as its environments say it, which says where a merged setup change
 * goes (`appProductionOf`); unknown until they are told.
 */
export const projectProduction: Projection<HqAppKey, AppProduction | undefined> =
  productionOfProject;
/** The application's Stage, Production or deploy key setup HQ runs, or none (`project.setup`). */
/** A repository press's stage (`repositoryPress`). */
export type RepositoryPressRead = PressProgress;

/** Where a press on one of the project's repositories stands: sending, refused, applied or unconfirmed. */
export const repositoryPress: Projection<
  { readonly requestId: string; readonly orgId: string },
  RepositoryPressRead
> = pressProgress;

export const projectSetup: Projection<HqAppKey, ReadonlyArray<HqOperation>> = setupOfProject;
/** A down task source: since the attempt that took it down, and why, where HQ names it. */
export interface SourceDown {
  readonly since: string;
  readonly cause: HqSourceHealth["cause"];
}
/** Whether its GitHub issue source is down, since when and why (`project.intakeDown`). */
export const projectIntakeDown: Projection<HqAppKey, SourceDown | null> = intakeDownOfProject;
/** Whether its Discord channel is down, since when and why (`project.discordDown`). */
export const projectDiscordDown: Projection<HqAppKey, SourceDown | null> = discordDownOfProject;
/** Each application whose next release HQ offers the reader, with what it carries. */
export const releaseOffers: Projection<
  string,
  ReadonlyArray<readonly [string, ReleaseCarried]>
> = offeredReleases;
/** Each application whose release waits, its first production's included, with what waits. */
export const releaseWaits: Projection<
  string,
  ReadonlyArray<readonly [string, ReleaseWaits]>
> = waitingReleases;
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
      github: repoRelationship(repo).connectedGithub,
    }));
    const shown = all.filter((repo) => repo.role === "project");
    return {
      all,
      shown,
      onGithub: [...new Set(all.flatMap(({ github }) => (github === null ? [] : [github])))],
    };
  },
  equals: sameValue,
  demand: (_read, { appId }) => [{ family: "hqAppDetail", ownerId: appId }],
};

/**
 * `project.repositoryLines` · HQ's repositories of the project and its remotes offer · each
 * repository's line, problems first, and the line all share (`repositoryLinesOf`). `now` is the
 * reader's clock, read where a token's expiry or a push's age is said.
 */
export const repositoryLines: Projection<
  { readonly orgId: string; readonly appId: string; readonly now: number },
  RepositoryLinesRead
> = {
  name: "repositoryLines",
  keyOf: ({ orgId, appId, now }) => `${orgId}/${appId}/${now}`,
  derive: (read, { orgId, appId, now }) =>
    repositoryLinesOf(read.derived(projectRepositories, { orgId, appId }).shown, {
      now,
      apps: null,
      orgName: undefined,
      offered:
        hqOffer(read.derived(offersOfProject, { orgId, appId }).app, HQ_REMOTE_WRITE_VERB).kind ===
        "allowed",
    }),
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

/** The application's Stages HQ removes now, by HQ environment id, with when HQ accepted each. */
export const stagesBeingRemoved: Projection<
  { readonly orgId: string; readonly appId: string },
  Readonly<Record<string, number | null>>
> = {
  name: "stagesBeingRemoved",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: stagesBeingRemovedOf,
  equals: sameValue,
};

/**
 * What a destructive or app-wide press says while another change holds it, before anything is
 * typed (`changeHeldRead`); `null` where nothing holds it.
 */
/**
 * Each Stage being created that no Stage row carries yet, by application id
 * (`stagesBeingCreatedOf`): its own new line on its project's card.
 */
export const stagesBeingCreated: Projection<
  string,
  Readonly<Record<string, ReadonlyArray<StageBeingCreated>>>
> = {
  name: "stagesBeingCreated",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => stagesBeingCreatedOf(read, orgId),
  equals: sameValue,
};

export const changeHeld: Projection<
  { readonly orgId: string; readonly appId: string; readonly press: ChangeHeldPress },
  string | null
> = {
  name: "changeHeld",
  keyOf: ({ orgId, appId, press }) =>
    `${orgId}/${appId}/${press.act}/${"environmentId" in press ? press.environmentId : ""}`,
  derive: (read, key) => changeHeldRead(read, key) ?? null,
  equals: sameValue,
};

/**
 * Facts: the project's Board revision. Question: has any of its tasks ever moved? `false`: HQ holds
 * no task of it to read; `null`: navigation has not said yet; `true` too where navigation ended
 * without saying, since only the Board itself can answer then. Demand: navigation.
 */
export const projectTasksMoved: Projection<
  { readonly orgId: string; readonly appId: string },
  boolean | null
> = {
  name: "projectTasksMoved",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => {
    const board = knownAppBoard(read, appId);
    if (board !== undefined) return (board.boardRevision ?? 0) > 0;
    const scope = hqAppBoardScope(orgId);
    return read.coverage(scope) === "complete" || read.phase(scope) === "refused" ? true : null;
  },
  equals: Object.is,
};

/**
 * One design touched last: as the list of designs shows it (`summary`), and the commit its first
 * page is read at when no picture of it is kept (`sha`).
 */
export interface ProjectDesign {
  readonly summary: DesignSummary;
  /** The commit HQ read it at: its folder is read there, and its kept picture named by it. */
  readonly sha: string;
}

/** A project's designs: how many it holds, and at most five touched last, HQ's order. */
export interface ProjectDesignsRead {
  readonly count: number;
  readonly recent: ReadonlyArray<ProjectDesign>;
}

/**
 * Facts: the project's designs as HQ keeps them from their saves (`designs:<appId>`). Question:
 * which of its designs were touched last, at most five in HQ's order, and how many it holds?
 * `undefined` while HQ has not said; `{ count: 0 }` is none. Demand: navigation.
 */
export const projectDesigns: Projection<
  { readonly orgId: string; readonly appId: string },
  ProjectDesignsRead | undefined
> = {
  name: "projectDesigns",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { appId }) => designsOfProject(read, appId),
  equals: sameValue,
};

/** What a project's card shows of its Board. */
export type ProjectBoardCard = HqBoardCard;

/**
 * Facts: the project's Board card. Question: what does its card show of its Board? `null`:
 * navigation says none (not said yet, or an HQ that sends no card). Demand: navigation.
 */
export const projectBoardCard: Projection<
  { readonly orgId: string; readonly appId: string },
  ProjectBoardCard | null
> = {
  name: "projectBoardCard",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { appId }) => knownAppBoard(read, appId)?.card ?? null,
  equals: sameValue,
};

export interface BoardHistoryKey {
  readonly orgId: string;
  readonly appId: string;
  /** How many pages of live work the reader asked for: 1 as the Board opens. */
  readonly livePages: number;
  /** The release whose live work Live holds; `null`: none picked. */
  readonly since: string | null;
  /** How many pages of releases older than the detail's the reader asked for. */
  readonly releasePages: number;
}

export interface BoardHistory {
  /** The live changes the pages read, each once, in the pages' order (latest merge first). */
  readonly changes: ReadonlyArray<BoardHistoryChange>;
  /** HQ's count of the live changes and, by release tag, of what each brought; until read, none. */
  readonly live?: { readonly count: number; readonly brought: Readonly<Record<string, number>> };
  /**
   * How many live changes HQ holds that neither the detail nor a page read here holds; unknown
   * while the first page of live work is asked and not answered, `0` where it failed.
   */
  readonly unread: number | undefined;
  /**
   * How many changes the pages carry that this build could not read whole, beyond those its detail
   * already counts (`unreadChanges`); absent for none.
   */
  readonly unreadable?: number;
  /** Another page of live work follows the last one read. */
  readonly liveMore: boolean;
  /** The releases older than the detail's that the pages read, newest first. */
  readonly releases: ReadonlyArray<BoardHistoryRelease>;
  /** Older releases may follow: another page reads them. */
  readonly releasesMore: boolean;
}

/**
 * What a project's Board holds of its history beyond its detail (`boardHistoryOf`): its live work a
 * page at a time, every page of a picked release's, and its releases older than the detail's.
 */
export const projectBoardHistory: Projection<BoardHistoryKey, BoardHistory> = {
  name: "projectBoardHistory",
  keyOf: (key) => JSON.stringify(key),
  derive: (read, key) => historyIn(read, key).history,
  equals: sameValue,
  demand: (read, key): ReadonlyArray<DetailDemand> =>
    historyIn(read, key).owners.map((ownerId) => ({ family: "hqLiveWork", ownerId })),
};
