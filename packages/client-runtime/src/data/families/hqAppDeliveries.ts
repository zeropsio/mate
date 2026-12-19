/**
 * One application's deliveries as HQ keeps them (`app-deploys` scope, mate-hq spec/live.md): its
 * `deploys:<appId>` whole, each environment with its jobs (the newest, and each service's newest
 * live one, the newest and in-flight with their evidence and steps) and its recent rollouts. Read
 * only while a screen that draws jobs or rollouts demands the application (Sites, Activity, the
 * project page, a release or stage sheet); navigation's own `deploys:<appId>` keeps what the menu
 * draws. Its one record's id is the application's id.
 *
 * @module data/families/hqAppDeliveries
 */
import * as Option from "effect/Option";

import type { ScopeKey } from "../model.ts";
import type { ProjectionReads } from "../store.ts";
import type { HqOutsideEnvironment } from "@t3tools/shared/hqEnvironment";
import type { HqNavigationJob, HqNavigationRollout } from "@t3tools/shared/hqStream";

import type {
  HqDeliveryEnvironment,
  HqNavigationDeliveryEnvironment,
  UnreadEnvironment,
} from "../../zerops/hq/environments.ts";
import {
  decodeAppDeliveries,
  keepUnsaidDeploys,
  knownAppDeploys,
  type HqAppDeliveriesValue,
} from "./hqNavigation.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

declare module "../model.ts" {
  interface FamilyValues {
    readonly hqAppDeliveries: HqAppDeliveriesValue;
  }
}

const KEY = "deploys:";

export const hqAppDeliveriesFamily: FamilySpec<"hqAppDeliveries"> = {
  family: "hqAppDeliveries",
  authority: "hq",
  // Forgotten at its last release: what is known of it is what a screen holds now, so a reader that
  // finds it whole reads it as HQ's newest, and one that finds none reads navigation's brief.
  scope: {
    source: "hq",
    suffix: "hq-app-deliveries",
    leaving: "removed",
    demand: "detail",
  },
  keepUnsaid: keepUnsaidDeploys,
  hq: {
    scope: "app-deploys",
    wireScope: (appId) => ({ kind: "app-deploys", appId }),
    idOf: (key, owner) =>
      owner.ownerId !== null && key === `${KEY}${owner.ownerId}` ? owner.ownerId : null,
    keyOf: (id) => `${KEY}${id}`,
    decode: (raw) => Option.getOrNull(decodeAppDeliveries(raw)),
  },
};

/** One application's deliveries scope under the organization's HQ link. */
export const hqAppDeliveriesScope = (orgId: string, appId: string): ScopeKey =>
  scopeOf(hqAppDeliveriesFamily, orgId, appId);

/** What a projection that reads an application's jobs or rollouts demands while it is drawn. */
export const appDeliveriesDemand = (appId: string) =>
  ({ family: "hqAppDeliveries", ownerId: appId }) as const;

/**
 * An application's environments with their jobs, and its rollouts, while a screen holds its
 * `app-deploys` and HQ answered it; `undefined` otherwise (not demanded, not read yet, withheld or
 * withdrawn), never drawn as none.
 */
export function knownAppDeliveries(
  read: ProjectionReads,
  appId: string,
): HqAppDeliveriesValue | undefined {
  const deliveries = read.fact("hqAppDeliveries", appId);
  if (deliveries.kind !== "known") return undefined;
  return deliveries.value;
}

/** The newer of two jobs first: the higher id, as HQ numbers them. */
const newestFirst = (left: HqNavigationJob, right: HqNavigationJob) =>
  left.id.length !== right.id.length
    ? right.id.length - left.id.length
    : left.id < right.id
      ? 1
      : left.id > right.id
        ? -1
        : 0;

/**
 * The jobs navigation's brief of an environment names (each service's newest job and the deploy it
 * runs, its newest creation), newest first: true jobs, never all of them. A Git environment's brief
 * names none.
 */
export function briefJobs(
  environment: HqNavigationDeliveryEnvironment,
): HqDeliveryEnvironment["jobs"] {
  // Its jobs whole where navigation sends them (a Git environment's always).
  if (environment.jobs !== undefined) return environment.jobs;
  const jobs = new Map<string, HqNavigationJob>();
  for (const { latest, live } of environment.services) {
    jobs.set(latest.id, latest);
    if (live !== null) jobs.set(live.id, live);
  }
  if (environment.delta !== null) jobs.set(environment.delta.id, environment.delta);
  return [...jobs.values()].sort(newestFirst);
}

const isOutside = (
  environment: HqNavigationDeliveryEnvironment | HqOutsideEnvironment,
): environment is HqOutsideEnvironment => environment.target.kind === "outside";

/** An application's environments, each with the jobs this reader holds of it. */
export interface EnvironmentsWithJobs {
  readonly environments?: ReadonlyArray<HqDeliveryEnvironment | HqOutsideEnvironment>;
  readonly unreadEnvironments?: ReadonlyArray<UnreadEnvironment>;
  /** The application's recent rollouts: `undefined` unless its `app-deploys` is held, or navigation still says them. */
  readonly rollouts?: ReadonlyArray<HqNavigationRollout>;
  /**
   * Each environment's jobs are HQ's whole list: its `app-deploys` is held and read, or navigation
   * still sends every environment's jobs (an HQ before wire 7). Otherwise they are navigation's
   * brief of them (`briefJobs`): each service's newest and live job and its newest creation, true
   * but not its history.
   */
  readonly whole: boolean;
}

/**
 * An application's environments with their jobs: whole while a screen holds its `app-deploys`,
 * else navigation's brief of them; `undefined` until navigation told its deploys.
 */
export function environmentsWithJobs(
  read: ProjectionReads,
  appId: string,
): EnvironmentsWithJobs | undefined {
  const deliveries = knownAppDeliveries(read, appId);
  if (deliveries?.environments !== undefined)
    return {
      environments: deliveries.environments,
      ...(deliveries.unreadEnvironments === undefined
        ? {}
        : { unreadEnvironments: deliveries.unreadEnvironments }),
      ...(deliveries.rollouts === undefined ? {} : { rollouts: deliveries.rollouts }),
      whole: true,
    };
  const deploys = knownAppDeploys(read, appId);
  if (deploys === undefined) return undefined;
  const { environments, unreadEnvironments, rollouts } = deploys;
  const whole =
    environments !== undefined &&
    environments.every((environment) => isOutside(environment) || environment.jobs !== undefined);
  return {
    ...(environments === undefined
      ? {}
      : {
          environments: environments.map(
            (environment): HqDeliveryEnvironment | HqOutsideEnvironment =>
              isOutside(environment)
                ? environment
                : ({ ...environment, jobs: briefJobs(environment) } as HqDeliveryEnvironment),
          ),
        }),
    ...(unreadEnvironments === undefined ? {} : { unreadEnvironments }),
    ...(rollouts === undefined ? {} : { rollouts }),
    whole,
  };
}
