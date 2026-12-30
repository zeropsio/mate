/** One application's flow from keyed owner facts; reading it holds no app detail. */
import { ProjectId } from "@t3tools/contracts";
import { changePermission, madeByReader } from "@t3tools/shared/zeropsPermissions";
import { canonicalGroupStopsOf } from "../../zerops/groupDeploys.ts";
import { appRecipeOf, liveRelease, releaseMoment } from "../../zerops/index.ts";
import { nameUnderApp } from "../../zerops/groups.ts";
import { applicationLadder, type ApplicationLadder } from "../../zerops/applicationLadder.ts";
import { readyGitPreflight, lastReleaseFailure } from "../../zerops/release.ts";
import { releaseFailure as failureWords, type ReleaseFailure } from "../../zerops/releaseFacts.ts";
import {
  RELEASE_STEPS_AHEAD,
  releaseMeter,
  rolloutStepsOf,
} from "../../zerops/work/releaseSteps.ts";
import {
  failedProductionRelease,
  type ProductionStandingInput,
} from "../../zerops/work/placeLine.ts";
import { knownPresentation } from "../../zerops/knowledge/presentation.ts";
import { hqRefusalWords } from "../../zerops/hq/index.ts";
import { releaserOf } from "../../zerops/appOffers.ts";
import type { GroupStopProject } from "../../zerops/groupDeploys.ts";
import type { ZeropsOrganization } from "../../zerops/api/account.ts";
import {
  hqAppsScope,
  hqStructuresScope,
  knownAppChanges,
  knownStructure,
} from "../families/hqNavigation.ts";
import { linkKeys } from "../model.ts";
import type { Projection } from "../store.ts";
import { appEnvironments } from "./appEnvironments.ts";
import { landedRelease } from "./appWork.ts";
import { runningRuntimes } from "./project/projectRelease.ts";
import { hqAppDetail } from "./hqAppDetail.ts";
import { hqOperationOf } from "./hqOperation.ts";
import { activeVersionOf, deployableServices, placedServicesGone } from "./placedServices.ts";
import { platformAccess } from "./platformAccess.ts";
import { serviceRestartsOf } from "./serviceRestarts.ts";
import {
  canonicalStopRow,
  groupChangesOf,
  joinProjectFlows,
  HQ_CHANGES_UNANSWERED,
  type ZeropsProjectFlow,
  type ReleaseLive,
} from "./projectFlowJoin.ts";
import { sameValue } from "./equal.ts";
import { decided, livePermissionFacts } from "./permissionFacts.ts";
import { scopeFreshness, scopeSlow } from "./freshness.ts";
import { zeropsPeople, zeropsViewerId } from "./zeropsPeople.ts";
import type { HqAppContents, HqOperation, HqPlaceOperation } from "../../zerops/hq/index.ts";
import { placeCreation, placeCreations, releasesNow } from "./placeOperations.ts";
import type { HqDeliveryEnvironment } from "../../zerops/hq/environments.ts";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";

/** Application membership and availability, without joining placements, people or history. */
export const projectApplications: Projection<
  string,
  {
    readonly ids: ReadonlyArray<string>;
    readonly read: boolean;
    readonly unavailable: boolean;
  }
> = {
  name: "projectApplications",
  keyOf: (orgId) => orgId,
  derive: (read, orgId) => {
    const scope = hqAppsScope(orgId);
    const freshness = scopeFreshness(read, scope);
    return {
      ids: read.members(scope).ids.filter((id) => read.fact("hqApp", id).kind === "known"),
      read: freshness.complete,
      // HQ's refusal, or no first answer from it (a slow HQ on a connection that holds is working,
      // not unanswered). HQ away after it answered is no failure: what it said stands (`hqLink`).
      unavailable:
        freshness.unavailableReason !== undefined ||
        (!freshness.complete && freshness.reconnecting && !scopeSlow(read, scope)),
    };
  },
  equals: sameValue,
};

