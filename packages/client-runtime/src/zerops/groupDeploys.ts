/**
 * What an application's environments run, and how each deploy of theirs went (guide 4.4, 5.3).
 *
 * The projects screen shows each stage and the production with the branch it follows and the
 * commit it actually runs. Three parties hold those facts, and none of them can be asked for
 * another's:
 *
 * - **HQ** records which projects are the application's environments, in the order they were
 *   declared, what feeds each, and per service its newest deploy and the newest that went live
 *   (`HqEnvironment`, SPEC §3.2b) — down the organization's stream, as the person.
 * - **Zerops** says what is deployed, as the commit the service's `appVersionName` spells
 *   (`versionName.ts`), as the account's store states it.
 * - **The recipe on `main`** says which tiers a person can add, and which repository each runtime
 *   builds from (`appRecipeOf`), read through HQ as the person.
 *
 * ## A missing answer is a quieter row, never a different one
 *
 * Every environment HQ records gets a row whatever else came back. No deploy recorded: no dot with
 * a word beside it. Nothing deployed yet: the branch alone. The row's shape does not depend on
 * which reads landed, which is what keeps the screen from moving under the person as they arrive
 * (`environmentRowDisplay`).
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module groupDeploys
 */

import { ProjectId } from "@t3tools/contracts";
import type { HqEnvironmentIdentity } from "@t3tools/shared/hqEnvironment";
import type { EnvironmentBirth } from "@t3tools/shared/hqDeploys";
import type { ReleaseRollout, TierStop } from "@t3tools/shared/hqRelease";
import type { HqStage } from "@t3tools/shared/hqStage";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { stageLacksOf, type StageLacks } from "./stageLacks.ts";
import type { HqGitNavigationEnvironment } from "@t3tools/shared/hqStream";

import type { GroupEnvironment, GroupEnvironmentTier } from "./groupEnvironments.ts";
import { deployedCommit, type EnvironmentServiceState, type GroupRowTone } from "./groupRows.ts";
import type { ZeropsEnvironmentRole } from "./groups.ts";
import {
  type CanonicalHqEnvironment,
  type HqJob,
  type UnreadEnvironment,
  jobFailed,
  jobInFlight,
  jobsByService,
} from "./hq/environments.ts";
import { notBuildableWords } from "./hq/refusals.ts";
import { recipeTierRepositories, recipeTierServices, recipeTierSetups } from "./recipeTier.ts";
import { gitDeliveryOf, type GitDelivery, type GitDeliveryFacts } from "./gitDelivery.ts";

/** One runtime service of one Zerops project, as an environment's row needs it. */
export interface GroupEnvironmentService {
  readonly projectId: string;
  readonly serviceId: string;
  /** Its hostname in the environment — `app` for a pair's promoted runtime. */
  readonly hostname: string;
}

/**
 * HQ's words for a creation that failed, where they say something: a reason that only points at
 * what HQ did not keep ("the import of db failed: See metadata") tells a person nothing, and the
 * page's own sentence already names the service.
 */
function creationReason(reason: string | null | undefined): string | undefined {
  const said = reason?.trim();
  if (said === undefined || said.length === 0) return undefined;
  if (/see metadata\.?$/iu.test(said)) return undefined;
  // HQ's sentence from before its rows named the services themselves (`HqJob.unbuildable`).
  const unbuilt =
    /^(?:HQ cannot|Cannot) build (.+?)(?:; a (?:runtime HQ deploys|service built from code) needs .*)?$/u.exec(
      said,
    )?.[1];
  if (unbuilt !== undefined)
    return unbuilt
      .replace(/ \([^)]*\)/gu, "")
      .split(", ")
      .map((hostname) => notBuildableWords({ hostname, why: "unnamed" }))
      .join(" ");
  // A build address in it may carry a sign-in, which is never shown.
  return said.replace(/\/\/[^/@\s]+@/gu, "//");
}

