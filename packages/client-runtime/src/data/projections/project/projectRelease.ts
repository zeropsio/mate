/**
 * An application's next release as HQ's navigation offers it (`releaseOffer`): whether the reader
 * may release now, how many changes it carries, the release on its way and whether the last one
 * failed. The one home of
 * `project.release` on the web; the menu, the pill, the Work panel and the review read it.
 *
 * @module data/projections/project/projectRelease
 */
import type { HqReleaseRequest } from "@t3tools/shared/hqStream";

import type { DetailDemand } from "../../demand.ts";
import {
  hqAppReleasesScope,
  knownAppDeploys,
  knownStructure,
} from "../../families/hqNavigation.ts";
import { PROJECT_SERVICES } from "../../families/service.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { placeCreations, productionMoved, releasesNow, waitsForKey } from "../placeOperations.ts";
import { productionRollout, rolloutFailed } from "../place/productionRollout.ts";
import { linkKeys } from "../../model.ts";
import { serviceStands } from "../../../zerops/platformStatus.ts";
import { isRuntimeService } from "../../../zerops/topology.ts";
import { projectListingScope, projectServices } from "../services.ts";
import {
  firstReleaseByOthers,
  firstReleaseEmpty,
  firstReleaseRefusal,
  openGateHalves,
  releaseOfferWords,
} from "../../../zerops/appOffers.ts";
import { summarizeEnvironmentServices } from "../../../zerops/environmentSummary.ts";
import type { ReleaseCarried, ReleaseCommits } from "../../../zerops/carriedWords.ts";
import { RELEASE_FROM_ROOT } from "../../../zerops/release.ts";
import { serviceRun } from "../../../zerops/serviceRun.ts";

export interface ProjectReleaseRead {
  /** HQ said of the application's next release (its `releaseOffer` is present). */
  readonly known: boolean;
  /** HQ's gate lets the reader release now and no release is on its way. */
  readonly offered: boolean;
  /** HQ's gate is closed for the reader: the release is not theirs to make now. */
  readonly refused: boolean;
  /** It waits for Production's deploy key alone, which nobody's release can go without. */
  readonly keyless?: true;
  /** The reader may release here at all (HQ's `releaser`), whatever the next release waits for. */
  readonly mayRelease: boolean;
  /** HQ still reads what the next release carries (its gate's `pending`). */
  readonly reading: boolean;
  /** HQ's gate says the application has no production yet (`first-setup`): Put live makes it. */
  readonly firstProduction: boolean;
  /** HQ's Put live verdict lets the reader start it now (navigation's `putLive`). */
  readonly putLive: boolean;
  /** That verdict refuses the reader on authority alone: the first release is someone else's (`firstReleaseByOthers`). */
  readonly putLiveByOthers: boolean;
  /** Before Production, nothing is merged for the first release (HQ's `nothing_merged`). */
  readonly putLiveEmpty: boolean;
  /**
   * A merged change waits for a release, in a part Production runs or in one it leaves out
   * (`repos`), which `count` does not tell. An application's own setup is none: HQ's Put live
   * verdict lets the reader take it alone, with no work of anyone's waiting.
   */
  readonly merged: boolean;
  /** Why that verdict waits for more than a merge or who releases, in words (`firstReleaseRefusal`); `null` otherwise. */
  readonly putLiveSays: string | null;
  /** How many changes the next release carries (HQ's `summary.changeCount`). */
  readonly count: number;
  /** What a release HQ's gate opens carries where that is no change (HQ's `summary.total`). */
  readonly commits?: ReleaseCommits;
  /** The release on its way to production, by its tag. */
  readonly inFlight: string | null;
  /** The version HQ suggests the next release cuts. */
  readonly suggestion: string | null;
  /** The tag of Production's last release when it ended without landing, for every reader. */
  readonly failed: string | null;
  /** HQ cannot tell how that release ended. */
  readonly failedUnknown?: true;
  /**
   * HQ holds a release's rollout in Production, whatever its state (`productionRollout`): a
   * release reached it, so its first review is past.
   */
  readonly rolledOut: boolean;
  /**
   * HQ's gate in words (`releaseOfferWords`): why it is closed, or what an open one is read with:
   * where nobody can tell what Production has (`fromRoot`), a release taking all of main, then its `halves`; `null` otherwise.
   */
  readonly says: string | null;
  /**
   * HQ's open gate's words on each change it carries merged in only some of its repositories
   * (`openGateHalves`): "#5 merged in web, not in api"; `null` where it names none.
   */
  readonly halves: string | null;
  /**
   * Who may release now (HQ's `releasers`, Zerops user ids); `[]`: nobody; `null`: HQ names
   * nobody.
   */
  readonly releasers: ReadonlyArray<string> | null;
  /**
   * The maker of the Put live under way (HQ's `madeBy`), whose release it makes while it
   * makes production; `null` while none runs.
   */
  readonly putLiveBy: string | null;
  /**
   * HQ records no deploy of some Production part (its `fromRoot`) and Production runs a version HQ
   * did not put there, so nobody can tell what it already has. A Production that runs nothing yet
   * has nothing (`productionUntold`).
   */
  readonly fromRoot: boolean;
  /** Zerops does not list Production to the reader (HQ's `hiddenEnvironments`). */
  readonly hidden: boolean;
  /** Another organization has Production now (HQ's `production_elsewhere`): nothing is released to it. */
  readonly moved?: true;
  /** When each of `releasers` last released to Production (HQ's `releasedBy`). */
  readonly releasedBy?: ReadonlyArray<{ readonly id: string; readonly at: string }>;
  /** Who asked for this release, as HQ shows the reader (`HqReleaseRequest`); absent for none. */
  readonly requests?: ReadonlyArray<HqReleaseRequest>;
  /** The reader may not release and may ask for it (HQ's `mayRequest`). */
  readonly mayRequest?: true;
}

