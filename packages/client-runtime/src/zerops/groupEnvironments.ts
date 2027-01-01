/**
 * *Add stage* and *Add production* — what makes a Zerops project an environment of its
 * application (guide 5.2, SPEC §3.2b), and what says one is half-made.
 *
 * An environment is a Zerops project created from a tier, attached to its application in the
 * organization's HQ as its stage or production — HQ records the environment with the attach, its
 * name, its sources and its place in the order — and keyed: the deploy token HQ mints and deploys
 * it with (`deployToken.ts`).
 *
 * ## Public access
 *
 * Not here. `enable-subdomain-access` is refused before there is code (measured), so it is turned
 * on after the first deploy (5.2).
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module groupEnvironments
 */

import type { HqPlacement } from "./hq/placement.ts";
import type { ZeropsRegistry } from "./hq/registry.ts";
import { projectNameInApp, readZeropsMembership } from "./groups.ts";
import type { ZeropsEnvironmentRole } from "./groups.ts";
import { environmentKeyed } from "./deployToken.ts";
import { deploymentReadFailed, type Deployment } from "./flow/deployment.ts";
import type { Shown } from "./knowledge/known.ts";
import { PRODUCTION_SETTING_UP } from "./groupFlow.ts";
import { keptFor } from "./keptFor.ts";
import { changesCountWords } from "./projectAttention.ts";
import { STAGE_SETTING_UP } from "./stopComing.ts";

/** What a group environment is: a stage, or the one production. */
export type GroupEnvironmentTier = "stage" | "production";

/**
 * The tier a project's role puts it in, as HQ places it (`readZeropsMembership`), or `undefined`
 * for a role that is not an environment of the group — a Mate's own project is `dev`.
 */
function environmentTierForRole(
  role: ZeropsEnvironmentRole | undefined,
): GroupEnvironmentTier | undefined {
  return role === "stage" ? "stage" : role === "prod" ? "production" : undefined;
}

/** An environment of an application, as HQ records it: its name, tier, project and sources. */
export interface GroupEnvironment {
  readonly name: string;
  readonly tier: GroupEnvironmentTier;
  /**
   * The branches that feed it, or the literal `release` for a production —
   * the newest approved `v*` tag and nothing else.
   */
  readonly sources: ReadonlyArray<string> | "release";
}

/**
 * A stage or a production the account holds that its application does not know in full: not
 * placed in HQ as that kind, held as no environment, or — for a person who may keep it — keyed
 * with no deploy token that works (main E07: an environment made before a deploy has none, and HQ
 * deploys nothing to it until somebody who may opens the page), or left unattached by an
 * `environment` operation that failed. *Finish setting up* is one HQ start: `deploy_key` for an
 * attached environment, `environment` with its project for an unattached one.
 */
export interface HalfMadeGroupEnvironment {
  readonly groupId: string;
  readonly projectId: string;
  /** Its name in the account's Zerops list, which HQ names the environment after. */
  readonly projectName: string;
  readonly tier: GroupEnvironmentTier;
  /** HQ already places this project as its tier; finishing must preserve that placement. */
  readonly registered: boolean;
  /** The environment's name at HQ, where HQ holds the environment: what its key is set up by. */
  readonly environmentName?: string;
}