/** A service a Stage's setup files declare whose newest creation there did not go through. */
export interface StageNotCreated {
  readonly service: string;
  readonly jobId: string;
  /** HQ refused it: Zerops was never asked. */
  readonly refused: boolean;
  /** Why, in words, where something says it. */
  readonly reason: string | undefined;
  /**
   * Nobody can build it as the setup files declare it: `same` while they stand as its creation read
   * them, so adding it would be refused again, `changed` once the Stage took other ones. Absent for
   * any other end.
   */
  readonly setup?: "same" | "changed";
}

/** What a Stage's creations left out: each service by the newest one that names it. */
function stageNotCreatedOf(
  jobs: ReadonlyArray<HqJob>,
  recipeHead: string | undefined,
): ReadonlyArray<StageNotCreated> {
  const deltas = jobs
    .filter((job) => job.kind === "delta" && job.state !== "skipped" && job.state !== "superseded")
    .toSorted((left, right) => Date.parse(right.at) - Date.parse(left.at));
  const seen = new Set<string>();
  const notCreated: Array<StageNotCreated> = [];
  for (const job of deltas) {
    const changed = job.recipe != null && recipeHead !== undefined && job.recipe !== recipeHead;
    for (const left of job.unbuildable ?? []) {
      if (seen.has(left.hostname)) continue;
      seen.add(left.hostname);
      notCreated.push({
        service: left.hostname,
        jobId: job.id,
        refused: true,
        reason: notBuildableWords(left),
        setup: changed ? "changed" : "same",
      });
    }
    for (const service of job.services ?? []) {
      if (seen.has(service)) continue;
      seen.add(service);
      if (jobFailed(job) || job.state === "unresolved")
        notCreated.push({
          service,
          jobId: job.id,
          refused: job.state === "refused",
          reason: creationReason(job.reason),
        });
    }
  }
  return notCreated;
}

/**
 * A release that had to create a service in a production before deploying to it, and did not: the
 * release's `delta` job there ended without going live. HQ then refuses every deploy of that
 * release (`mate-hq spec/protocol.md` § Structure, lifecycle, deploys, recipes and Mate observation), so
 * nothing of it runs.
 */
export interface ReleaseCreationFailure {
  readonly tag: string;
  /** HQ's words for how the creation ended, where it recorded some. */
  readonly reason: string | undefined;
  /** The services it was to create, as HQ names them; empty where HQ names none. */
  readonly services: ReadonlyArray<string>;
}

/**
 * A release's creation of the services its production lacks, as HQ's `delta` job of it stands:
 * what the release's review follows from the press, before any of its deploys starts.
 */
export interface ReleaseCreation {
  readonly tag: string;
  readonly state: "creating" | "created" | "failed";
  /** HQ refused it: Zerops was never asked. */
  readonly refused?: true;
  /** HQ's words for a creation that failed, where they say something (`creationReason`). */
  readonly reason: string | undefined;
  /** Why HQ would not use production's deploy key, where that stopped it (its job's `deployKey`). */
  readonly deployKey?: "missing" | "dead" | "widened";
  /** The services it creates, as HQ names them; `undefined` where its job names none. */
  readonly services: ReadonlyArray<string> | undefined;
  /** When HQ began it, and when it ended; ISO 8601. */
  readonly at: string;
  readonly endedAt: string | null;
}

