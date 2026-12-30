/**
 * One application's detail as HQ last said it, for the surfaces that show it — change rows and
 * review, release dialogs, the recipe and its repositories: each record apart, `undefined` until HQ
 * said it, kept through an outage or a refusal, gone once HQ removed or withheld it. How the
 * application's scope is observed is the streams' own word.
 *
 * @module data/projections/hqAppDetail
 */
import type { HqProblem } from "@t3tools/shared/hqProblems";
import type { HqAppDetailFields } from "@t3tools/shared/hqStream";
import type { HqChange, HqFollowing, RepoListEntry } from "@t3tools/shared/hqChanges";
import type { RecipeTier, RecipeTierRead, RecipeTierUnread } from "@t3tools/shared/hqRecipe";
import type { Release } from "@t3tools/shared/hqRelease";
import type { HqGitReleasePreflight } from "@t3tools/shared/hqRelease";
import { isActiveChange, type HqGitAdoption, type HqRemoteProbe } from "@t3tools/shared/hqChanges";
import type { HqDeliveryAnswer } from "@t3tools/shared/hqDeploys";

import { hqAppDetailScope, type HqAppDetailValue } from "../families/hqAppDetail.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import { sameValue } from "./equal.ts";
import type { StreamFault } from "../streamMachine.ts";
import { scopeFreshness } from "./freshness.ts";
import { changeWithoutGone } from "./stageGone.ts";
import { accessEnded, APP_DENIED_WORDS } from "../../zerops/hq/accessEnded.ts";
import { recipeTierServices } from "../../zerops/recipeTier.ts";
import type { ScopeFreshness } from "../../zerops/scopeFreshness.ts";
import type { RosterRead } from "./projects.ts";

type HqAppRecipes = { readonly [T in RecipeTier]?: RecipeTierRead };

export interface HqAppDetailRead extends Omit<ScopeFreshness, "complete"> {
  readonly problems?: ReadonlyArray<HqProblem> | undefined;
  readonly delivery?: HqDeliveryAnswer | undefined;
  readonly preflight?: Readonly<Record<string, HqGitReleasePreflight>>;
  readonly probes?: Readonly<Record<string, HqRemoteProbe>>;
  readonly adoption?: Readonly<Record<string, HqGitAdoption>>;
  readonly releasePrepared?: typeof HqAppDetailFields.releasePrepared.Type;
  readonly releases: ReadonlyArray<Release> | undefined;
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
  /** Where each repository a started follow names stands; absent for none. */
  readonly follows?: ReadonlyArray<HqFollowing> | undefined;
  readonly changes: ReadonlyArray<HqChange> | undefined;
  /**
   * How many of the changes HQ sent this build could not read: they are missing from `changes`,
   * so a surface listing them says its list is not whole rather than showing the rest as all.
   */
  readonly unreadChanges: number;
  /** Their numbers; absent where all were read. */
  readonly unreadChangeNames?: ReadonlyArray<string> | undefined;
  /**
   * Addresses of visible open records, including work that has no pushed head, with their Mate and
   * the branch they are on where HQ admits the reader to it.
   */
  readonly openChanges:
    | ReadonlyArray<Pick<HqChange, "repos" | "number" | "mateProjectId" | "branch">>
    | undefined;
  /** What a release would put live now, when HQ's detail read includes its candidate. */
  readonly releaseChanges?: HqReleaseChanges | undefined;
  /** The commits a release carries outside changes; absent where HQ does not say it. */
  readonly releaseOutside?: HqReleaseOutside | undefined;
  /** The titles the release offer carries (wire 10); absent where HQ does not say them here. */
  readonly releaseSummary?: HqReleaseSummary | undefined;
  /** Each tier HQ read; a tier it did not read is absent from here, never "no recipe". */
  readonly recipes: HqAppRecipes;
  /** Why HQ has no answer for a tier missing from `recipes`, where it said. */
  readonly recipesUnread?: { readonly [T in RecipeTier]?: RecipeTierUnread };
  /** Where the application's read stands: not asked for, its first catchup under way, or read. */
  readonly read: RosterRead;
  /**
   * HQ's code and words for why it will not read the application, while it refuses it. A read
   * that failed and retries on its own is no failure: it stands as `reconnecting`.
   */
  readonly failure: HqAppFailure | null;
}

