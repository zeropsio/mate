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
import type { EnvironmentServiceState, GroupRowTone } from "./groupRows.ts";
import type { ZeropsEnvironmentRole } from "./groups.ts";
import {
  type CanonicalHqEnvironment,
  type HqJob,
  type UnreadEnvironment,
  standingJobs,
} from "./hq/environments.ts";
import { deployStand, deployWhy } from "./hq/deployEnd.ts";
import { deployFollowText } from "./hq/deployAnswer.ts";
import { notBuildableWords } from "./hq/refusals.ts";
import { readTierFacts, type RecipeTierRead } from "@t3tools/shared/hqRecipe";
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

type CreationEnd = "failed" | "not-known";

function creationOf(job: HqJob) {
  const stand = deployStand(job);
  if (stand === "skipped" || stand === "gave-way") return undefined;
  const state: ReleaseCreation["state"] =
    stand === "live"
      ? "created"
      : stand === "moving"
        ? "creating"
        : stand === "unknown"
          ? "not-known"
          : "failed";
  return {
    state,
    refused: stand === "refused",
    reason: stand === "unknown" ? deployFollowText(job) : creationReason(deployWhy(job)),
  };
}

/** A service whose creation failed or whose outcome HQ cannot confirm. */
export interface StageNotCreated {
  readonly state: CreationEnd;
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
  /** How its creation stands is newer than this build: it may be under way, so nothing adds it. */
  readonly unread?: true;
}