/** What one environment's row is built from, before the row itself. */
export interface GroupEnvironmentRowInput {
  readonly git?: GitDelivery | undefined;
  readonly name: string;
  readonly tier: GroupEnvironment["tier"];
  readonly sources: GroupEnvironment["sources"];
  readonly services: ReadonlyArray<EnvironmentServiceState>;
  /** HQ's name for it, which a deploy asked again names. */
  readonly environment: string;
  /** Whether HQ holds the deploy key it deploys it with. */
  readonly keyHeld: boolean;
  /** Whether the deploy key HQ holds for it no longer answers, or reaches more than its project. */
  readonly keyInvalid: boolean;
  /**
   * The services its tier declares on the recipe's `main`, by hostname; none while the recipe is
   * not read (audit D2: a service the project lacks is a person's to add).
   */
  readonly recipeServices?: ReadonlyArray<string> | undefined;
  /** A production's newest release as HQ's rollout of it stands there (`HqEnvironment.release`). */
  readonly release?: ReleaseRollout | null | undefined;
  /**
   * The jobs its newest release reads there, as HQ names them (`ReleaseRollout.jobs`), each as
   * the environment lists it; a named job the environment no longer lists is left out.
   */
  readonly releaseJobs?: ReadonlyArray<HqJob>;
  /** Failed release jobs HQ still lists, including those a newer service job replaced. */
  readonly releaseFailures?: ReadonlyArray<ReleaseDeployFailure>;
  /** The releases whose services HQ could not create here first (`ReleaseCreationFailure`). */
  readonly creationFailures?: ReadonlyArray<ReleaseCreationFailure>;
  /** Each release's creation of services here, newest first, in whatever state HQ lists it. */
  readonly releaseCreations?: ReadonlyArray<ReleaseCreation>;
  /** A Stage's services whose newest creation did not go through. */
  readonly stageNotCreated?: ReadonlyArray<StageNotCreated>;
  /** The commit of the setup files the Stage selected, which adding a service there reads. */
  readonly recipeHead?: string;
  /** HQ bringing it up (`HqEnvironment.birth`). */
  readonly birth?: EnvironmentBirth | null | undefined;
  /** The services HQ stopped because its tier no longer declares them (`HqEnvironment.tierStops`). */
  readonly tierStops?: ReadonlyArray<TierStop> | undefined;
  /** A Zerops Stage's own source, rule and what it runs of each repository (`HqEnvironment.stage`). */
  readonly stage?: HqStage | undefined;
  /** The values a Stage waits for; absent where it lacks none. */
  readonly lacks?: StageLacks | undefined;
}

export type CanonicalGroupEnvironmentRowInput = GroupEnvironmentRowInput & HqEnvironmentIdentity;
type CanonicalGroupEnvironmentDeclaration = GroupEnvironment & HqEnvironmentIdentity;
export interface CanonicalGroupStops {
  readonly declarations: ReadonlyArray<CanonicalGroupEnvironmentDeclaration>;
  readonly environments: ReadonlyArray<CanonicalGroupEnvironmentRowInput>;
  /** Environments HQ sent that this build cannot read. */
  readonly unread: ReadonlyArray<UnreadEnvironment>;
}

/** What an application's recipe on `main` offers: the tiers a person can add, and where code lives. */
export interface AppRecipe {
  readonly tiers: ReadonlyArray<GroupEnvironmentTier>;
  /**
   * The repository each runtime builds from, by hostname, from the tiers' `buildFromGit` — never
   * the hostname: `appdev` builds `app`. A later tier names a hostname's repository over an earlier.
   */
  readonly repositories: ReadonlyMap<string, string>;
  /** The production tier's alone: what a release lists, each at its repository's `main` (C01). */
  readonly productionRepositories: ReadonlyMap<string, string>;
  /**
   * The setup each of those production runtimes builds with, by hostname: its `zeropsSetup`, else
   * its hostname (Zerops' import reference: `zeropsSetup` defaults to the service hostname).
   */
  readonly productionSetups: ReadonlyMap<string, string>;
  /** The services each tier on `main` declares, by hostname, in its order. */
  readonly declared: ReadonlyMap<GroupEnvironmentTier, ReadonlyArray<string>>;
}

/** `appdev` from `https://hq…/git/app-1/appdev.git`. */
function repositoryName(cloneUrl: string): string | undefined {
  const last = cloneUrl.replace(/\/+$/u, "").split("/").at(-1);
  if (last === undefined || last.length === 0) return undefined;
  return last.endsWith(".git") ? last.slice(0, -".git".length) : last;
}

