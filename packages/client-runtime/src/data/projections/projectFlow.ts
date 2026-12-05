/** One application's flow from keyed owner facts; reading it holds no app detail. */
import { ProjectId } from "@t3tools/contracts";
import type { RepoListEntry } from "@t3tools/shared/hqChanges";
import { changePermission } from "@t3tools/shared/zeropsPermissions";
import {
  canonicalGroupStopsOf,
  codeRepositoriesOf,
  isCodeRepository,
} from "../../zerops/groupDeploys.ts";
import { flowReleaseOf, appRecipeOf, summarizeEnvironmentServices } from "../../zerops/index.ts";
import { nameUnderApp } from "../../zerops/groups.ts";
import { applicationLadder, type ApplicationLadder } from "../../zerops/applicationLadder.ts";
import { readyGitPreflight } from "../../zerops/release.ts";
import { releaseFailureOf, type ReleaseFailure } from "../../zerops/releaseFacts.ts";
import {
  failedProductionRelease,
  type ProductionStandingInput,
} from "../../zerops/work/placeLine.ts";
import { knownPresentation } from "../../zerops/knowledge/presentation.ts";
import { hqRefusalWords } from "../../zerops/hq/index.ts";
import type { GroupStopProject } from "../../zerops/groupDeploys.ts";
import type { ZeropsOrganization } from "../../zerops/api/account.ts";
import { hqAppsScope } from "../families/hqNavigation.ts";
import { linkKeys } from "../model.ts";
import { acceptedReleaseOf } from "../operations/receipts.ts";
import type { Projection } from "../store.ts";
import { appEnvironments } from "./appEnvironments.ts";
import { hqAppDetail } from "./hqAppDetail.ts";
import { platformAccess } from "./platformAccess.ts";
import { projectServices } from "./services.ts";
import { serviceRuns } from "./serviceRuns.ts";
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
import type { HqAppContents, HqOperation } from "../../zerops/hq/index.ts";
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
    const app = read.fact("hqApp", appId);
    const listed = read.members(hqAppsScope(orgId)).ids.includes(appId);
    return {
      contents: listed && app.kind === "known" ? app.value.contents : undefined,
      changesRefused:
        listed &&
        app.kind === "known" &&
        decided(livePermissionFacts(read, orgId), app.value.projectIds ?? [], (live) =>
          changePermission(live, "read_change", app.value.projectIds ?? []),
        )?.allow === false,
    };
  },
  equals: sameValue,
};

interface ProjectFlowKey {
  readonly orgId: string;
  readonly appId: string;
  readonly hqAddress: string | undefined;
  readonly viewer: ZeropsOrganization | undefined;
  /**
   * HQ's rule for this person releasing the application, in its words; `undefined` while it is not
   * decided. On every flow, planned or not: each door to a release asks it.
   */
  readonly permission?: ZeropsProjectFlow["release"]["permission"];
  readonly review?: { readonly live: ReleaseLive } | undefined;
}