/**
 * A row's current contents, from its own app record, and whether the person may not read its
 * changes, by their own live roles (`read_change`).
 */
export const projectSummary: Projection<
  { readonly orgId: string; readonly appId: string },
  {
    readonly contents: HqAppContents | undefined;
    readonly changesRefused: boolean;
  }
> = {
  name: "projectSummary",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { orgId, appId }) => {
    const structure = read.fact("hqStructure", appId);
    const listed = read.members(hqStructuresScope(orgId)).ids.includes(appId);
    return {
      contents: listed && structure.kind === "known" ? structure.value.contents : undefined,
      changesRefused:
        listed &&
        structure.kind === "known" &&
        decided(livePermissionFacts(read, orgId), structure.value.projectIds ?? [], (live) => {
          const projectIds = structure.value.projectIds ?? [];
          const creator = madeByReader(live, { projectIds, listed });
          return changePermission(live, "read_change", projectIds, null, creator);
        })?.allow === false,
    };
  },
  equals: sameValue,
};

interface ProjectFlowKey {
  readonly orgId: string;
  readonly appId: string;
  readonly hqAddress: string | undefined;
  readonly viewer: ZeropsOrganization | undefined;
  readonly review?: { readonly live: ReleaseLive } | undefined;
}

export interface CanonicalProjectFlow extends ZeropsProjectFlow {
  readonly productionRelease?: ProductionStandingInput;
  /**
   * The release on its way to a Zerops Production as its row measures it, the meter and clock of
   * its first release too: its step of its steps as HQ says them (`releaseMeter`), each still to
   * come before HQ plans them, and when HQ took it (wall ms). Absent while none is on its way, and
   * for a Git Production, whose pushes have no steps.
   */
  readonly productionRun?: {
    readonly meter: { readonly done: number; readonly total: number };
    readonly since: number | undefined;
  };
  readonly releaseFailure?: ReleaseFailure;
  readonly ladder: ApplicationLadder<ZeropsProjectFlow["environmentInputs"][number]>;
  /** Stage deploys and Git pushes as HQ sent them in navigation. */
  readonly stageEnvironments: ReadonlyArray<HqDeliveryEnvironment>;
  /**
   * Each Stage's own creation as HQ runs it (`places`), by the HQ environment name it takes:
   * Stages are created side by side, each read on its own row (`stageCreationOf`).
   */
  readonly stageCreations: ReadonlyArray<HqPlaceOperation>;
  /**
   * Each placed Stage's own creation by its Zerops project id (`stageCreationOf`): when HQ accepted
   * it and whether it still runs, so its row counts its own clock and step. Absent: none.
   */
  readonly stageMaking?: Readonly<
    Record<string, { readonly acceptedAt: string; readonly going: boolean }>
  >;
  /** The current reader's change rows as HQ lists them in navigation. */
  readonly changeStandings?: ReadonlyArray<HqNavigationChange> | undefined;
}
export const projectFlow: Projection<ProjectFlowKey, CanonicalProjectFlow | undefined> = {
  name: "projectFlow",
  keyOf: (key) =>
    JSON.stringify({
      ...key,
      review:
        key.review === undefined
          ? undefined
          : {
              ...key.review,
              live: {
                ...key.review.live,
                runs: key.review.live.runs === undefined ? undefined : [...key.review.live.runs],
              },
            },
    }),
  derive: (read, key) => {
    const { orgId, appId, hqAddress, viewer } = key;
    if (!read.members(hqAppsScope(orgId)).ids.includes(appId)) return undefined;
    const fact = read.fact("hqApp", appId);
    if (fact.kind !== "known") return undefined;
    const app = fact.value;
    const detail = read.derived(hqAppDetail, key);
    const recipe = appRecipeOf(detail.recipes);
    const { environments, unread, outside } = read.derived(appEnvironments, key);
    const projectIds = [
      ...new Set(
        (environments ?? []).flatMap((environment) =>
          environment.target.kind === "zerops" ? [environment.target.projectId] : [],
        ),
      ),
    ];
    const projects: (Omit<GroupStopProject, "projectId"> & { readonly projectId: ProjectId })[] =
      [];
    const versions = new Map<string, string>();
    const activeVersions = new Map<string, string | null>();
    const withheld = new Map<string, string>();
    for (const projectId of projectIds) {
      const access = read.derived(platformAccess, { orgId, viewer, projectId });
      if (access.kind !== "allowed") {
        if (access.kind === "denied") {
          const notice = knownPresentation(
            { state: "withheld", reason: "access-denied", cause: null },
            {
              subject: "this project",
              entity: "project",
              source: "zerops",
              checking: null,
              negative: null,
            },
            { nowMs: 0 },
          );
          if (notice.message !== null) withheld.set(projectId, notice.message.text);
        }
        continue;
      }
      const project = read.fact("project", projectId);
      if (project.kind !== "known") continue;
      const services = deployableServices(read, orgId, projectId);
      projects.push({
        projectId,
        name: nameUnderApp(project.value.name, app.name),
        services,
      });
      for (const { serviceId } of services) {
        const active = activeVersionOf(read, orgId, serviceId);
        if (active === undefined) continue;
        activeVersions.set(serviceId, active.id);
        if (active.name !== undefined) versions.set(serviceId, active.name);
      }
    }
    const stops =
      environments === undefined
        ? undefined
        : canonicalGroupStopsOf({
            unread,
            environments,
            projects,
            versions,
            activeVersions,
            recipe,
            git: {
              releases: detail.releases,
              repos: detail.repos,
              preflight: detail.preflight,
            },
            restarting: (projectId) =>
              read.derived(serviceRestartsOf, { orgId, projectId }) !== undefined,
            gone: read.derived(placedServicesGone, { orgId, appId }),
          });
    const listedChanges = knownAppChanges(read, appId)?.changes;
    const changes =
      hqAddress === undefined || listedChanges === undefined
        ? undefined
        : groupChangesOf(
            { [appId]: listedChanges },
            new Map(detail.changes === undefined ? [] : [[appId, detail.changes]]),
            hqAddress,
          );
    const link = read.stream(linkKeys.hq(orgId));
    // HQ's own answer only: HQ away keeps what it said, and a write meanwhile is answered at once.
    const unavailable = link.phase === "refused";
    // HQ's rule for this person releasing the application, in its words, with who merges by name
    // where its merge limit holds a release: on every flow, as each door to a release asks it.
    const people = zeropsPeople(read, orgId);
    const structure = knownStructure(read, appId);
    const mergers = {
      mergers: structure?.mergers ?? undefined,
      nameOf: (userId: string) => people.get(userId)?.called,
    };
    const releases = releasesNow(read, appId);
    const permission = releaserOf(releases, mergers);
    const offer = withDetailTitles(releases?.releaseOffer, detail.releaseSummary);
    const placedProduction = environments?.find(({ tier }) => tier === "production");
    const rollbackBlocked =
      placedProduction === undefined
        ? environments === undefined || outside !== undefined
          ? undefined
          : "The app has no Production to roll back."
        : hqOperationOf(placedProduction.operation, "production_removal").kind === "going"
          ? "Production is being removed."
          : undefined;
    const target = placedProduction?.target;
    const runningIds =
      target?.kind === "zerops" &&
      !structure?.hiddenEnvironments?.some(({ tier }) => tier === "production")
        ? runningRuntimes(read, orgId, target.projectId)
        : undefined;
    const flow = joinProjectFlows({
      running:
        target?.kind === "zerops" && runningIds !== undefined
          ? new Map([[target.projectId, runningIds]])
          : undefined,
      groups: [{ groupId: appId }],
      navigationOffers: {
        [appId]: offer == null ? offer : { ...offer, next: releases?.next },
      },
      stops: new Map(stops === undefined ? [] : [[appId, stops]]),
      releases: new Map(detail.releases === undefined ? [] : [[appId, detail.releases]]),
      repos: new Map(detail.repos === undefined ? [] : [[appId, detail.repos]]),
      recipes: new Map(recipe === undefined ? [] : [[appId, recipe]]),
      review: key.review !== undefined,
      permissions: new Map([[appId, permission]]),
      rollbackPermissions: new Map([[appId, releaserOf(releases, mergers, "roll back")]]),
      rollbackBlocked: new Map(rollbackBlocked === undefined ? [] : [[appId, rollbackBlocked]]),
      live: new Map(key.review === undefined ? [] : [[appId, key.review.live]]),
      changes: changes ?? null,
      changesFailure: unavailable ? HQ_CHANGES_UNANSWERED : undefined,
      // HQ's read of the application that failed, or ended, without its releases refused them.
      releasesRefused:
        detail.failure !== null ||
        detail.unavailableReason !== undefined ||
        detail.reconnecting ||
        detail.read === "read"
          ? new Set([appId])
          : undefined,
      withheld,
    }).get(appId);
    if (flow === undefined) return undefined;
    const git = flow.release.git;
    const delivery =
      git === undefined
        ? undefined
        : stops?.environments.find((entry) => entry.id === git.attachment.environmentId)?.git;
    const shown = applicationLadder({ environments: stops?.environments, outside, unread });
    const stageHidden =
      structure?.hiddenEnvironments?.some(({ tier }) => tier === "stage") === true;
    const ladder = stageHidden ? { ...shown, stageHeld: true } : shown;
    const inFlight = flow.release.inFlight;
    const productionEnvironment = stops?.environments.find(({ tier }) => tier === "production");
    const rollout = productionEnvironment?.release;
    const requester = rollout?.tag === inFlight ? rollout?.requestedBy : undefined;
    const last = inFlight === undefined ? lastReleaseFailure(flow.releases) : undefined;
    const newest = flow.releases[0];
    const stopped =
      last ?? (inFlight === undefined && newest?.failure === undefined ? newest : undefined);
    const releaseFailure = stopped === undefined ? undefined : failureWords(stopped);
    const live = liveRelease(flow.releases);
    const productionRelease: ProductionStandingInput | undefined =
      inFlight !== undefined
        ? {
            inFlight,
            rollsBackTo: flow.releases.find(({ tag }) => tag === inFlight)?.rollbackOf,
            requestedBy:
              requester == null
                ? undefined
                : {
                    mine: requester === zeropsViewerId(read, orgId),
                    name: zeropsPeople(read, orgId).get(requester)?.called,
                  },
          }
        : releaseFailure !== undefined
          ? failedProductionRelease(releaseFailure)
          : live === undefined
            ? undefined
            : { tag: live.tag, outcome: { kind: "released", at: releaseMoment(live) } };
    const runMeter =
      inFlight === undefined || productionEnvironment?.target.kind !== "zerops"
        ? null
        : releaseMeter(rolloutStepsOf(rollout, inFlight) ?? RELEASE_STEPS_AHEAD);
    const running = flow.releases.find(({ tag }) => tag === inFlight);
    const runSince = running === undefined ? Number.NaN : Date.parse(releaseMoment(running));
    const canonical: CanonicalProjectFlow = {
      ...flow,
      ...(productionRelease === undefined ? {} : { productionRelease }),
      ...(runMeter === null
        ? {}
        : {
            productionRun: {
              meter: runMeter,
              since: Number.isFinite(runSince) ? runSince : undefined,
            },
          }),
      ...(releaseFailure === undefined ? {} : { releaseFailure }),
      ladder,
      stageEnvironments: environments?.filter(({ tier }) => tier === "stage") ?? [],
      stageCreations: placeCreations(structure, "stage"),
      stageMaking: stageMakingOf(environments, placeCreations(structure, "stage")),
      changeStandings: unavailable ? undefined : listedChanges,
      release:
        git === undefined
          ? flow.release
          : {
              ...flow.release,
              git: {
                ...git,
                delivery,
                preflight: readyGitPreflight({
                  entries: flow.release.entries,
                  branch: git.attachment.target.branch,
                  repos: detail.repos,
                  reviews: detail.preflight,
                }),
              },
            },
      declarations: stops?.declarations ?? [],
      environmentInputs: stops?.environments ?? [],
      ...(outside === undefined ? {} : { outside }),
      environments: (stops?.environments ?? []).map((entry) =>
        canonicalStopRow(
          entry,
          detail.releases === undefined ? undefined : flow.releases,
          landedRelease(read, appId),
        ),
      ),
    };
    if (!unavailable) return canonical;
    return {
      ...canonical,
      release: {
        ...canonical.release,
        gate: {
          allowed: false,
          reason:
            link.phase === "refused"
              ? hqRefusalWords({
                  code: link.fault?.code ?? "refused",
                  reason: link.fault?.message ?? "The read was refused",
                })
              : HQ_CHANGES_UNANSWERED,
        },
      },
    };
  },
  equals: (a, b) =>
    a === b ||
    (a !== undefined &&
      b !== undefined &&
      sameValue(
        {
          ...a,
          release: {
            ...a.release,
            runs: a.release.runs === undefined ? undefined : [...a.release.runs],
            repositories:
              a.release.repositories === undefined ? undefined : [...a.release.repositories],
          },
        },
        {
          ...b,
          release: {
            ...b.release,
            runs: b.release.runs === undefined ? undefined : [...b.release.runs],
            repositories:
              b.release.repositories === undefined ? undefined : [...b.release.repositories],
          },
        },
      )),
};