/** The recipe's stage and production tiers as `main` holds them; `null` where it holds none. */
export function appRecipeOf(files: {
  readonly stage: string | null;
  readonly production: string | null;
}): AppRecipe {
  const tiers: Array<GroupEnvironmentTier> = [];
  const repositories = new Map<string, string>();
  const productionRepositories = new Map<string, string>();
  const productionSetups = new Map<string, string>();
  const declared = new Map<GroupEnvironmentTier, ReadonlyArray<string>>();
  for (const tier of ["stage", "production"] as const) {
    const file = files[tier];
    if (file === null) continue;
    tiers.push(tier);
    declared.set(
      tier,
      (recipeTierServices(file) ?? []).map((service) => service.hostname),
    );
    const setups = recipeTierSetups(file);
    for (const [hostname, cloneUrl] of recipeTierRepositories(file)) {
      const name = repositoryName(cloneUrl);
      if (name === undefined) continue;
      repositories.set(hostname, name);
      if (tier !== "production") continue;
      productionRepositories.set(hostname, name);
      productionSetups.set(hostname, setups.get(hostname) ?? hostname);
    }
  }
  return { tiers, repositories, productionRepositories, productionSetups, declared };
}

/**
 * Every environment HQ records for an application, in the order they were declared, in the shape
 * `environmentRowDisplay` takes: each service the account lists in its project, with what it runs and the
 * deploys HQ records for it by its hostname, then each service HQ records a deploy of that the
 * account does not list.
 *
 * Named by the Zerops project when the account can see it, and by HQ's name for it when it cannot:
 * an environment in a project this person may not read is still one the application has.
 */