export function halfMadeGroupEnvironments(input: {
  readonly projects: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    /** Where HQ places it (`ZeropsProject.hq`). */
    readonly hq?: HqPlacement | undefined;
  }>;
  readonly registry: ZeropsRegistry;
  /**
   * Per group, the environments HQ holds for it. A group missing here has not had them said:
   * nothing is half-made in it yet.
   */
  readonly environments: ReadonlyMap<
    string,
    ReadonlyArray<{
      readonly projectId: string;
      readonly name: string;
      readonly keyHeld: boolean;
      readonly keyInvalid: boolean;
    }>
  >;
  /** Whether HQ's rule lets this person keep a project's deploy key (`deploy_key`). */
  readonly mayKey: (projectId: string) => boolean;
  /** Whether an HQ birth holds the project: its Mate's operation makes it, never half made. */
  readonly born?: (projectId: string) => boolean;
  /**
   * Whether the application holds an open environment operation (`environment`, `deploy_key`,
   * `put_live`): what it has not done yet is its own to do, never half made.
   */
  readonly operating?: (groupId: string) => boolean;
}): ReadonlyArray<HalfMadeGroupEnvironment> {
  const out: Array<HalfMadeGroupEnvironment> = [];
  for (const project of input.projects) {
    if (input.born?.(project.id) === true) continue;
    const membership = readZeropsMembership(project);
    if (membership.groupId === undefined) continue;
    if (input.operating?.(membership.groupId) === true) continue;
    const tier = environmentTierForRole(membership.role);
    if (tier === undefined) continue;
    const group = input.registry.groups.find((entry) => entry.groupId === membership.groupId);
    if (group === undefined) continue;
    const environments = input.environments.get(membership.groupId);
    if (environments === undefined) continue;
    const registered = group.projects.some(
      (entry) => entry.projectId === project.id && entry.kind === tier,
    );
    const environment = environments.find((entry) => entry.projectId === project.id);
    const keyed =
      environment !== undefined && (environmentKeyed(environment) || !input.mayKey(project.id));
    if (registered && keyed) continue;
    out.push({
      groupId: membership.groupId,
      projectId: project.id,
      projectName: project.name,
      tier,
      registered,
      ...(environment === undefined ? {} : { environmentName: environment.name }),
    });
  }
  return out;
}

/**
 * What a tier the application does not have says, on its card and its slot: never the words of one
 * declared with nothing deployed in it ("Not released yet").
 */
export const ENVIRONMENT_NOT_ADDED = "Not added";
/** A slot's line where the recipe on `main` does not hold the tier yet: the Mate composes it. */
const ENVIRONMENT_AWAITS_RECIPE = "Waiting for the Mate's recipe";

/** What the production row says beside its state, and whether *Review release* stands with it. */
export interface ProductionNote {
  readonly text: string;
  readonly review: boolean;
}

/** An environment of an application in any state: held by HQ, made but not attached, or being made. */
export interface HeldEnvironment {
  /** Opaque: today its Zerops project's id. */
  readonly id: string;
  readonly tier: GroupEnvironmentTier;
}

/**
 * What an application holds of each tier, in any state — HQ's record, a project the account made
 * as one that HQ does not know in full, a creation under way, a Mate that is also the stage
 * (`devstage`) — each counted once by its id (§9.6, §9.11).
 */
export function heldTiers(environments: ReadonlyArray<HeldEnvironment>): {
  readonly stages: number;
  readonly production: boolean;
} {
  const byId = new Map(environments.map((entry) => [entry.id, entry.tier] as const));
  const tiers = [...byId.values()];
  return {
    stages: tiers.filter((tier) => tier === "stage").length,
    production: tiers.includes("production"),
  };
}

/**
 * The one rule for whether a stage may be added to an application — every door (the projects
 * page's menu, the sidebar's, the Environments section, the question after a first merge) asks it.
 * HQ offers it to this person (`add_stage`: its `attach` rule, its empty place among the
 * application's live projects); the recipe on `main` holds a stage; and no stage stands here that
 * HQ does not hold yet — a creation under way, a half-made project, a Mate that is also the stage.
 * A production is HQ's verdict alone (`productionOffer`).
 */
export function environmentAddable(input: {
  readonly recipeRead: boolean;
  /** The tiers the recipe on `main` holds. */
  readonly recipeTiers: ReadonlyArray<GroupEnvironmentTier>;
  /** HQ offers this person a stage (`add_stage`). */
  readonly offered: boolean;
  /** HQ offers direct Git setup; it needs no Zerops recipe. */
  readonly gitOffered?: boolean;
  readonly held: ReturnType<typeof heldTiers>;
}): boolean {
  const zerops = input.offered && input.recipeRead && input.recipeTiers.includes("stage");
  if (!zerops && input.gitOffered !== true) return false;
  return input.held.stages === 0;
}

/** The tiers HQ offers this person to add (`add_stage` / `add_production`, `add_git_environment`). */
export interface EnvironmentOffers {
  readonly stage: boolean;
  readonly production: boolean;
  /** HQ offers direct Git setup; it needs no Zerops recipe. */
  readonly git?: boolean;
  /** The Zerops path alone, where Git setup is offered beside it. */
  readonly zerops?: { readonly stage?: boolean; readonly production: boolean };
  /**
   * HQ's Put live verdict where it refuses this reader production: its sentence, naming who can
   * or saying nothing is merged yet, and its code.
   */
  readonly productionRefusal?: { readonly reason: string; readonly code: string } | undefined;
  /** What holds each press now, in HQ's words (`add_stage`, `put_live`): it stays in its place. */
  readonly held?:
    | { readonly stage?: string | undefined; readonly production?: string | undefined }
    | undefined;
  /** Why the last press of each was not taken, where its answer came late: it is offered again. */
  readonly refused?:
    | { readonly stage?: string | undefined; readonly production?: string | undefined }
    | undefined;
}