/**
 * The release offer with the titles it carries, from the application's detail (`releaseSummary`);
 * none while the detail is unread.
 */
export function withDetailTitles<O extends { readonly summary: object }>(
  offer: O | null | undefined,
  titles: { readonly subjects: ReadonlyArray<string>; readonly more: number } | undefined,
):
  | (O & {
      readonly summary: { readonly subjects?: ReadonlyArray<string>; readonly more?: number };
    })
  | null
  | undefined {
  if (offer == null || titles === undefined) return offer;
  return { ...offer, summary: { ...offer.summary, subjects: titles.subjects, more: titles.more } };
}

/** Each placed Stage's own creation by its Zerops project id (`CanonicalProjectFlow.stageMaking`). */
function stageMakingOf(
  environments: ReadonlyArray<HqDeliveryEnvironment> | undefined,
  stageCreations: ReadonlyArray<HqPlaceOperation>,
): Readonly<Record<string, { readonly acceptedAt: string; readonly going: boolean }>> {
  const stageEnvironments = environments?.filter(({ tier }) => tier === "stage") ?? [];
  return Object.fromEntries(
    stageEnvironments.flatMap(({ target }) => {
      if (target.kind !== "zerops") return [];
      const creation = stageCreationOf({ stageEnvironments, stageCreations }, target.projectId);
      if (creation === undefined) return [];
      const going = hqOperationOf(creation, creation.kind).kind === "going";
      return [[target.projectId, { acceptedAt: creation.acceptedAt, going }]];
    }),
  );
}

/**
 * One Stage's own creation, by its Zerops project: its environment's HQ name joins it to the
 * application's `places`. `undefined` where it has none open or stopped.
 */
export function stageCreationOf(
  flow: Pick<CanonicalProjectFlow, "stageEnvironments" | "stageCreations"> | undefined,
  projectId: string,
): HqOperation | undefined {
  const environment = flow?.stageEnvironments.find(
    ({ target }) => target.kind === "zerops" && target.projectId === projectId,
  );
  return environment === undefined
    ? undefined
    : placeCreation({ places: flow?.stageCreations }, environment.name);
}