export function canonicalEnvironmentRowInputsOf(input: {
  readonly environments: ReadonlyArray<CanonicalHqEnvironment | HqGitNavigationEnvironment>;
  readonly git?: GitDeliveryFacts;
  /** What each Zerops project is called, by id. */
  readonly projectNames: ReadonlyMap<ProjectId, string>;
  readonly services: ReadonlyArray<
    Omit<GroupEnvironmentService, "projectId"> & { readonly projectId: ProjectId }
  >;
  /** The version name each service runs, by service id. */
  readonly versions: ReadonlyMap<string, string>;
  /** The id of the version each service runs, by service id. */
  readonly activeVersions?: ReadonlyMap<string, string | null> | undefined;
  /** The repository each service is built from, by hostname (the tier's `buildFromGit`). */
  readonly repositories?: ReadonlyMap<string, string> | undefined;
  /** The services each tier declares (`AppRecipe.declared`); none while the recipe is unread. */
  readonly declared?: AppRecipe["declared"] | undefined;
  /** Whether HQ restarts the project's services after a value was saved (`service_restarts`). */
  readonly restarting?: ((projectId: ProjectId) => boolean) | undefined;
}): ReadonlyArray<CanonicalGroupEnvironmentRowInput> {
  const zerops = (
    value: CanonicalHqEnvironment | HqGitNavigationEnvironment,
  ): value is CanonicalHqEnvironment => value.target.kind === "zerops";
  return [...input.environments]
    .sort((left, right) => left.order - right.order)
    .map((environment) => {
      if (!zerops(environment))
        return {
          id: environment.id,
          target: environment.target,
          name: environment.name,
          tier: environment.tier,
          sources: environment.tier === "production" ? ("release" as const) : environment.sources,
          environment: environment.name,
          keyHeld: true,
          keyInvalid: false,
          services: [],
          git: gitDeliveryOf(environment, input.git),
          ...(environment.release === undefined ? {} : { release: environment.release }),
        };
      // The target dispatch precedes all Zerops joins and recipe/service/version reads.
      const deploys = jobsByService(environment);
      const listed = input.services.filter(
        (service) =>
          environment.target.kind === "zerops" &&
          service.projectId === environment.target.projectId,
      );
      const state = (hostname: string, serviceId?: string): EnvironmentServiceState => {
        const repository = input.repositories?.get(hostname);
        const appVersionName = serviceId === undefined ? undefined : input.versions.get(serviceId);
        const activeVersionId =
          serviceId === undefined ? undefined : input.activeVersions?.get(serviceId);
        const deploy = deploys.get(hostname);
        return {
          hostname,
          ...(repository === undefined ? {} : { repository }),
          ...(appVersionName === undefined ? {} : { appVersionName }),
          ...(serviceId === undefined ? {} : { serviceId }),
          ...(activeVersionId === undefined ? {} : { activeVersionId }),
          ...(deploy === undefined ? {} : { deploy }),
        };
      };
      // A service HQ deploys stands in the row before the account lists it: how its deploy went
      // is HQ's to say, whatever the account has read.
      const unlisted = [...deploys.keys()].filter(
        (hostname) => !listed.some((service) => service.hostname === hostname),
      );
      const recipeServices = input.declared?.get(environment.tier);
      const releaseFailures =
        environment.tier !== "production"
          ? []
          : environment.jobs.flatMap((job) =>
              job.kind === "deploy" &&
              job.cause === "release" &&
              job.ref !== null &&
              job.service !== null &&
              job.sha !== null &&
              jobFailed(job)
                ? [
                    {
                      tag: job.ref,
                      service: job.service,
                      sha: job.sha,
                      ...(job.state === "refused" ? { refused: true as const } : {}),
                    },
                  ]
                : [],
            );
      const named = new Set(environment.release?.jobs ?? []);
      const releaseJobs = environment.jobs.filter((job) => named.has(job.id));
      const creationFailures =
        environment.tier !== "production"
          ? []
          : environment.jobs.flatMap((job) =>
              job.kind === "delta" &&
              job.cause === "release" &&
              job.ref !== null &&
              (jobFailed(job) || job.state === "unresolved")
                ? [
                    {
                      tag: job.ref,
                      reason: creationReason(job.reason),
                      services: job.services ?? [],
                    },
                  ]
                : [],
            );
      const releaseCreations =
        environment.tier !== "production"
          ? []
          : environment.jobs.flatMap((job): ReadonlyArray<ReleaseCreation> => {
              if (job.kind !== "delta" || job.cause !== "release" || job.ref === null) return [];
              // One HQ skipped or replaced created nothing and failed at nothing: it says nothing.
              const state =
                job.state === "live"
                  ? "created"
                  : jobInFlight(job)
                    ? "creating"
                    : jobFailed(job) || job.state === "unresolved"
                      ? "failed"
                      : undefined;
              return state === undefined
                ? []
                : [
                    {
                      tag: job.ref,
                      state,
                      ...(job.state === "refused" ? { refused: true } : {}),
                      reason: creationReason(job.reason),
                      ...(job.deployKey === undefined ? {} : { deployKey: job.deployKey }),
                      services: job.services,
                      at: job.at,
                      endedAt: job.endedAt,
                    },
                  ];
            });
      const recipeHead = environment.stage?.selection.find(({ repo }) => repo === RECIPE_REPO)?.sha;
      const notCreated =
        environment.tier === "stage" ? stageNotCreatedOf(environment.jobs, recipeHead) : [];
      const missing = environment.stage?.missing;
      const lacks =
        missing === undefined || environment.target.kind !== "zerops"
          ? undefined
          : stageLacksOf(missing, input.restarting?.(environment.target.projectId) === true);
      return {
        id: environment.id,
        target: environment.target,
        name:
          (environment.target.kind === "zerops"
            ? input.projectNames.get(environment.target.projectId)
            : undefined) ?? environment.name,
        tier: environment.tier,
        sources: environment.tier === "production" ? "release" : environment.sources,
        environment: environment.name,
        keyHeld: environment.keyHeld,
        keyInvalid: environment.keyInvalid,
        services: [
          ...listed.map((service) => state(service.hostname, service.serviceId)),
          ...unlisted.map((hostname) => state(hostname)),
        ],
        ...(recipeServices === undefined ? {} : { recipeServices }),
        ...(environment.release === undefined ? {} : { release: environment.release }),
        ...(releaseJobs.length === 0 ? {} : { releaseJobs }),
        ...(releaseFailures.length === 0 ? {} : { releaseFailures }),
        ...(creationFailures.length === 0 ? {} : { creationFailures }),
        ...(releaseCreations.length === 0 ? {} : { releaseCreations }),
        ...(notCreated.length === 0 ? {} : { stageNotCreated: notCreated }),
        ...(recipeHead === undefined ? {} : { recipeHead }),
        ...(environment.tierStops === undefined ? {} : { tierStops: environment.tierStops }),
        ...(environment.stage === undefined ? {} : { stage: environment.stage }),
        ...(lacks === undefined ? {} : { lacks }),
        birth: environment.birth,
      };
    });
}