/**
 * Everything an application's environments are told from, gathered once for every surface that
 * draws or offers one (the projects page's card and ···, the sidebar's menu, the *Environments*
 * section, the question after a first merge).
 */
export interface ApplicationEnvironmentFacts {
  /** The application's environments as HQ records them. */
  readonly environments: ReadonlyArray<
    HeldEnvironment & {
      readonly target?: import("@t3tools/shared/hqEnvironment").HqEnvironmentIdentity["target"];
    }
  >;
  /**
   * The account's projects of the application placed as a stage or a production, HQ recording the
   * environment or not (a half-made one, one a press still writes).
   */
  readonly listed?: ReadonlyArray<HeldEnvironment> | undefined;
  /** Mates that are also the stage (`devstage`). */
  readonly devstages: ReadonlyArray<{ readonly id: string; readonly name: string }>;
  /** Creations the platform accepted and the listing does not hold yet (the group tree's `pending`). */
  readonly pending: ReadonlyArray<HeldEnvironment>;
  /** The tiers the recipe on `main` holds; meaningful once `recipeRead`. */
  readonly recipeTiers: ReadonlyArray<GroupEnvironmentTier>;
  /** Whether the recipe is read: until it is, no tier is offered or said to wait for it. */
  readonly recipeRead: boolean;
  /** What HQ offers this person; `null` before it says, and nothing is offered on a guess. */
  readonly offered: EnvironmentOffers | null;
}

/**
 * What production's slot offers the person reading, the one answer both doors draw (the overview
 * card's Production row and the project page's): *Put live*; the same press held with what holds
 * it now (`held`); who can, where HQ refuses this
 * reader, in its own words (its Put live verdict's `reason`, navigation's `putLive`); nothing
 * to put live yet, where that verdict says nothing is merged (`nothing_merged`); or nothing, where
 * production is held or HQ sends no verdict. HQ's verdict alone decides the rest: it refuses where
 * production's setup files hold no production, and allows beside a production outside Mate, which
 * Put live replaces.
 */
export type ProductionOffer =
  | { readonly kind: "none" }
  /** `refused`: why the last press was not taken. */
  | { readonly kind: "offered"; readonly refused?: string }
  | { readonly kind: "held" | "refused" | "nothing-yet"; readonly reason: string };

/** What an application holds of each tier and what may be added to it: one answer, every surface. */
interface ApplicationEnvironments {
  /** Everything it holds, in any state, each once. */
  readonly held: ReadonlyArray<HeldEnvironment>;
  /** The held tiers, including creations and Mates that also serve as Stage. */
  readonly tiers: ReturnType<typeof heldTiers>;
  /** Whether a stage may be added. */
  readonly stageAddable: boolean;
  /** What holds adding one now, in the reader's words. */
  readonly stageHeld?: string | undefined;
  /** Why the last one was not added, while it is offered again. */
  readonly stageRefused?: string | undefined;
  /** What production's slot offers (`ProductionOffer`): *Put live* is how production is added. */
  readonly production: ProductionOffer;
  /** What an absent stage's slot says: not added, or waiting for the recipe to hold it. */
  readonly stageAbsentLine: string;
  /** Mates that are also the stage, each with the line its Stage row says. */
  readonly devstages: ReadonlyArray<{ readonly id: string; readonly line: string }>;
}

/**
 * The account's projects of an application as its environments' facts read them: each placed as a
 * stage or a production, and each Mate that is also the stage (`devstage`), by its name in the app.
 */
export function listedEnvironmentsOf(
  groupId: string,
  projects: ReadonlyArray<{
    readonly id: string;
    readonly name: string;
    readonly hq?: HqPlacement | undefined;
  }>,
): Pick<ApplicationEnvironmentFacts, "listed" | "devstages"> {
  return listedByApp(projects).get(groupId) ?? NONE_LISTED;
}