const UNREAD: ProjectReleaseRead = {
  known: false,
  offered: false,
  refused: false,
  mayRelease: false,
  reading: false,
  firstProduction: false,
  putLive: false,
  putLiveByOthers: false,
  putLiveEmpty: true,
  merged: false,
  putLiveSays: null,
  count: 0,
  inFlight: null,
  suggestion: null,
  failed: null,
  rolledOut: false,
  says: null,
  halves: null,
  releasers: null,
  putLiveBy: null,
  fromRoot: false,
  hidden: false,
};

/** A listing held through a reconnect can show the last versions but cannot confirm Live. */
export function runningRuntimes(read: ProjectionReads, orgId: string, projectId: string) {
  const key = { orgId, projectId };
  const scope = projectListingScope(read, key);
  const link = read.phase(linkKeys.zerops(orgId));
  if (
    (link !== "live" && link !== "baselining") ||
    read.phase(scope) !== "live" ||
    read.coverage(scope) !== "complete"
  )
    return undefined;
  const { services } = read.derived(projectServices, key);
  return services === undefined
    ? undefined
    : new Set(
        services.flatMap((service) =>
          isRuntimeService(service) && serviceStands(service.status) === "running"
            ? [service.id]
            : [],
        ),
      );
}

/** The application's Production in Zerops, by its project, with the services HQ's jobs brief says went live. */
function zeropsProduction(read: ProjectionReads, appId: string) {
  for (const environment of knownAppDeploys(read, appId)?.environments ?? [])
    if (environment.tier === "production" && environment.target.kind === "zerops")
      return {
        projectId: environment.target.projectId,
        services: "services" in environment ? (environment.services ?? []) : [],
      };
  return undefined;
}

/**
 * Whether Production runs a version HQ records no deploy of, so what it already has cannot be told.
 * Zerops says what each of its services runs: one that runs nothing has no change yet. While they
 * are read, nothing is claimed; where Production is no Zerops project, or Zerops does not answer
 * for it, HQ's word stands.
 */