/** A Zerops project of an application, as its stops need it: the account's half. */
export interface GroupStopProject {
  readonly projectId: string;
  readonly name: string;
  /** Its role tag, which says which tier it fills before HQ records it as one. */
  readonly role?: ZeropsEnvironmentRole | undefined;
  /** Its runtime services — the ones that hold code HQ deploys. */
  readonly services: ReadonlyArray<{ readonly serviceId: string; readonly hostname: string }>;
}

/**
 * An application's stops from HQ's environments and what the account holds: each environment HQ
 * records, and a row that asks for each tier the recipe on `main` offers and no environment and no
 * project's role fills — none while the recipe is not read.
 */
export function canonicalGroupStopsOf(input: {
  readonly environments: Parameters<typeof canonicalEnvironmentRowInputsOf>[0]["environments"];
  readonly git?: GitDeliveryFacts;
  readonly projects: ReadonlyArray<
    Omit<GroupStopProject, "projectId"> & { readonly projectId: ProjectId }
  >;
  /** The version name each service runs, by service id. */
  readonly versions: ReadonlyMap<string, string>;
  /** The id of the version each service runs, by service id. */
  readonly activeVersions?: ReadonlyMap<string, string | null> | undefined;
  readonly recipe: AppRecipe | undefined;
  /** Environments HQ sent that this build cannot read. */
  readonly unread?: ReadonlyArray<UnreadEnvironment>;
  readonly restarting?: Parameters<typeof canonicalEnvironmentRowInputsOf>[0]["restarting"];
}): CanonicalGroupStops {
  const { recipe } = input;
  const hasZerops = input.environments.some((environment) => environment.target.kind === "zerops");
  const declarations = input.environments.map(
    (environment): CanonicalGroupEnvironmentDeclaration => ({
      name: environment.name,
      tier: environment.tier,
      id: environment.id,
      target: environment.target,
      sources: environment.tier === "production" ? "release" : environment.sources,
    }),
  );
  return {
    declarations,
    unread: input.unread ?? [],
    environments: canonicalEnvironmentRowInputsOf({
      environments: input.environments,
      ...(input.git === undefined ? {} : { git: input.git }),
      projectNames: new Map(
        hasZerops ? input.projects.map((project) => [project.projectId, project.name]) : [],
      ),
      services: hasZerops
        ? input.projects.flatMap((project) =>
            project.services.map((service) => ({ projectId: project.projectId, ...service })),
          )
        : [],
      versions: hasZerops ? input.versions : new Map(),
      activeVersions: hasZerops ? input.activeVersions : undefined,
      repositories: recipe?.repositories,
      declared: recipe?.declared,
      restarting: input.restarting,
    }),
  };
}

/**
 * A production deploy that failed — the build's own failure, or HQ's refusal — as a release's: the
 * job its rollout asked for (`cause: "release"`, `ref` its tag), or the job of the commit under way
 * it left the service out for (`ReleaseRollout.leftOut`).
 */