type ListedEnvironments = Pick<ApplicationEnvironmentFacts, "listed" | "devstages">;

const NONE_LISTED: ListedEnvironments = { listed: [], devstages: [] };

const listedByApp = keptFor(
  (
    projects: Parameters<typeof listedEnvironmentsOf>[1],
  ): ReadonlyMap<string, ListedEnvironments> => {
    const byApp = new Map<
      string,
      { listed: Array<HeldEnvironment>; devstages: Array<{ id: string; name: string }> }
    >();
    for (const project of projects) {
      const { groupId, role } = readZeropsMembership(project);
      if (groupId === undefined) continue;
      let app = byApp.get(groupId);
      if (app === undefined) byApp.set(groupId, (app = { listed: [], devstages: [] }));
      if (role === "devstage")
        app.devstages.push({ id: project.id, name: projectNameInApp(project) });
      const tier = environmentTierForRole(role);
      if (tier !== undefined) app.listed.push({ id: project.id, tier });
    }
    return byApp;
  },
);

/**
 * The one projection of an application's environments: what it holds — HQ's record (a Zerops one
 * by its project), the account's projects placed as a tier, a Mate that is also the stage, a
 * creation under way — and which tier may be added: a stage by the one rule
 * (`environmentAddable`), a production by HQ's verdict (`productionOffer`).
 */
export function applicationEnvironments(
  facts: ApplicationEnvironmentFacts,
): ApplicationEnvironments {
  const held: ReadonlyArray<HeldEnvironment> = [
    ...facts.environments.map(({ id, tier, target }) => ({
      id: target?.kind === "zerops" ? target.projectId : id,
      tier,
    })),
    ...(facts.listed ?? []),
    ...facts.devstages.map(({ id }) => ({ id, tier: "stage" as const })),
    ...facts.pending,
  ];
  const tiers = heldTiers(held);
  const recorded = new Set(
    facts.environments.map(({ id, target }) => (target?.kind === "zerops" ? target.projectId : id)),
  );
  const { offered } = facts;
  const stageAddable =
    offered !== null &&
    environmentAddable({
      recipeRead: facts.recipeRead,
      recipeTiers: facts.recipeTiers,
      offered: offered.zerops === undefined ? offered.stage : offered.zerops.stage === true,
      gitOffered: offered.git === true,
      held: tiers,
    });
  return {
    held,
    tiers,
    stageAddable,
    stageHeld: offered?.held?.stage,
    stageRefused: offered?.refused?.stage,
    production: productionOffer({ held: tiers, offered }),
    stageAbsentLine:
      offered?.git !== true && facts.recipeRead && !facts.recipeTiers.includes("stage")
        ? ENVIRONMENT_AWAITS_RECIPE
        : ENVIRONMENT_NOT_ADDED,
    // A devstage HQ records as a Stage (its environment, tier stage) is that Stage's row; only one
    // HQ does not record stands as a Mate deploying the stage itself.
    devstages: facts.devstages
      .filter(({ id }) => !recorded.has(id))
      .map(({ id, name }) => ({ id, line: `${name} — deployed by its agent` })),
  };
}

/** HQ's Put live verdict's code where nothing is merged to put live yet. */
const NOTHING_MERGED = "nothing_merged";

/** Production's slot offers nothing: held, or HQ has not said. */
export const NO_PRODUCTION_OFFER: ProductionOffer = { kind: "none" };

/**
 * The one rule for production's slot (`ProductionOffer`), over HQ's verdicts alone: none while
 * production is held or HQ has not said; nothing to put live yet where its Put live verdict
 * says nothing is merged; *Put live* where it allows the reader, held while something passing holds
 * it; else who can, in HQ's words,
 * or nothing where HQ sends no verdict.
 */
export function productionOffer(input: {
  readonly held: ReturnType<typeof heldTiers>;
  readonly offered: EnvironmentOffers | null;
}): ProductionOffer {
  if (input.held.production || input.offered === null) return NO_PRODUCTION_OFFER;
  const zerops = input.offered.zerops?.production ?? input.offered.production;
  const refusal = input.offered.productionRefusal;
  if (refusal?.code === NOTHING_MERGED) return { kind: "nothing-yet", reason: refusal.reason };
  const held = input.offered.held?.production;
  if (zerops && held !== undefined) return { kind: "held", reason: held };
  const refused = input.offered.refused?.production;
  if (zerops) return { kind: "offered", ...(refused === undefined ? {} : { refused }) };
  return refusal === undefined ? NO_PRODUCTION_OFFER : { kind: "refused", reason: refusal.reason };
}

