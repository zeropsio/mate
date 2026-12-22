/**
 * An application's next release as HQ's navigation offers it (`releaseOffer`): whether the reader
 * may release now, how many changes it carries, the release on its way and whether the last one
 * failed. The one home of
 * `project.release` on the web; the menu, the pill, the Work panel and the review read it.
 *
 * @module data/projections/project/projectRelease
 */
import type { HqReleaseRequest } from "@t3tools/shared/hqStream";

import {
  hqAppReleasesScope,
  knownAppReleases,
  knownStructure,
} from "../../families/hqNavigation.ts";
import type { Projection, ProjectionReads } from "../../store.ts";
import { sameValue } from "../equal.ts";
import { placeCreations } from "../placeOperations.ts";
import { productionRollout, rolloutFailed } from "../place/productionRollout.ts";
import {
  firstReleaseByOthers,
  firstReleaseEmpty,
  firstReleaseRefusal,
  openGateHalves,
  releaseOfferWords,
} from "../../../zerops/appOffers.ts";
import { RELEASE_FROM_ROOT } from "../../../zerops/release.ts";

export interface ProjectReleaseRead {
  /** HQ said of the application's next release (its `releaseOffer` is present). */
  readonly known: boolean;
  /** HQ's gate lets the reader release now and no release is on its way. */
  readonly offered: boolean;
  /** HQ's gate is closed for the reader: the release is not theirs to make now. */
  readonly refused: boolean;
  /** HQ's gate says the application has no production yet (`first-setup`): Put it live makes it. */
  readonly firstProduction: boolean;
  /** HQ's Put it live verdict lets the reader start it now (navigation's `putLive`). */
  readonly putLive: boolean;
  /** That verdict refuses the reader on authority alone: the first release is someone else's (`firstReleaseByOthers`). */
  readonly putLiveByOthers: boolean;
  /** Before Production, nothing is merged for the first release (HQ's `nothing_merged`). */
  readonly putLiveEmpty: boolean;
  /** Why that verdict waits for more than a merge or who releases, in words (`firstReleaseRefusal`); `null` otherwise. */
  readonly putLiveSays: string | null;
  /** How many changes the next release carries (HQ's `summary.changeCount`). */
  readonly count: number;
  /** The release on its way to production, by its tag. */
  readonly inFlight: string | null;
  /** The version HQ suggests the next release cuts. */
  readonly suggestion: string | null;
  /** The tag of Production's last release when it ended without landing, for every reader. */
  readonly failed: string | null;
  /**
   * HQ holds a release's rollout in Production, whatever its state (`productionRollout`): a
   * release reached it, so its first review is past.
   */
  readonly rolledOut: boolean;
  /**
   * HQ's gate in words (`releaseOfferWords`): why it is closed, or what an open one is read with:
   * where HQ counts from the root, a release taking all of main, then its `halves`; `null` otherwise.
   */
  readonly says: string | null;
  /**
   * HQ's open gate's words on each change it carries merged in only some of its repositories
   * (`openGateHalves`): "#5 merged in web, not in api"; `null` where it names none.
   */
  readonly halves: string | null;
  /**
   * Who may release now where the application limits who merges and releases (HQ's `releasers`,
   * Zerops user ids); `[]`: nobody; `null`: HQ names nobody, as no limit holds.
   */
  readonly releasers: ReadonlyArray<string> | null;
  /**
   * The maker of the Put it live under way (HQ's `madeBy`), whose release it makes while it
   * makes production; `null` while none runs.
   */
  readonly putLiveBy: string | null;
  /** HQ records nothing some Production part runs, so nobody can tell what it already has (`fromRoot`). */
  readonly fromRoot: boolean;
  /** Zerops does not list Production to the reader (HQ's `hiddenEnvironments`). */
  readonly hidden: boolean;
  /** Who asked for this release, as HQ shows the reader (`HqReleaseRequest`); absent for none. */
  readonly requests?: ReadonlyArray<HqReleaseRequest>;
  /** The reader may not release and may ask for it (HQ's `mayRequest`). */
  readonly mayRequest?: true;
}