export interface ReleaseDeployFailure {
  /** The release whose rollout asked for it, or waited on it. */
  readonly tag: string;
  readonly service: string;
  readonly sha: string;
  /** HQ refused it at its one try: nothing was built, where a build's own failure ran one. */
  readonly refused?: true;
}

/** What production runs and where its deploys failed, as a release reads them. */
export interface ReleaseDeploys {
  /**
   * `{service hostname: sha}` production runs, never read from a release tag: whole or short as
   * the version's name spells it.
   */
  readonly production: ReadonlyMap<string, string>;
  /**
   * Failed jobs HQ lists for production, each with the release that asked for it. One whose commit
   * deploys again there is under way, not failed.
   */
  readonly failed: ReadonlyArray<ReleaseDeployFailure>;
  /** Each production's newest release rollout, as HQ told it (`productionRolloutOf`). */
  readonly rollouts: ReadonlyArray<ReleaseRollout | null | undefined>;
  /** Each production service's newest job, as HQ lists it (`releaseStalled`). */
  readonly jobs: ReadonlyArray<HqJob>;
}

/**
 * What *Release* compares production against, from the same snapshot the rows are built from.
 *
 * What production runs is the sha in a deployed version's name (`deployedCommit`)
 * and nothing else — not a branch head, which is what *should* be there, and not
 * the newest release tag, which is what HQ was asked to deploy rather than what
 * is running. A service whose name is not a commit has none: it was deployed by
 * hand, and a release listing a guess is a release HQ deploys.
 */
export function releaseDeploys(
  environments: ReadonlyArray<GroupEnvironmentRowInput>,
): ReleaseDeploys {
  const production = new Map<string, string>();
  const failed: Array<ReleaseDeployFailure> = [];
  const rollouts: Array<ReleaseRollout | null | undefined> = [];
  const jobs: Array<HqJob> = [];
  for (const environment of environments) {
    if (environment.tier !== "production") continue;
    rollouts.push(environment.release);
    if (environment.git !== undefined) {
      for (const [repo, sha] of environment.git.lastPushed) production.set(repo, sha);
      continue;
    }
    failed.push(
      ...(environment.releaseFailures ?? []).filter(
        ({ service, sha }) =>
          !environment.services.some(
            ({ hostname, deploy }) =>
              hostname === service &&
              deploy?.latest !== undefined &&
              deploy.latest.sha === sha &&
              jobInFlight(deploy.latest),
          ),
      ),
    );
    for (const service of environment.services) {
      const latest = service.deploy?.latest;
      if (latest !== undefined) jobs.push(latest);
      if (latest !== undefined && latest.sha !== null && jobFailed(latest)) {
        const tag =
          latest.cause === "release"
            ? latest.ref
            : environment.release?.leftOut.some((left) => left.job === latest.id) === true
              ? environment.release.tag
              : null;
        if (
          tag !== null &&
          !failed.some(
            (job) => job.tag === tag && job.service === service.hostname && job.sha === latest.sha,
          )
        )
          failed.push({
            tag,
            service: service.hostname,
            sha: latest.sha,
            ...(latest.state === "refused" ? { refused: true as const } : {}),
          });
      }
      const sha = deployedCommit(service.appVersionName);
      if (sha === undefined || production.has(service.hostname)) continue;
      production.set(service.hostname, sha);
    }
  }
  return { production, failed, rollouts, jobs };
}

/**
 * The one word beside a deploy's dot — never a sentence, never "configured"
 * (design system R5).
 *
 * `undefined` for a neutral environment: nothing has been deployed there, or
 * HQ records no deploy of it to tell how it went, and a word invented for
 * either would be the screen guessing.
 */
export function deployWord(tone: GroupRowTone): string | undefined {
  switch (tone) {
    case "good":
      return "Deployed";
    case "pending":
      return "Deploying…";
    case "bad":
      return "Failed";
    case "neutral":
      return undefined;
  }
}
