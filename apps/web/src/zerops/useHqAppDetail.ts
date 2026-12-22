/**
 * Applications' detail as HQ says it (`hqAppDetail`): held for each application a detail surface
 * draws while it draws it, and let go when it goes. What reads every application at once — the
 * flows the menu draws — reads only what those surfaces hold, and holds nothing. Nothing here reads
 * HQ on its own; the account's HQ link subscribes each held application's `app-detail` scope, and
 * its `app-deploys` one: each environment's jobs whole and its rollouts, which navigation says
 * only in brief.
 */
import {
  appDeliveriesDemand,
  appMateDetailOwners,
  mateDetailDemand,
  hqAppDetail,
  hqAppDetails,
  type DetailDemand,
  type HqAppDetailRead,
  type HqAppFailure,
} from "@t3tools/client-runtime/data";
import { appRecipeOf, type AppRecipe } from "@t3tools/client-runtime/zerops";
import { hqRefusalWords } from "@t3tools/client-runtime/zerops/hq";
import type { HqChange, RepoListEntry } from "@t3tools/shared/hqChanges";
import type { Release } from "@t3tools/shared/hqRelease";
import { Atom } from "effect/reactivity";
import { useMemo } from "react";

import { useDetailHolds } from "./useDetailHolds";
import { useAccountDataOptional, useAccountOrgId, useProjection } from "./ZeropsAccountData";

const NOT_READ: HqAppDetailRead = {
  releases: undefined,
  repos: undefined,
  changes: undefined,
  unreadChanges: 0,
  openChanges: undefined,
  recipes: {},
  read: "unread",
  failure: null,
  live: false,
  reconnecting: false,
};
const NOT_READ_ATOM = Atom.make(NOT_READ);
const NONE: Readonly<Record<string, HqAppDetailRead>> = {};
const NONE_ATOM = Atom.make(NONE);

/**
 * Holds each application's detail while the caller — a detail surface — is drawn with it: one
 * joining or leaving takes or lets go of its own hold only, never the others'.
 *
 * Each scope held is a read of HQ of its own. `draws: "code"` holds the `app-detail` alone — the
 * repositories, changes and releases — for a surface over many applications that draws no
 * environment's jobs and nothing that runs for a Mate.
 */
export function useHqAppDetailHold(
  appIds: ReadonlyArray<string>,
  draws: "code" | "everything" = "everything",
): void {
  const beside = draws === "everything" ? appIds : NO_APPS;
  useDetailHolds(appIds, appDetailDemand);
  useDetailHolds(beside, appDeliveriesDemand);
  useMateDetailHolds(beside);
}

const NO_APPS: ReadonlyArray<string> = [];

const NO_OWNERS: ReadonlyArray<string> = [];
const NO_OWNERS_ATOM = Atom.make(NO_OWNERS);

/**
 * Holds the `mate-detail` of each Mate placed in these applications: what runs for it, which their
 * change cards and previews draw, is read only on that demand.
 */
function useMateDetailHolds(appIds: ReadonlyArray<string>): void {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () => (orgId === null || appIds.length === 0 ? null : { orgId, appIds }),
    [orgId, appIds],
  );
  const owners = useProjection(appMateDetailOwners, key, NO_OWNERS_ATOM);
  useDetailHolds(owners, mateDetailDemand);
}

const appDetailDemand = (ownerId: string): DetailDemand => ({ family: "hqAppDetail", ownerId });

/** One application's detail, held while the caller is drawn; not read without one. */
export function useHqAppDetail(appId: string | null): HqAppDetailRead {
  useHqAppDetailHold(appId === null ? [] : [appId]);
  return useHeldHqAppDetail(appId);
}

/** One application's detail, as far as a detail surface already holds it. */
export function useHeldHqAppDetail(appId: string | null): HqAppDetailRead {
  const orgId = useAccountOrgId();
  return useProjection(
    hqAppDetail,
    orgId === null || appId === null ? null : { orgId, appId },
    NOT_READ_ATOM,
  );
}

/** Each application's detail by its id, as far as a detail surface holds it; holds none. */
export function useHqAppDetails(
  appIds: ReadonlyArray<string>,
): Readonly<Record<string, HqAppDetailRead>> {
  const orgId = useAccountOrgId();
  const key = useMemo(
    () => (orgId === null || appIds.length === 0 ? null : { orgId, appIds }),
    [orgId, appIds],
  );
  return useProjection(hqAppDetails, key, NONE_ATOM);
}

/**
 * HQ's reason it cannot read an application, in its words: a refusal HQ coded is worded as every
 * refusal is, by its code; a reason no wording knows, and a failure HQ coded none, as HQ said it.
 */
function hqAppFailureWords({ code, message }: HqAppFailure): string {
  if (code === undefined) return message;
  return hqRefusalWords({ code, reason: message, unworded: message });
}

/**
 * Why HQ cannot read an application — its recipe, its changes — with the person's *Try again*;
 * `undefined` otherwise.
 */
export function useHqAppFailure(
  appId: string,
): { readonly reason: string; readonly again: () => void } | undefined {
  const { failure } = useHqAppDetail(appId);
  const retry = useAccountDataOptional()?.retry;
  if (failure === null || retry === undefined) return undefined;
  return { reason: hqAppFailureWords(failure), again: retry };
}

/**
 * Each application's recipe, once HQ said both its stage's and its production's tier to a detail
 * surface that holds it.
 */
export function useHqAppRecipes(appIds: ReadonlyArray<string>): ReadonlyMap<string, AppRecipe> {
  const details = useHqAppDetails(appIds);
  return useMemo(() => {
    const recipes = new Map<string, AppRecipe>();
    for (const [appId, { recipes: tiers }] of Object.entries(details)) {
      const { stage, production } = tiers;
      // A tier HQ has not said is not read; only HQ's explicit absent tier earns a negative.
      if (stage === undefined || production === undefined) continue;
      recipes.set(
        appId,
        appRecipeOf({
          stage: stage.state === "present" ? stage.importYaml : null,
          production: production.state === "present" ? production.importYaml : null,
        }),
      );
    }
    return recipes;
  }, [details]);
}

interface HqAppReleases {
  readonly releases: ReadonlyMap<string, ReadonlyArray<Release>>;
  readonly repos: ReadonlyMap<string, ReadonlyArray<RepoListEntry>>;
  /** Each application's changes: the open ones and the latest settled, newest first. */
  readonly changes: ReadonlyMap<string, ReadonlyArray<HqChange>>;
  /** HQ's answer when it cannot read an application now. */
  readonly failures: ReadonlyMap<string, HqAppFailure>;
}

/**
 * Each application's releases, repositories and changes, by its id, as a detail surface holds them:
 * an application HQ has not said a list of is absent from it — unread, never an earned "none".
 */
export function useHqAppReleases(appIds: ReadonlyArray<string>): HqAppReleases {
  const details = useHqAppDetails(appIds);
  return useMemo(() => {
    const releases = new Map<string, ReadonlyArray<Release>>();
    const repos = new Map<string, ReadonlyArray<RepoListEntry>>();
    const changes = new Map<string, ReadonlyArray<HqChange>>();
    const failures = new Map<string, HqAppFailure>();
    for (const [appId, detail] of Object.entries(details)) {
      if (detail.releases !== undefined) releases.set(appId, detail.releases);
      if (detail.repos !== undefined) repos.set(appId, detail.repos);
      if (detail.changes !== undefined) changes.set(appId, detail.changes);
      if (detail.failure !== null) failures.set(appId, detail.failure);
    }
    return { releases, repos, changes, failures };
  }, [details]);
}
