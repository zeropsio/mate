/**
 * An application's stage and production as HQ says them — tier, deploy key, birth, release
 * standing and their jobs — for the surfaces that draw them. The jobs are HQ's whole list while a
 * surface holds the application's `app-deploys` (`appDeliveries` holds it, with its recent
 * rollouts), else navigation's brief of them: each service's newest and live job and its newest
 * creation. Kept as last told through an outage and past a value this build cannot read; gone once
 * HQ removed the application.
 *
 * @module data/projections/appEnvironments
 */
import type { HqEnvironmentId } from "@t3tools/contracts";
import type { HqOutsideEnvironment } from "@t3tools/shared/hqEnvironment";
import type { HqNavigationRollout } from "@t3tools/shared/hqStream";
import type { UnreadEnvironment, HqDeliveryEnvironment } from "../../zerops/hq/environments.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import { appDeliveriesDemand, environmentsWithJobs } from "../families/hqAppDeliveries.ts";

export interface AppEnvironmentsRead {
  /** `undefined` until HQ told them. */
  readonly environments: ReadonlyArray<HqDeliveryEnvironment> | undefined;
  /** Environments HQ sent that this build cannot read: present, never an application without them. */
  readonly unread: ReadonlyArray<UnreadEnvironment>;
  /** Its production where it is deployed outside Mate; absent where none stands, or while untold. */
  readonly outside?: HqOutsideEnvironment;
  /** Its recent rollouts, while its `app-deploys` is held and read; `undefined` otherwise. */
  readonly rollouts?: ReadonlyArray<HqNavigationRollout>;
  /**
   * Each environment's `jobs` are HQ's whole list (its `app-deploys` held and read); `false`:
   * navigation's brief of them, true but not their history, so a list of jobs waits for the whole.
   */
  readonly jobsWhole: boolean;
}

const UNTOLD: AppEnvironmentsRead = { environments: undefined, unread: [], jobsWhole: false };

function environmentsRead(read: ProjectionReads, appId: string): AppEnvironmentsRead {
  const told = environmentsWithJobs(read, appId);
  if (told?.environments === undefined) return UNTOLD;
  const delivered: HqDeliveryEnvironment[] = [];
  let outside: HqOutsideEnvironment | undefined;
  for (const environment of told.environments) {
    if (environment.target.kind === "outside") outside = environment as HqOutsideEnvironment;
    else delivered.push(environment as HqDeliveryEnvironment);
  }
  return {
    environments: delivered,
    unread: told.unreadEnvironments ?? [],
    ...(outside === undefined ? {} : { outside }),
    ...(told.rollouts === undefined ? {} : { rollouts: told.rollouts }),
    jobsWhole: told.whole,
  };
}

export const appEnvironments: Projection<
  { readonly orgId: string; readonly appId: string },
  AppEnvironmentsRead
> = {
  name: "appEnvironments",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, { appId }) => environmentsRead(read, appId),
  equals: sameValue,
};

/**
 * `appEnvironments` for a surface that draws jobs or rollouts (Sites, Activity, the project page, a
 * release or stage sheet): it holds the application's `app-deploys` while drawn, so its jobs are
 * whole once HQ answered (`jobsWhole`) and its rollouts read.
 */
export const appDeliveries: Projection<
  { readonly orgId: string; readonly appId: string },
  AppEnvironmentsRead
> = {
  name: "appDeliveries",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  demand: (_read, { appId }) => [appDeliveriesDemand(appId)],
  derive: (read, { appId }) => environmentsRead(read, appId),
  equals: sameValue,
};

/** A route resolves an environment under its application, never a project by this id. */
export const environmentById: Projection<
  { readonly orgId: string; readonly appId: string; readonly id: HqEnvironmentId },
  HqDeliveryEnvironment | undefined
> = {
  name: "environmentById",
  keyOf: ({ orgId, appId, id }) => `${orgId}/${appId}/${id}`,
  equals: sameValue,
  derive: (read, key) =>
    appEnvironments
      .derive(read, key)
      .environments?.find((environment) => environment.id === key.id),
};