/** Why HQ cannot read an application: the scope's verdict, and HQ's code and words. */
export interface HqAppFailure {
  readonly kind: "denied" | "failed";
  readonly code?: string;
  readonly message: string;
}

type HqReleaseChanges = (typeof HqAppDetailFields)["releaseChanges"]["Type"];

type HqReleaseOutside = (typeof HqAppDetailFields)["releaseOutside"]["Type"];

type HqReleaseSummary = (typeof HqAppDetailFields)["releaseSummary"]["Type"];

export interface HqAppKey {
  readonly orgId: string;
  readonly appId: string;
}

const problemsOf = (value: HqAppDetailValue | undefined): ReadonlyArray<HqProblem> | undefined =>
  value?.kind === "problems" ? value.value : undefined;

const releasesOf = (value: HqAppDetailValue | undefined): ReadonlyArray<Release> | undefined =>
  value?.kind === "releases" ? value.value : undefined;
const reposOf = (value: HqAppDetailValue | undefined): ReadonlyArray<RepoListEntry> | undefined =>
  value?.kind === "repos" ? value.value : undefined;
const followsOf = (value: HqAppDetailValue | undefined): ReadonlyArray<HqFollowing> | undefined =>
  value?.kind === "follows" ? value.value : undefined;
const changesOf = (value: HqAppDetailValue | undefined): ReadonlyArray<HqChange> | undefined =>
  value?.kind === "changes" ? value.value : undefined;

const releaseChangesOf = (value: HqAppDetailValue | undefined): HqReleaseChanges | undefined =>
  value?.kind === "releaseChanges" ? value.value : undefined;

const releaseOutsideOf = (value: HqAppDetailValue | undefined): HqReleaseOutside | undefined =>
  value?.kind === "releaseOutside" ? value.value : undefined;

const releaseSummaryOf = (value: HqAppDetailValue | undefined): HqReleaseSummary | undefined =>
  value?.kind === "releaseSummary" ? value.value : undefined;

const tierOf = (value: HqAppDetailValue | undefined) =>
  value?.kind === "recipe" ? value.value : undefined;

function failureOf(fault: StreamFault | null | undefined): HqAppFailure | null {
  if (fault == null) return null;
  const { code, message } = fault;
  const denied = accessEnded(fault, "app") === "scope-denied";
  // HQ's reason (`no-access`) is its code, not words: a denial reads the same words everywhere.
  return {
    kind: denied ? "denied" : "failed",
    message: denied ? APP_DENIED_WORDS : message,
    ...(code === undefined ? {} : { code }),
  };
}

/** The records the application's scope lists now, by record key. */
function recordsOf(read: ProjectionReads, { orgId, appId }: HqAppKey) {
  const records = new Map<string, HqAppDetailValue>();
  for (const id of read.members(hqAppDetailScope(orgId, appId)).ids) {
    const fact = read.fact("hqAppDetail", id);
    if (fact.kind === "known") records.set(id.slice(appId.length + 1), fact.value);
  }
  return records;
}