/**
 * One row of an application's *Environments* section. An environment is keyed by an opaque `id`
 * (today its Zerops project's), never assumed to be a Zerops project here, so a production that
 * is delivered another way fits the same rows (MODEL §8).
 */
export type EnvironmentSlotRow =
  | {
      readonly kind: "environment";
      readonly tier: GroupEnvironmentTier;
      readonly id: string;
      /** Production only: where its releases stand, when that is worth a line. */
      readonly note: ProductionNote | undefined;
    }
  /** A Mate that is also the application's stage: the agent deploys there, HQ does not. */
  | { readonly kind: "devstage"; readonly id: string; readonly line: string }
  /**
   * An environment whose creation is under way and HQ does not hold yet: it stands in the tier's
   * place, so the tier is never offered a second time (§9.6).
   */
  | {
      readonly kind: "creating";
      readonly tier: GroupEnvironmentTier;
      readonly id: string;
      readonly line: string;
    }
  /**
   * A project made as the tier that HQ does not hold in full (not attached, its key not kept):
   * the tier is not absent, and *Finish setup* is what completes it.
   */
  | {
      readonly kind: "half-made";
      readonly tier: GroupEnvironmentTier;
      readonly id: string;
      readonly line: string;
      /** Whether *Finish setup* stands on it: finishing it is this person's. */
      readonly finish: boolean;
      /** Something holds its press now; `line` says what. */
      readonly held?: true;
    }
  /** A tier nobody added: quiet, never a step, a dot or a count. */
  | {
      readonly kind: "slot";
      readonly tier: GroupEnvironmentTier;
      readonly name: string;
      readonly line: string;
      /** Whether *Add* stands on it (`environmentAddable`): a stage's. */
      readonly add: boolean;
    };

/** What production runs, as the section reads it. */
type ProductionRuns = "unknown" | "empty" | "deploying" | "running";

/** A half-made environment's line. */
const ENVIRONMENT_UNFINISHED = "Setup isn't finished";

/**
 * The *Environments* section of an application, drawn once HQ's environments are read: its stages
 * (and a Mate that serves as one), a slot for the stage when it has none, and production or its
 * slot. Stage and production are peers (P3): either, both or neither may exist, and neither waits
 * on the other.
 */