export interface CanonicalProjectFlow extends ZeropsProjectFlow {
  readonly productionRelease?: ProductionStandingInput;
  readonly releaseFailure?: ReleaseFailure;
  readonly ladder: ApplicationLadder<ZeropsProjectFlow["environmentInputs"][number]>;
  /** Stage deploys and Git pushes as HQ sent them in navigation. */
  readonly stageEnvironments: ReadonlyArray<HqDeliveryEnvironment>;
  /** The application's setup operation when its Stage target is known. */
  readonly stageSetup?: HqOperation | undefined;
  /** The current reader's change rows as HQ lists them in navigation. */
  readonly changeStandings?: ReadonlyArray<HqNavigationChange> | undefined;
  /**
   * The repositories a Mate ships code to (`isCodeRepository`), as HQ lists them; `undefined`
   * until HQ said its repositories and the recipe's stage and production.
   */
  readonly codeRepos: ReadonlyArray<RepoListEntry> | undefined;
  /** The Mate tier as `main` holds it: what pairs a Mate's dev with each part's preview; `undefined` while unread. */
  readonly mateTier: string | undefined;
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
    const detail = hqAppDetail.derive(read, key);
    const { mate, stage, production } = detail.recipes;
    const recipe =
      stage === undefined || production === undefined
        ? undefined
        : appRecipeOf({
            stage: stage.state === "present" ? stage.importYaml : null,
            production: production.state === "present" ? production.importYaml : null,
          });
    const code = codeRepositoriesOf(
      [mate, stage, production].flatMap((tier) =>
        tier?.state === "present" ? [tier.importYaml] : [],
      ),
    );
    const { environments, unread, rollouts, outside } = appEnvironments.derive(read, key);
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
      const access = platformAccess.derive(read, { orgId, viewer, projectId });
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
      const services = summarizeEnvironmentServices(
        projectServices.derive(read, { orgId, projectId }).services ?? [],
      ).deployable;
      projects.push({
        projectId,
        name: nameUnderApp(project.value.name, app.name),
        services,
      });
      for (const { serviceId } of services) {
        const runs = serviceRuns.derive(read, { orgId, serviceId });
        if (typeof runs === "string") continue;
        activeVersions.set(serviceId, runs.activeId);
        if (runs.name !== null) versions.set(serviceId, runs.name);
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
          });
    const changes =
      hqAddress === undefined || app.changes === undefined
        ? undefined
        : groupChangesOf(
            { [appId]: app.changes },
            new Map(detail.changes === undefined ? [] : [[appId, detail.changes]]),
            hqAddress,
          );
    const link = read.stream(linkKeys.hq(orgId));
    // HQ's own answer only: HQ away keeps what it said, and a write meanwhile is answered at once.
    const unavailable = link.phase === "refused";
    let acceptedRelease: string | undefined;
    for (const requestId of read.index("accepted-release", appId)) {
      const accepted = acceptedReleaseOf(read.operation(requestId));
      if (accepted?.orgId === orgId) acceptedRelease = accepted.tag;
    }
    const flow = joinProjectFlows({
      groups: [{ groupId: appId }],
      navigationOffers: { [appId]: app.releaseOffer },
      acceptedReleases: new Map(acceptedRelease === undefined ? [] : [[appId, acceptedRelease]]),
      stops: new Map(stops === undefined ? [] : [[appId, stops]]),
      rolloutNotes: new Map(rollouts === undefined ? [] : [[appId, rollouts]]),
      releases: new Map(detail.releases === undefined ? [] : [[appId, detail.releases]]),
      repos: new Map(detail.repos === undefined ? [] : [[appId, detail.repos]]),
      recipes: new Map(recipe === undefined ? [] : [[appId, recipe]]),
      review: key.review !== undefined,
      permissions: new Map(key.permission === undefined ? [] : [[appId, key.permission]]),
      live: new Map(key.review === undefined ? [] : [[appId, key.review.live]]),
      changes: changes ?? null,
      changesFailure: unavailable ? HQ_CHANGES_UNANSWERED : undefined,
      withheld,
    }).get(appId);
    if (flow === undefined) return undefined;
    const git = flow.release.git;
    const delivery =
      git === undefined
        ? undefined
        : stops?.environments.find((entry) => entry.id === git.attachment.environmentId)?.git;
    const ladder = applicationLadder({
      environments: stops?.environments,
      outside,
      unread,
      repos: detail.repos,
    });
    const operation = app.operation;
    const stageSetup =
      operation?.kind === "environment" && operation.tier === "stage" ? operation : undefined;
    const inFlight = flow.release.inFlight;
    const rollout = stops?.environments.find(({ tier }) => tier === "production")?.release;
    const requester = rollout?.tag === inFlight ? rollout?.requestedBy : undefined;
    const releaseFailure = releaseFailureOf({
      releases: flow.releases,
      environmentInputs: stops?.environments ?? [],
      stalled: flow.release.stalled,
    });
    const liveRelease = flow.releases.find(({ standing }) => standing === "live");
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
          : liveRelease === undefined
            ? undefined
            : { tag: liveRelease.tag, outcome: { kind: "released", at: liveRelease.taggedAt } };
    const canonical: CanonicalProjectFlow = {
      ...flow,
      ...(productionRelease === undefined ? {} : { productionRelease }),
      ...(releaseFailure === undefined ? {} : { releaseFailure }),
      ladder,
      stageEnvironments: environments?.filter(({ tier }) => tier === "stage") ?? [],
      stageSetup,
      changeStandings: unavailable ? undefined : app.changes,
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
      codeRepos:
        recipe === undefined || detail.repos === undefined
          ? undefined
          : detail.repos.filter((repo) => isCodeRepository(repo, code)),
      mateTier: mate?.state === "present" ? mate.importYaml : undefined,
      environments: (stops?.environments ?? []).map((entry) =>
        canonicalStopRow(entry, (detail.releases ?? []).map(flowReleaseOf)),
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
                  reason: link.fault?.message ?? "HQ read refused",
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