export const hqAppDetail: Projection<HqAppKey, HqAppDetailRead> = {
  name: "hqAppDetail",
  keyOf: ({ orgId, appId }) => `${orgId}/${appId}`,
  derive: (read, key) => {
    const scope = hqAppDetailScope(key.orgId, key.appId);
    const { complete, ...freshness } = scopeFreshness(read, scope);
    const stream = read.stream(scope);
    const records = recordsOf(read, key);
    const recipes: { [T in RecipeTier]?: RecipeTierRead } = {};
    const recipesUnread: { [T in RecipeTier]?: RecipeTierUnread } = {};
    const preflight: Record<string, HqGitReleasePreflight> = {};
    const probes: Record<string, HqRemoteProbe> = {};
    const adoption: Record<string, HqGitAdoption> = {};
    let delivery: HqDeliveryAnswer | undefined;
    for (const record of records.values()) {
      if (record.kind === "preflight") preflight[record.repo] = record.value;
      if (record.kind === "probe") probes[record.repo] = record.value;
      if (record.kind === "adoption") adoption[record.repo] = record.value;
      if (record.kind === "delivery") delivery = record.value;
    }
    for (const tier of ["mate", "stage", "production"] as const) {
      const value = tierOf(records.get(`recipe:${tier}`));
      if (value === undefined) continue;
      if (value.state === "present" || value.state === "absent") recipes[tier] = value;
      else recipesUnread[tier] = value.state;
    }
    const prepared = records.get("releasePrepared");
    const changesRecord = records.get("changes");
    const changes = changesOf(changesRecord)?.map((change) => changeWithoutGone(read, key, change));
    return {
      problems: problemsOf(records.get("problems")),
      delivery,
      preflight,
      probes,
      adoption,
      releasePrepared: prepared?.kind === "releasePrepared" ? prepared.value : null,
      releases: releasesOf(records.get("releases")),
      repos: reposOf(records.get("repos")),
      follows: followsOf(records.get("follows")),
      changes,
      unreadChanges: changesRecord?.kind === "changes" ? changesRecord.unread : 0,
      ...(changesRecord?.kind === "changes" && changesRecord.unreadNames !== undefined
        ? { unreadChangeNames: changesRecord.unreadNames }
        : {}),
      openChanges: changes
        ?.filter((change) => isActiveChange(change.state))
        .map(({ repos, number, mateProjectId, branch }) => ({
          repos,
          number,
          mateProjectId,
          ...(branch === undefined ? {} : { branch }),
        })),
      releaseChanges: releaseChangesOf(records.get("releaseChanges")),
      releaseOutside: releaseOutsideOf(records.get("releaseOutside")),
      releaseSummary: releaseSummaryOf(records.get("releaseSummary")),
      recipes,
      recipesUnread,
      read: complete
        ? "read"
        : stream.phase === "idle" || stream.phase === "paused"
          ? "unread"
          : "reading",
      // Only a refusal stays until something changes; a fault the stream retries is HQ away.
      failure: !freshness.live && stream.phase === "refused" ? failureOf(stream.fault) : null,
      ...freshness,
    };
  },
  equals: sameValue,
};

/** Each repository's `main` head as the application's detail records it, by the repository's name. */
export const mainHeadsOf = (detail: Pick<HqAppDetailRead, "repos">): ReadonlyMap<string, string> =>
  new Map(
    (detail.repos ?? []).flatMap(({ name, mainHead }) =>
      mainHead === null ? [] : [[name, mainHead] as const],
    ),
  );

/**
 * The services the Mate tier on `main` declares, by hostname (`recipeTierServices`): which of a
 * Mate's stages are main's previews (`mainPreviewRuns`). None while HQ has not said that tier, or
 * says main has none, which tells nothing of a Mate's parts.
 */
export const mateTierHosts = (
  detail: Pick<HqAppDetailRead, "recipes">,
): ReadonlySet<string> | undefined => {
  const tier = detail.recipes.mate;
  const services = tier?.state === "present" ? recipeTierServices(tier.importYaml) : undefined;
  return services === undefined ? undefined : new Set(services.map(({ hostname }) => hostname));
};

/** Each named application's detail, by its id: what a surface over several applications reads. */
export const hqAppDetails: Projection<
  { readonly orgId: string; readonly appIds: ReadonlyArray<string> },
  Readonly<Record<string, HqAppDetailRead>>
> = {
  name: "hqAppDetails",
  keyOf: ({ orgId, appIds }) => `${orgId}/${appIds.join(",")}`,
  derive: (read, { orgId, appIds }) =>
    Object.fromEntries(appIds.map((appId) => [appId, read.derived(hqAppDetail, { orgId, appId })])),
  equals: sameValue,
};