export function environmentSlots(
  input: ApplicationEnvironmentFacts & {
    /**
     * Projects made as a tier that HQ does not hold in full (`halfMadeGroupEnvironments`), each with
     * whether finishing it is this person's and what holds that now (`finishOffer`).
     */
    readonly halfMade: ReadonlyArray<
      HeldEnvironment & { readonly finish: boolean; readonly held?: string | undefined }
    >;
    /** What production runs: nothing (`empty`), a deploy under way, a release, or not known. */
    readonly productionRuns: ProductionRuns;
    /** The changes merged and waiting for production, as the release counts them. */
    readonly waiting: {
      readonly count: number;
      readonly atLeast: boolean;
      readonly changeCount?: number | undefined;
    };
    /** Whether `main` holds code; `undefined` where it is not known. */
    readonly mainHasCode: boolean | undefined;
    /** Whether *Review release* is offered to this person (the release gate allows). */
    readonly releaseAvailable: boolean;
    /** The release tag on its way to production. */
    readonly releasing: string | undefined;
    /** The release that one rolls production back to, where it is a roll back. */
    readonly rollsBackTo?: string | undefined;
  },
): ReadonlyArray<EnvironmentSlotRow> {
  const heldIds = new Set(
    input.environments.flatMap((entry) =>
      entry.target === undefined
        ? [entry.id]
        : entry.target.kind === "zerops"
          ? [entry.target.projectId]
          : [],
    ),
  );
  // HQ's record stands in for a creation or a half-made project it now holds.
  const pending = input.pending.filter((entry) => !heldIds.has(entry.id));
  const halfMade = input.halfMade.filter(
    (entry) => !heldIds.has(entry.id) && !pending.some((other) => other.id === entry.id),
  );
  // A project placed as its tier that HQ does not record and nothing calls half-made yet: a press
  // still writes it, so it stands as being set up.
  const shown = new Set([
    ...heldIds,
    ...pending.map(({ id }) => id),
    ...halfMade.map(({ id }) => id),
  ]);
  const writing = [...pending, ...(input.listed ?? []).filter((entry) => !shown.has(entry.id))];
  const { stageAddable, stageAbsentLine, devstages } = applicationEnvironments({
    ...input,
    // A half-made project is the account's, placed as its tier.
    listed: [...(input.listed ?? []), ...halfMade],
  });
  // Production's empty slot is put live from its own row (`ProductionOffer`), never added here.
  const slot = (tier: GroupEnvironmentTier): EnvironmentSlotRow => ({
    kind: "slot",
    tier,
    name: tier === "stage" ? "Stage" : "Production",
    line: tier === "stage" ? stageAbsentLine : ENVIRONMENT_NOT_ADDED,
    add: tier === "stage" && stageAddable,
  });
  const coming = (tier: GroupEnvironmentTier): ReadonlyArray<EnvironmentSlotRow> => [
    ...writing
      .filter((entry) => entry.tier === tier)
      .map((entry): EnvironmentSlotRow => ({
        kind: "creating",
        tier,
        id: entry.id,
        line: tier === "stage" ? STAGE_SETTING_UP : PRODUCTION_SETTING_UP,
      })),
    ...halfMade
      .filter((entry) => entry.tier === tier)
      .map((entry): EnvironmentSlotRow => ({
        kind: "half-made",
        tier,
        id: entry.id,
        line: entry.held ?? ENVIRONMENT_UNFINISHED,
        finish: entry.finish,
        ...(entry.held === undefined ? {} : { held: true as const }),
      })),
  ];
  const production = input.environments.find((entry) => entry.tier === "production");
  const rows: Array<EnvironmentSlotRow> = [
    ...input.environments
      .filter((entry) => entry.tier === "stage")
      .map(({ id, tier }): EnvironmentSlotRow => ({
        kind: "environment",
        tier,
        id,
        note: undefined,
      })),
    ...devstages.map(({ id, line }): EnvironmentSlotRow => ({ kind: "devstage", id, line })),
    ...coming("stage"),
  ];
  if (rows.length === 0) rows.push(slot("stage"));
  if (production !== undefined)
    rows.push({
      kind: "environment",
      tier: "production",
      id: production.id,
      note: productionNote(input),
    });
  else {
    const rest = coming("production");
    if (rest.length > 0) rows.push(...rest);
    else rows.push(slot("production"));
  }
  return rows;
}

function productionNote(input: {
  readonly productionRuns: ProductionRuns;
  readonly waiting: {
    readonly count: number;
    readonly atLeast: boolean;
    readonly changeCount?: number | undefined;
  };
  readonly mainHasCode: boolean | undefined;
  readonly releaseAvailable: boolean;
  readonly releasing: string | undefined;
  readonly rollsBackTo?: string | undefined;
}): ProductionNote | undefined {
  // A roll back says its own act, as the app bar's Release does.
  if (input.releasing !== undefined)
    return {
      text:
        input.rollsBackTo === undefined
          ? `Releasing ${input.releasing}…`
          : `Rolling back to ${input.rollsBackTo}…`,
      review: false,
    };
  if (input.productionRuns === "empty") {
    // Its row says it is not released yet; the note says what that waits for, never the same again.
    return input.mainHasCode === false
      ? { text: "Waiting for the first merge", review: false }
      : { text: "Waiting for its first release", review: input.releaseAvailable };
  }
  if (input.waiting.count > 0)
    return {
      text: `${changesCountWords(input.waiting.count, input.waiting.atLeast, input.waiting.changeCount)} waiting for production`,
      review: input.releaseAvailable,
    };
  return undefined;
}

/**
 * What a production runs, as the platform's pushed answer says it: nothing, a build, or a version —
 * and `unknown` for an answer not read, failed or stale, which claims nothing.
 */
export function productionRunsOf(deployment: Shown<Deployment> | undefined): ProductionRuns {
  if (deployment?.state !== "known" || deploymentReadFailed(deployment)) return "unknown";
  switch (deployment.value.kind) {
    case "none":
      return "empty";
    case "deploying":
      return "deploying";
    default:
      return "running";
  }
}
