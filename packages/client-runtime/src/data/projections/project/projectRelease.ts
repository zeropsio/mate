/**
 * An application's next release as HQ's navigation offers it (`releaseOffer`): whether the reader
 * may release now, how many changes it carries, the release on its way and whether the last one
 * failed. The one home of
 * `project.release` on the web; the menu, the pill, the Work panel and the review read it.
 *
 * @module data/projections/project/projectRelease
 */
import type { HqReleaseNext, HqReleaseRequest } from "@t3tools/shared/hqStream";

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
import { linkKeys } from "../../model.ts";
import { serviceStands } from "../../../zerops/platformStatus.ts";
import { isRuntimeService } from "../../../zerops/topology.ts";
import { projectListingScope, projectServices } from "../services.ts";
import { releaseAct } from "../../../zerops/appOffers.ts";
import type { ReleaseCarried, ReleaseCommits } from "../../../zerops/carriedWords.ts";
import { RELEASE_CHECKING, RELEASE_FROM_ROOT, type GitMiss } from "../../../zerops/release.ts";

export interface ProjectReleaseRead {
  readonly next?: HqReleaseNext;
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
  /**
   * A merged change waits for a release, in a part Production runs or in one it leaves out
   * (`repos`), which `count` does not tell. An application's own setup is none: HQ's Put live
   * verdict lets the reader take it alone, with no work of anyone's waiting.
   */
  readonly merged: boolean;
  readonly count: number;
  /** What a release HQ's gate opens carries where that is no change (HQ's `summary.total`). */
  readonly commits?: ReleaseCommits;
  /** The release on its way to production, by its tag. */
  readonly inFlight: string | null;
  /** The version HQ suggests the next release cuts. */
  readonly suggestion: string | null;
  /** The tag of Production's last release when it ended without landing, for every reader. */
  readonly failed: string | null;
  /** Production is a Git repository: a release is a push, and what runs there is not HQ's to know. */
  readonly pushes?: true;
  /** Of a `failed` one to such a Production, how much of it was not pushed. */
  readonly missed?: GitMiss;
  readonly says: string | null;
  readonly halves: string | null;
  /**
   * HQ records no deploy of some Production part (its `fromRoot`) and Production runs a version HQ
   * did not put there, so nobody can tell what it already has. A Production that runs nothing yet
   * has nothing (`productionUntold`).
   */
  readonly fromRoot: boolean;
  /** Another organization has Production now (HQ's `production_elsewhere`): nothing is released to it. */
  readonly moved?: true;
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
  merged: false,
  count: 0,
  inFlight: null,
  suggestion: null,
  failed: null,
  says: null,
  halves: null,
  fromRoot: false,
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

function untoldProject(read: ProjectionReads, appId: string) {
  const next = releasesNow(read, appId)?.next;
  if (!next?.untold.length || !releaseAct(next, "review_release").allowed) return undefined;
  if (knownStructure(read, appId)?.hiddenEnvironments?.some(({ tier }) => tier === "production"))
    return undefined;
  for (const environment of knownAppDeploys(read, appId)?.environments ?? [])
    if (environment.tier === "production" && environment.target.kind === "zerops")
      return environment.target.projectId;
  return undefined;
}

function productionUntold(
  read: ProjectionReads,
  orgId: string,
  appId: string,
  next: HqReleaseNext,
) {
  const projectId = untoldProject(read, appId);
  if (projectId === undefined) return false;
  const running = runningRuntimes(read, orgId, projectId);
  if (!running?.size) return false;
  const { services } = read.derived(projectServices, { orgId, projectId });
  return (
    services?.some(
      ({ id, name, activeAppVersion }) =>
        running.has(id) &&
        next.untold.includes(name) &&
        activeAppVersion?.id != null &&
        activeAppVersion.source !== "NONE",
    ) ?? false
  );
}

/** How the release `tag` HQ says failed ended in a Git production, by its recorded pushes. */
function gitProduction(
  read: ProjectionReads,
  appId: string,
  next: Pick<HqReleaseNext, "word" | "tag">,
): Pick<ProjectReleaseRead, "pushes" | "missed"> {
  const production = knownAppDeploys(read, appId)?.environments?.find(
    ({ tier }) => tier === "production",
  );
  if (production?.target?.kind !== "git") return {};
  if (next.word !== "failed" && next.word !== "unknown") return { pushes: true };
  const pushes = ("jobs" in production ? production.jobs : undefined) ?? [];
  const arrived = pushes.some(
    ({ kind, ref, state }) => kind === "push" && ref === next.tag && state === "pushed",
  );
  return {
    pushes: true,
    missed: next.word === "unknown" ? "unknown" : arrived ? "part" : "none",
  };
}

/** How much a stopped release to a Git production did not push, for a row that names it alone. */
export function missedPush(
  read: ProjectionReads,
  appId: string,
  kind: "release-failed" | "release-unknown",
  tag: string,
): { readonly missed?: GitMiss } {
  const { missed } = gitProduction(read, appId, {
    word: kind === "release-unknown" ? "unknown" : "failed",
    tag,
  });
  return missed === undefined ? {} : { missed };
}

function releaseOf(read: ProjectionReads, orgId: string, appId: string): ProjectReleaseRead {
  const app = read.fact("hqApp", appId);
  // Until HQ said of the application and its releases, or while it offers no release, nothing is
  // offered: `known` says which.
  if (app.kind !== "known") return UNREAD;
  const releases = releasesNow(read, appId);
  const structure = knownStructure(read, appId);
  const operation = placeCreations(structure, "production").at(-1)?.operation;
  const offer = releases?.releaseOffer;
  if (offer == null) return UNREAD;
  const moved = productionMoved(read, appId) ? { moved: true as const } : {};
  const next = releases?.next;
  if (next == null)
    return {
      ...UNREAD,
      ...moved,
      known: true,
      refused: true,
      reading: true,
      says: RELEASE_CHECKING,
      firstProduction: operation?.kind === "put_live",
    };
  const offered = releaseAct(next, "review_release").allowed;
  const reading = next.summaryRead === "pending";
  const failed = next.word === "failed" || next.word === "unknown";
  const halves = next.halves.join(" · ") || null;
  const fromRoot = productionUntold(read, orgId, appId, next);
  return {
    next,
    known: true,
    offered,
    refused: !offered,
    ...(waitsForKey(offer.gate) ? { keyless: true as const } : {}),
    mayRelease: offer.releaser.allow,
    reading,
    firstProduction: next.word === "first_ready" || next.word === "first_waits",
    putLive: releaseAct(next, "put_live").allowed,
    merged:
      !reading && (next.changes > 0 || offer.repos.some(({ changeCount }) => changeCount > 0)),
    count: reading ? 0 : next.changes,
    ...(!reading && next.changes === 0 && next.commits > 0
      ? { commits: { count: next.commits, atLeast: false } }
      : {}),
    inFlight: next.inFlight,
    suggestion: offer.suggestion,
    failed: failed ? (next.tag ?? null) : null,
    ...gitProduction(read, appId, next),
    says: offered
      ? [fromRoot ? RELEASE_FROM_ROOT : null, halves].filter(Boolean).join(" · ") || null
      : next.line,
    halves,
    fromRoot,
    ...moved,
    ...(offer.requests?.length ? { requests: offer.requests } : {}),
    ...(releaseAct(next, "ask_release").allowed ? { mayRequest: true as const } : {}),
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
    const projectId = untoldProject(read, appId);
    return projectId === undefined
      ? []
      : [{ family: "service", listing: PROJECT_SERVICES, ownerId: projectId }];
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
      return release.offered && !release.reading ? [[appId, carriedOf(release)] as const] : [];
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
  if (release.reading) return undefined;
  if (release.offered) return carriedOf(release);
  return release.putLive && release.next?.word !== "outside" && release.merged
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