function productionUntold(read: ProjectionReads, orgId: string, appId: string): boolean {
  const production = zeropsProduction(read, appId);
  if (production === undefined) return true;
  const { services, unavailableReason } = read.derived(projectServices, {
    orgId,
    projectId: production.projectId,
  });
  if (services === undefined) return unavailableReason !== undefined;
  const deploys = new Map(production.services.map((entry) => [entry.service, entry]));
  const own = new Set(
    summarizeEnvironmentServices(services).deployable.map(({ serviceId }) => serviceId),
  );
  return services.some(
    ({ id, name, activeAppVersion: active }) =>
      own.has(id) &&
      serviceRun({
        activeVersionId: active == null || active.source === "NONE" ? null : active.id,
        appVersionName: active?.name ?? undefined,
        deploy: deploys.get(name),
      }).kind === "untold",
  );
}

/** HQ offers the release from the root: whether Production is untold is Zerops' to say. */
const offeredFromRoot = (read: ProjectionReads, appId: string): boolean => {
  const offer = releasesNow(read, appId)?.releaseOffer;
  return offer?.gate.allow === true && offer.fromRoot;
};

function releaseOf(read: ProjectionReads, orgId: string, appId: string): ProjectReleaseRead {
  const app = read.fact("hqApp", appId);
  // Until HQ said of the application and its releases, or while it offers no release, nothing is
  // offered: `known` says which.
  if (app.kind !== "known") return UNREAD;
  const releases = releasesNow(read, appId);
  const rollout = read.derived(productionRollout, appId);
  const failed = rolloutFailed(rollout) ? (rollout?.tag ?? null) : null;
  const failedUnknown =
    rollout?.standing === "not_known" ? { failedUnknown: true as const } : undefined;
  const rolledOut = rollout !== undefined;
  const structure = knownStructure(read, appId);
  // Production's own creation (`application.places`); a Put live that runs: not stopped,
  // waiting on its maker, or ended at a review.
  const operation = placeCreations(structure, "production").at(-1)?.operation;
  const putLiveBy =
    operation?.kind === "put_live" &&
    operation.failure === undefined &&
    operation.needs === undefined
      ? (operation.madeBy ?? null)
      : null;
  const hidden =
    structure?.hiddenEnvironments?.some(
      ({ tier, elsewhere }) => tier === "production" && elsewhere !== true,
    ) ?? false;
  const offer = releases?.releaseOffer;
  if (offer == null)
    return failed === null && !rolledOut && putLiveBy === null && !hidden
      ? UNREAD
      : { ...UNREAD, failed, ...failedUnknown, rolledOut, putLiveBy, hidden };
  const halves = openGateHalves(offer);
  const fromRoot = offeredFromRoot(read, appId) && productionUntold(read, orgId, appId);
  return {
    known: true,
    offered: offer.gate.allow && offer.inFlight === null,
    refused: !offer.gate.allow,
    ...(waitsForKey(offer.gate) ? { keyless: true as const } : {}),
    mayRelease: offer.releaser.allow,
    reading: !offer.gate.allow && offer.gate.code === "pending",
    firstProduction: !offer.gate.allow && offer.gate.code === "first-setup",
    putLive: releases?.putLive?.allow === true,
    putLiveByOthers: firstReleaseByOthers(releases?.putLive),
    putLiveEmpty: firstReleaseEmpty(releases?.putLive, offer.summary.changeCount),
    putLiveSays: firstReleaseRefusal(releases?.putLive),
    merged: offer.summary.changeCount > 0 || offer.repos.some(({ changeCount }) => changeCount > 0),
    count: offer.summary.changeCount,
    ...(offer.gate.allow && offer.summary.changeCount === 0 && offer.summary.total > 0
      ? { commits: { count: offer.summary.total, atLeast: offer.summary.atLeast } }
      : {}),
    inFlight: offer.inFlight,
    suggestion: offer.suggestion,
    failed,
    ...failedUnknown,
    rolledOut,
    says: offer.gate.allow
      ? [fromRoot ? RELEASE_FROM_ROOT : undefined, halves]
          .filter((words) => words !== undefined)
          .join(" · ") || null
      : (releaseOfferWords(offer) ?? null),
    halves: halves ?? null,
    releasers: offer.releasers ?? null,
    putLiveBy,
    fromRoot,
    hidden,
    ...(productionMoved(read, appId) ? { moved: true as const } : {}),
    ...(offer.releasedBy === undefined ? {} : { releasedBy: offer.releasedBy }),
    ...(offer.requests === undefined || offer.requests.length === 0
      ? {}
      : { requests: offer.requests }),
    ...(offer.mayRequest === true ? { mayRequest: true as const } : {}),
  };
}