const UNREAD: ProjectReleaseRead = {
  known: false,
  offered: false,
  refused: false,
  firstProduction: false,
  putLive: false,
  putLiveByOthers: false,
  putLiveEmpty: true,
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

function releaseOf(read: ProjectionReads, appId: string): ProjectReleaseRead {
  const app = read.fact("hqApp", appId);
  // Until HQ said of the application and its releases, or while it offers no release, nothing is
  // offered: `known` says which.
  if (app.kind !== "known") return UNREAD;
  const releases = knownAppReleases(read, appId);
  const rollout = read.derived(productionRollout, appId);
  const failed = rolloutFailed(rollout) ? (rollout?.tag ?? null) : null;
  const rolledOut = rollout !== undefined;
  const structure = knownStructure(read, appId);
  // Production's own creation (`application.places`); a Put it live that runs: not stopped,
  // waiting on its maker, or ended at a review.
  const operation = placeCreations(structure, "production").at(-1)?.operation;
  const putLiveBy =
    operation?.kind === "put_live" &&
    operation.failure === undefined &&
    operation.needs === undefined
      ? (operation.madeBy ?? null)
      : null;
  const hidden =
    structure?.hiddenEnvironments?.some((environment) => environment.tier === "production") ??
    false;
  const offer = releases?.releaseOffer;
  if (offer == null)
    return failed === null && !rolledOut && putLiveBy === null && !hidden
      ? UNREAD
      : { ...UNREAD, failed, rolledOut, putLiveBy, hidden };
  const halves = openGateHalves(offer);
  return {
    known: true,
    offered: offer.gate.allow && offer.inFlight === null,
    refused: !offer.gate.allow,
    firstProduction: !offer.gate.allow && offer.gate.code === "first-setup",
    putLive: releases?.putLive?.allow === true,
    putLiveByOthers: firstReleaseByOthers(releases?.putLive),
    putLiveEmpty: firstReleaseEmpty(releases?.putLive, offer.summary.changeCount),
    putLiveSays: firstReleaseRefusal(releases?.putLive),
    count: offer.summary.changeCount,
    inFlight: offer.inFlight,
    suggestion: offer.suggestion,
    failed,
    rolledOut,
    says: offer.gate.allow
      ? [offer.fromRoot === true ? RELEASE_FROM_ROOT : undefined, halves]
          .filter((words) => words !== undefined)
          .join(" · ") || null
      : (releaseOfferWords(offer) ?? null),
    halves: halves ?? null,
    releasers: offer.releasers ?? null,
    putLiveBy,
    fromRoot: offer.fromRoot === true,
    hidden,
    ...(offer.requests === undefined || offer.requests.length === 0
      ? {}
      : { requests: offer.requests }),
    ...(offer.mayRequest === true ? { mayRequest: true as const } : {}),
  };
}

/**
 * Facts `project.release` · May the reader release this application now, what does it carry, and
 * did the last release fail?
 * · Demand: navigation (key: the organization and the application).
 */
export const releaseOfProject = {
  name: "projectRelease",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { appId }) => releaseOf(read, appId),
  equals: sameValue,
  /** What a surface draws before an account or an organization is in view. */
} satisfies Projection<{ readonly orgId: string; readonly appId: string }, ProjectReleaseRead>;

/**
 * View: the organization's applications whose next release the reader may make now, each with
 * its count — offers, never waits on them. Demand: navigation (key: the organization).
 */
export const offeredReleases: Projection<string, ReadonlyArray<readonly [string, number]>> = {
  name: "releaseOffers",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) =>
    read.members(hqAppReleasesScope(orgId)).ids.flatMap((appId) => {
      const release = releaseOf(read, appId);
      return release.offered ? [[appId, release.count] as const] : [];
    }),
  equals: sameValue,
};

/** A release that waits in an application, as the menu's release mark tells it. */
export interface ReleaseWaits {
  /** How many changes it carries (HQ's `summary.changeCount`). */
  readonly count: number;
  /** It waits for the application's first production, which Put it live makes. */
  readonly first?: true;
}

/**
 * The release that waits in an application, or none: the next release the reader may make now,
 * and, before a first production, whatever HQ's Put it live verdict lets the reader put live, a
 * waiting release like any other. That verdict alone decides: it refuses where nothing is merged,
 * while the offer's count leaves out changes outside production's setup (a part it lacks). Either
 * goes while one is on its way (a release, or the Put it live that makes production). Beside a
 * production outside Mate it says nothing, by intent: HQ's gate names no first production there,
 * and a Put it live that would replace that production is no release waiting.
 */
function releaseWaitsOf(release: ProjectReleaseRead): ReleaseWaits | undefined {
  if (release.offered) return { count: release.count };
  return release.firstProduction && release.putLive && release.putLiveBy === null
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
      const waits = releaseWaitsOf(releaseOf(read, appId));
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
      const { failed } = releaseOf(read, appId);
      return failed === null ? [] : [[appId, failed] as const];
    }),
  equals: sameValue,
};