/** What a Stage's creations left out: each service by the newest one that names it. */
function stageNotCreatedOf(
  jobs: ReadonlyArray<HqJob>,
  recipeHead: string | undefined,
): ReadonlyArray<StageNotCreated> {
  const deltas = jobs
    .filter((job) => job.kind === "delta")
    .toSorted((left, right) => Date.parse(right.at) - Date.parse(left.at));
  const seen = new Set<string>();
  const notCreated: Array<StageNotCreated> = [];
  for (const job of deltas) {
    const creation = creationOf(job);
    if (creation === undefined) continue;
    const changed = job.recipe != null && recipeHead !== undefined && job.recipe !== recipeHead;
    for (const left of job.unbuildable ?? []) {
      if (seen.has(left.hostname)) continue;
      seen.add(left.hostname);
      notCreated.push({
        state: "failed",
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
      if (creation.state === "failed" || creation.state === "not-known")
        notCreated.push({
          state: creation.state,
          service,
          jobId: job.id,
          refused: creation.refused,
          reason: creation.reason,
          ...(job.state === "unknown" ? { unread: true } : {}),
        });
    }
  }
  return notCreated;
}

/** What no release created: its newest creation failed, and no later deploy of it reached Zerops. */
function neverCreatedOf(
  creations: ReadonlyArray<ReleaseCreation>,
  deploys: ReturnType<typeof standingJobs>,
): ReadonlyArray<string> {
  const newest = new Map<string, ReleaseCreation>();
  for (const creation of creations)
    for (const service of creation.services ?? []) {
      const held = newest.get(service);
      if (held === undefined || Date.parse(creation.at) > Date.parse(held.at))
        newest.set(service, creation);
    }
  return [...newest].flatMap(([service, { state, at }]) => {
    const latest = deploys.get(service)?.deploy?.latest;
    const deployedSince = latest?.appVersionId != null && Date.parse(latest.at) > Date.parse(at);
    return (state === "failed" || state === "not-known") && !deployedSince ? [service] : [];
  });
}

/** A release whose creation failed or whose outcome HQ cannot confirm. */
export interface ReleaseCreationFailure {
  readonly state: CreationEnd;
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
  readonly state: "creating" | "created" | CreationEnd;
  /** HQ refused it: Zerops was never asked. */
  readonly refused?: true;
  /** HQ's words for a creation that failed, where they say something (`creationReason`). */
  readonly reason: string | undefined;
  /** Why HQ would not use production's deploy key, where that stopped it (its job's `deployKey`). */
  readonly deployKey?: NonNullable<HqJob["deployKey"]>;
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
  /** Another organization has its project now, since HQ first heard so. */
  readonly elsewhereSince?: string | undefined;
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
  readonly head?: string | undefined;
  readonly tiers: ReadonlyArray<GroupEnvironmentTier>;
  readonly stageRepositories: ReadonlyMap<string, string>;
  /** The production tier's alone: what a release lists, each at its repository's `main` (C01). */
  readonly productionRepositories: ReadonlyMap<string, string>;
  readonly productionSetups: ReadonlyMap<string, string>;
  /** The services each tier on `main` declares, by hostname, in its order. */
  readonly declared: ReadonlyMap<GroupEnvironmentTier, ReadonlyArray<string>>;
}

export function appRecipeOf(files: {
  readonly stage?: RecipeTierRead;
  readonly production?: RecipeTierRead;
}): AppRecipe | undefined {
  let head: string | undefined;
  const tiers: Array<GroupEnvironmentTier> = [];
  const stageRepositories = new Map<string, string>();
  const productionRepositories = new Map<string, string>();
  const productionSetups = new Map<string, string>();
  const declared = new Map<GroupEnvironmentTier, ReadonlyArray<string>>();
  for (const tier of ["stage", "production"] as const) {
    const file = files[tier];
    if (file === undefined) return undefined;
    if (file.state === "absent") continue;
    if (head !== undefined && head !== file.mainHead) return undefined;
    head = file.mainHead;
    const facts = readTierFacts(file.tierFacts);
    if (facts === undefined) return undefined;
    if (facts.services.length === 0) continue;
    tiers.push(tier);
    declared.set(
      tier,
      facts.services.map(({ hostname }) => hostname),
    );
    for (const service of facts.services) {
      if (service.role !== "app") continue;
      if (tier === "stage") {
        stageRepositories.set(service.hostname, service.repo);
        continue;
      }
      productionRepositories.set(service.hostname, service.repo);
      productionSetups.set(service.hostname, service.setup);
    }
  }
  return { head, tiers, stageRepositories, productionRepositories, productionSetups, declared };
}

/**
 * Every environment HQ records for an application, in the order they were declared, in the shape
 * `environmentRowDisplay` takes: each service the account lists in its project, with what it runs and the
 * deploys HQ records for it by its hostname, then each service HQ records a deploy of that the
 * account does not list: one not listed yet, or one never created, whose failure still stands.
 * A service that was there and is gone from Zerops is in no row.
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
  readonly recipe?: AppRecipe | undefined;
  /** Whether HQ restarts the project's services after a value was saved (`service_restarts`). */
  readonly restarting?: ((projectId: ProjectId) => boolean) | undefined;
  /** The services Zerops answers are gone, by environment (`placedServicesGone`). */
  readonly gone?: Readonly<Record<string, ReadonlyArray<string>>> | undefined;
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
      const deploys = standingJobs(environment);
      const listed = input.services.filter(
        (service) =>
          environment.target.kind === "zerops" &&
          service.projectId === environment.target.projectId,
      );
      const { recipe } = input;
      const repositories =
        environment.tier === "stage" ? recipe?.stageRepositories : recipe?.productionRepositories;
      const state = (hostname: string, serviceId?: string): EnvironmentServiceState => {
        const repository = repositories?.get(hostname);
        const appVersionName = serviceId === undefined ? undefined : input.versions.get(serviceId);
        const activeVersionId =
          serviceId === undefined ? undefined : input.activeVersions?.get(serviceId);
        const { deploy, left } = deploys.get(hostname) ?? {};
        return {
          hostname,
          ...(repository === undefined ? {} : { repository }),
          ...(appVersionName === undefined ? {} : { appVersionName }),
          ...(serviceId === undefined ? {} : { serviceId }),
          ...(activeVersionId === undefined ? {} : { activeVersionId }),
          ...(deploy === undefined ? {} : { deploy }),
          ...(left === true ? { left } : {}),
        };
      };
      const recipeServices = recipe?.declared.get(environment.tier);
      const named = new Set(environment.release?.jobs ?? []);
      const releaseJobs = environment.jobs.filter((job) => named.has(job.id));
      const releaseCreations =
        environment.tier !== "production"
          ? []
          : environment.jobs.flatMap((job): ReadonlyArray<ReleaseCreation> => {
              if (job.kind !== "delta" || job.cause !== "release" || job.ref === null) return [];
              const creation = creationOf(job);
              if (creation === undefined) return [];
              return [
                {
                  tag: job.ref,
                  state: creation.state,
                  ...(creation.refused ? { refused: true } : {}),
                  reason: creation.reason,
                  ...(job.deployKey === undefined ? {} : { deployKey: job.deployKey }),
                  services: job.services,
                  at: job.at,
                  endedAt: job.endedAt,
                },
              ];
            });
      const creationFailures = releaseCreations.flatMap(
        ({ tag, state, reason, services }): ReadonlyArray<ReleaseCreationFailure> =>
          state === "failed" || state === "not-known"
            ? [{ tag, state, reason, services: services ?? [] }]
            : [],
      );
      const recipeHead = environment.stage?.selection.find(({ repo }) => repo === RECIPE_REPO)?.sha;
      const notCreated =
        environment.tier === "stage" ? stageNotCreatedOf(environment.jobs, recipeHead) : [];
      const neverCreated = new Set(
        environment.tier === "stage"
          ? notCreated.map(({ service }) => service)
          : neverCreatedOf(releaseCreations, deploys),
      );
      const gone = new Set(
        (input.gone?.[environment.id] ?? []).filter((name) => !neverCreated.has(name)),
      );
      // A service HQ deploys stands in the row before the account lists it: how its deploy went
      // is HQ's to say, whatever the account has read.
      const unlisted = [...deploys.keys()].filter(
        (hostname) =>
          !gone.has(hostname) && !listed.some((service) => service.hostname === hostname),
      );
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
        ...(environment.elsewhereSince === undefined
          ? {}
          : { elsewhereSince: environment.elsewhereSince }),
        services: [
          ...listed.map((service) => state(service.hostname, service.serviceId)),
          ...unlisted.map((hostname) => state(hostname)),
        ],
        ...(recipeServices === undefined ? {} : { recipeServices }),
        ...(environment.release === undefined ? {} : { release: environment.release }),
        ...(releaseJobs.length === 0 ? {} : { releaseJobs }),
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
  readonly gone?: Parameters<typeof canonicalEnvironmentRowInputsOf>[0]["gone"];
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
      recipe,
      restarting: input.restarting,
      gone: input.gone,
    }),
  };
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