/**
 * Facts `project.release` · May the reader release this application now, what does it carry, and
 * did the last release fail?
 * · Demand: navigation (key: the organization and the application), and Production's services
 * while HQ counts the release from the root (`productionUntold`).
 */
export const releaseOfProject = {
  name: "projectRelease",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => releaseOf(read, orgId, appId),
  equals: sameValue,
  demand: (read, { appId }): ReadonlyArray<DetailDemand> => {
    const production = offeredFromRoot(read, appId) ? zeropsProduction(read, appId) : undefined;
    return production === undefined
      ? []
      : [{ family: "service", listing: PROJECT_SERVICES, ownerId: production.projectId }];
  },
  /** What a surface draws before an account or an organization is in view. */
} satisfies Projection<{ readonly orgId: string; readonly appId: string }, ProjectReleaseRead>;

const carriedOf = ({ count, commits }: ProjectReleaseRead): ReleaseCarried =>
  commits === undefined ? { count } : { count, commits };

/**
 * View: the organization's applications whose next release the reader may make now, each with
 * what it carries — offers, never waits on them. Demand: navigation (key: the organization).
 */
export const offeredReleases: Projection<
  string,
  ReadonlyArray<readonly [string, ReleaseCarried]>
> = {
  name: "releaseOffers",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    read.members(hqAppReleasesScope(orgId)).ids.flatMap((appId) => {
      const release = releaseOf(read, orgId, appId);
      return release.offered ? [[appId, carriedOf(release)] as const] : [];
    }),
  equals: sameValue,
};

/** A release that waits in an application, as the menu's release mark tells it. */
export interface ReleaseWaits extends ReleaseCarried {
  /** It waits for the application's first production, which Put live makes. */
  readonly first?: true;
}

/**
 * The release that waits in an application, or none: the next release the reader may make now,
 * and, before a first production, whatever HQ's Put live verdict lets the reader put live, a
 * waiting release like any other, once a change is merged (`merged`): the offer's count leaves out
 * changes outside production's setup (a part it lacks), and a new project's own setup is no work
 * that waits, though that verdict lets the reader put it live. Either
 * goes while one is on its way (a release, or the Put live that makes production). Beside a
 * production outside Mate it says nothing, by intent: HQ's gate names no first production there,
 * and a Put live that would replace that production is no release waiting.
 */
function releaseWaitsOf(release: ProjectReleaseRead): ReleaseWaits | undefined {
  if (release.offered) return carriedOf(release);
  return release.firstProduction && release.putLive && release.putLiveBy === null && release.merged
    ? { count: release.count, first: true }
    : undefined;
}

/**
 * View: the organization's applications whose release waits (`releaseWaitsOf`), each with what
 * waits — what the menu's release mark says. Demand: navigation (key: the organization).
 */
export const waitingReleases: Projection<string, ReadonlyArray<readonly [string, ReleaseWaits]>> = {
  name: "waitingReleases",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    read.members(hqAppReleasesScope(orgId)).ids.flatMap((appId) => {
      const waits = releaseWaitsOf(releaseOf(read, orgId, appId));
      return waits === undefined ? [] : [[appId, waits] as const];
    }),
  equals: sameValue,
};

/**
 * View: the organization's applications whose last release to Production ended without landing,
 * each with that release's tag (`project.release` `failed`), for every reader. Demand: navigation
 * (key: the organization).
 */
export const failedReleases: Projection<string, ReadonlyArray<readonly [string, string]>> = {
  name: "failedReleases",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    read.members(hqAppReleasesScope(orgId)).ids.flatMap((appId) => {
      const { failed } = releaseOf(read, orgId, appId);
      return failed === null ? [] : [[appId, failed] as const];
    }),
  equals: sameValue,
};
