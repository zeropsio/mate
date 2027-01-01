/**
 * An application's releases to production in HQ (SPEC §3.2d). A release is an annotated tag
 * `v{x.y.z}` on the `main` of the application's recipe repository (`recipeRepo.ts` `RECIPE_REPO`),
 * the head read with the offer, whose message lists the commit each production service runs:
 * {@link releaseMessage}, read strictly by {@link parseReleaseMessage}. HQ judges a release before
 * it tags: a release it refuses is only an answer, never a tag nor a record; one it makes, Core tags
 * for the person `can`'s `release` allows (HQ's `permissions.ts`), so every release Core records
 * is approved. A refused record is either main's history, imported (T13), or one tag-record
 * recovery found refused (`mate-hq spec/protocol.md` § Releases); either stays refused for ever. Releases are
 * ordered by version everywhere ({@link compareReleaseTags}): a new one must be newer than every
 * release, and production follows the newest approved one.
 *
 * A person's side, `Authorization: Bearer <session>`:
 *
 * - `GET /api/apps/:appId/releases` → {@link ReleaseListResponse}: newest first by version
 *   ({@link compareReleaseTags}), at most {@link RELEASES_SHOWN};
 * - `POST /api/apps/:appId/releases` {@link CreateReleaseRequest} → the {@link Release};
 * - `GET /api/apps/:appId/releases/:tag/rollback` → {@link RollbackPlan};
 * - `POST /api/web/apps/:appId/releases/:tag/rollback` with a request id and the plan's `basis` →
 *   the tag of a new release named {@link nextPatch} over every release, listing `:tag`'s entries;
 *   `:tag` stays as it was, and an unknown one is `404 release_not_found`;
 * - `POST /api/apps/:appId/releases/:tag/tags/:repo/push` (no body) → {@link PushTagAgainAnswer}:
 *   Push tag again, one more create-only push of a refused, deleted or moved tag to GitHub; refused
 *   with one of {@link PUSH_TAG_REFUSALS}, or `404 release_tag_not_found`.
 *
 * A refusal is `409 conflict` with one of {@link RELEASE_REFUSALS}; the words are the client's.
 *
 * @module hqRelease
 */
import { Says } from "./says.ts";
import { HqProblem } from "./hqProblems.ts";
import * as Schema from "effect/Schema";

import { HqRepoRemote, RepoName, Sha } from "./hqChanges.ts";
import { HqEnvironmentAttachment, HqTargetTimestamp } from "./hqEnvironment.ts";
import { HqPushRef } from "./hqDeploys.ts";
import { HqNotCarried, HqSettingChange } from "./hqWorkVerdict.ts";

/** How many releases the history shows, as main's did (`RELEASES_SHOWN`). */
export const RELEASES_SHOWN = 10;

const TAG = /^v(\d+)\.(\d+)\.(\d+)$/u;
/** A Zerops service's hostname: what a release line names (main's broker's `serviceName`). */
const HOSTNAME = /^[a-z][a-z0-9]{0,39}$/u;
const FULL_SHA = /^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u;

/** A release's name: `v{major}.{minor}.{patch}`, nothing before or after. */
export const ReleaseTag = Schema.String.check(Schema.isPattern(TAG));

/** A version typed by a person or declared by code, in the release format HQ accepts. */
export function releaseTagOfVersion(version: string): string | undefined {
  const value = version.trim();
  const match = /^(?:v)?((?:0|[1-9]\d*)\.(?:0|[1-9]\d*)\.(?:0|[1-9]\d*))$/u.exec(value);
  return match === null ? undefined : `v${match[1]}`;
}

/** A production service a release lists, by its hostname. */
export const ServiceName = Schema.String.check(Schema.isPattern(HOSTNAME));

/** One production service at the commit of its repository's `main` it is to run. */
export const ReleaseEntry = Schema.Struct({ service: ServiceName, sha: Sha });
export type ReleaseEntry = typeof ReleaseEntry.Type;

/** The service key is unchanged; a Git target names a repository instead of a hostname. */
export const GitReleaseEntry = Schema.Struct({ service: RepoName, sha: Sha });
export type GitReleaseEntry = typeof GitReleaseEntry.Type;
export const HqReleaseTarget = HqEnvironmentAttachment;
export type HqReleaseTarget = typeof HqReleaseTarget.Type;

/**
 * A release's tag in one code repository, its publication to GitHub (`Release.tags[].github`, the
 * vocabulary's tag publication): bound to the GitHub repository the app kept the repository on when
 * the release was made, `pending` until GitHub answered its one create-only push, then `pushed` or
 * `refused` with GitHub's reason; a pushed one HQ reads as `deleted` or `moved` (its reason the
 * commit it stands at now) where GitHub's refs say so. `askedBy` is whose Push tag again made the last
 * push, `null` for the release's own.
 */
export const TagPublication = Schema.Struct({
  repositoryId: Schema.String,
  fullName: Schema.String,
  state: Schema.Literals(["pending", "pushed", "refused", "deleted", "moved"]),
  reason: Schema.NullOr(Schema.String),
  at: Schema.String,
  askedBy: Schema.NullOr(Schema.String),
});
export type TagPublication = typeof TagPublication.Type;

/**
 * The release's tag in one code repository it released (`Release.tags`): the commit tagged, `null`
 * where the repository's released services carry different commits (no tag), and its publication,
 * `null` for a repository the app kept on no GitHub repository then.
 */
export const ReleaseCodeTag = Schema.Struct({
  repo: RepoName,
  sha: Schema.NullOr(Sha),
  github: Schema.NullOr(TagPublication),
});
export type ReleaseCodeTag = typeof ReleaseCodeTag.Type;

/** HQ's answer to Push tag again: the tag as `Release.tags` names it, now pending. */
export const PushTagAgainAnswer = Schema.Struct({ tag: ReleaseCodeTag });
export type PushTagAgainAnswer = typeof PushTagAgainAnswer.Type;

/**
 * Why HQ pushes no tag again: it is pending or GitHub holds it (`tag_not_refused`), or the app keeps
 * the repository on GitHub no more (`not_kept_on_github`).
 */
export const PUSH_TAG_REFUSALS = ["tag_not_refused", "not_kept_on_github"] as const;
export type PushTagRefusal = (typeof PUSH_TAG_REFUSALS)[number];

const targetFields = {
  target: Schema.optionalKey(Schema.Literals(["zerops", "git"])),
  releaseTarget: Schema.optionalKey(HqReleaseTarget),
};

/** One destination/entry verdict for persisted records and incoming release requests. */
const releaseTargetMatches = (value: {
  readonly target?: "zerops" | "git";
  readonly releaseTarget?: HqReleaseTarget;
  readonly entries: ReadonlyArray<ReleaseEntry>;
}) => {
  if (value.target === "git") {
    if (
      value.releaseTarget?.target.kind !== "git" ||
      value.releaseTarget.target.delivery !== "direct"
    )
      return "Expected the accepted direct Git attachment";
  } else {
    if (
      value.releaseTarget !== undefined &&
      (value.target !== "zerops" || value.releaseTarget.target.kind !== "zerops")
    )
      return "Expected the accepted Zerops attachment";
    if (!value.entries.every((entry) => Schema.is(ServiceName)(entry.service)))
      return "Expected Zerops service hostnames";
  }
  return undefined;
};

/** One remote's review-time observation, with the host verdict and no credential values. */
export const HqGitReleasePreflight = Schema.Struct({
  repo: RepoName,
  remote: HqRepoRemote,
  ref: HqPushRef,
  before: Schema.NullOr(Sha),
  sha: Sha,
  verdict: Schema.Literals(["ready", "diverged", "credential", "declined", "unknown"]),
  reason: Schema.NullOr(Schema.String),
  checkedAt: HqTargetTimestamp,
  /**
   * The release's tag push to GitHub, for a preflight asked for a tag (`preflight-git-release`'s
   * `tag`) of a repository the application keeps there: the tag asked, the repository's
   * `owner/name`, and the workflow files of the reviewed commit that may start a run on it;
   * `known: false` with none where HQ could not read them. Absent for any other repository.
   */
  tag: Schema.optionalKey(
    Schema.Struct({
      name: Schema.String,
      repository: Schema.String,
      workflows: Schema.Array(Schema.String),
      known: Schema.Boolean,
    }),
  ),
});
export type HqGitReleasePreflight = typeof HqGitReleasePreflight.Type;

/**
 * Domain membership recorded when a release is made; no commit content is stored here. A change is
 * listed once, however many of its repositories' ranges carry it.
 */
const ReleaseHistoryChange = Schema.Struct({
  number: Schema.Int,
  title: Schema.String,
});
export const ReleaseHistory = Schema.Struct({
  ranges: Schema.Array(Schema.Struct({ repo: RepoName, base: Schema.NullOr(Sha), head: Sha })),
  changes: Schema.Array(ReleaseHistoryChange),
  removed: Schema.optionalKey(Schema.Array(ReleaseHistoryChange)),
  commitCount: Schema.Int,
  outsideCommitCount: Schema.Int,
});
export type ReleaseHistory = typeof ReleaseHistory.Type;

/**
 * How many containers one service's setup says it can run as (HQ `spec/delivery.md`, "Containers by
 * the line"): `several`, or `one` with the reason its setup gives. Read as words, so one a later HQ
 * adds decodes. A list that names no row for a runtime says its setup has no such line.
 */
export const ServiceContainers = Schema.Struct({
  service: Schema.String,
  containers: Schema.String,
  because: Schema.optionalKey(Schema.String),
});
export type ServiceContainers = typeof ServiceContainers.Type;

/**
 * Who may reach one part of a first release (HQ `spec/delivery.md`, `ReleaseServicePlan.public`):
 * `visitors` whether its setup answers web visitors (`yes`, `no`, `unknown` where the setup does not
 * say, read as words), `public` whether it gets a public address unless the person says otherwise.
 */
export const ServicePublic = Schema.Struct({
  service: Schema.String,
  visitors: Schema.String,
  public: Schema.Boolean,
});
export type ServicePublic = typeof ServicePublic.Type;

/**
 * One thing the plan a release was approved with does to its production besides its deploys
 * (`Release.effects`): a creation, by its service and the type it runs, or a settings change of a
 * service production runs, and how it went there as HQ derives it (`state`: `pending`, `done` or
 * `failed`). `kind` and `state` are read as words, so one a later HQ adds decodes: an unknown kind is
 * left unsaid, an unknown or absent state is not known, rather than failing the whole release.
 */
export const ReleaseEffect = Schema.Struct({
  kind: Schema.String,
  service: Schema.String,
  type: Schema.optionalKey(Schema.String),
  changes: Schema.optionalKey(Schema.Array(HqSettingChange)),
  /** What its setup's line says where `changes` moves its containers: `several`, `one` or `none`. */
  line: Schema.optionalKey(Schema.String),
  state: Schema.optionalKey(Schema.String),
});
export type ReleaseEffect = typeof ReleaseEffect.Type;

/** Where one service of a release stands in its production: HQ's reason, and the job that says so. */
export const ReleaseStandingPart = Schema.Struct({
  service: Schema.String,
  /** A word of the release's, or `left_out`: HQ asked nothing for it. Read as a word. */
  word: Schema.String,
  why: Schema.NullOr(Schema.String),
  job: Schema.NullOr(Schema.String),
});
export type ReleaseStandingPart = typeof ReleaseStandingPart.Type;

/**
 * How a release ended in its production and whether production runs it now, as HQ derives it
 * (`spec/delivery.md` "Releases"): `waiting`, `rolling`, `live`, `was_live`, `failed`, `refused` or
 * `not_known`. Read as a word, so one a later HQ adds decodes and reads not known.
 */
export const HqReleaseStanding = Schema.Struct({
  word: Schema.String,
  /** When it came to stand there: went live, began, ended, or was made where nothing of it ran. */
  at: Schema.NullOr(Schema.String),
  /** Why it did not go live; `null` where HQ recorded no reason. */
  why: Schema.NullOr(Schema.String),
  parts: Schema.Array(ReleaseStandingPart),
});
export type HqReleaseStanding = typeof HqReleaseStanding.Type;

export const HqReleaseFailure = Schema.Struct({
  word: Schema.Literals(["failed", "refused", "not_sent", "not_known"]),
  at: Schema.NullOr(Schema.String),
  why: Schema.NullOr(Schema.String),
  parts: Schema.Array(Schema.Struct({ service: Schema.String, why: Schema.NullOr(Schema.String) })),
  failed: Schema.Array(Schema.String),
  uncreated: Schema.NullOr(
    Schema.Struct({
      services: Schema.Array(Schema.String),
      state: Schema.Literals(["failed", "refused", "unresolved"]),
      reason: Schema.NullOr(Schema.String),
    }),
  ),
  over: Schema.Boolean,
  last: Schema.Boolean,
});
export type HqReleaseFailure = typeof HqReleaseFailure.Type;

/**
 * A release as HQ records it: its name, the recipe repository's `main` head it tags, what it lists,
 * who asked for it and when, HQ's verdict — the reason beside a refusal, none beside an approval —
 * and, for a rollback, the release it goes back to.
 */
export const Release = Schema.Struct({
  became: Schema.optionalKey(Says),
  failure: Schema.optionalKey(Schema.NullOr(HqReleaseFailure)),
  onItsWay: Schema.optionalKey(Schema.NullOr(Schema.Struct({ since: Schema.String }))),
  problems: Schema.optionalKey(Schema.Array(HqProblem)),
  tag: ReleaseTag,
  sha: Sha,
  entries: Schema.Array(GitReleaseEntry),
  ...targetFields,
  by: Schema.String,
  at: Schema.String,
  state: Schema.Literals(["approved", "refused"]),
  reason: Schema.NullOr(Schema.String),
  rollbackOf: Schema.NullOr(ReleaseTag),
  /** Older releases have no recorded membership; absence does not trigger a Git read. */
  history: Schema.optionalKey(ReleaseHistory),
  /**
   * What the plan it was approved with does to its production besides its deploys, creations
   * first; `[]` for none.
   */
  effects: Schema.Array(ReleaseEffect),
  /** Each service's line at the commits it lists; absent for a Git release and one made before HQ read it. */
  containers: Schema.optionalKey(Schema.Array(ServiceContainers)),
  /**
   * Its tag in each code repository it released, by repository name; `[]` for a release made before
   * HQ tagged code repositories.
   */
  tags: Schema.Array(ReleaseCodeTag),
  /** Where it stands in production; absent from an HQ that does not say: not known. */
  standing: Schema.optionalKey(HqReleaseStanding),
  /** What may be done with it, whoever reads it: `rollback` where a roll back may restore it. */
  may: Schema.optionalKey(Schema.Array(Schema.Struct({ act: Schema.String }))),
}).check(Schema.makeFilter(releaseTargetMatches));
export type Release = typeof Release.Type;

export const ReleaseListResponse = Schema.Struct({ releases: Schema.Array(Release) });
export type ReleaseListResponse = typeof ReleaseListResponse.Type;

/**
 * One step of a release's rollout in its production, as HQ derives it from the rollout's jobs
 * there: `build` (HQ preparing and uploading, Zerops building, services created), `deploy`, `check`
 * (HQ verifying the service runs the version) and `live`, in that order. `at` is a failed step's
 * first failing job end, and a landed rollout's `check` and `live` end, a failed `live` end; else
 * `null`.
 */
export const ReleaseStep = Schema.Struct({
  name: Schema.Literals(["build", "deploy", "check", "live"]),
  state: Schema.Literals(["done", "now", "next", "failed"]),
  at: Schema.NullOr(Schema.String),
});
export type ReleaseStep = typeof ReleaseStep.Type;

/**
 * Where a release stands in one production, as HQ decides it (mate-hq `admission.RolloutState`):
 * `planned` until a leading HQ plans its jobs, `rolling` while one of them runs, `live` where each
 * went live or production runs each commit it lists all the same (a later rollout deployed them),
 * `refused` where HQ refused each that did not, and `failed` otherwise — also where a deploy failed
 * and a later attempt was refused.
 */
export const ReleaseRolloutState = Schema.Literals([
  "planned",
  "rolling",
  "live",
  "failed",
  "refused",
]);
export type ReleaseRolloutState = typeof ReleaseRolloutState.Type;

/**
 * Where HQ's deploy of an application's newest release — by version, approved — stands in one
 * production environment, as its structure streams it beside the environment: derived from the
 * release's rollout and its jobs there, never stored. Its `state` is HQ's one word on it
 * (`ReleaseRolloutState`); every surface that says how a release went reads it.
 */
export const ReleaseRollout = Schema.Struct({
  /** Its rollout; none for a Git production, which delivers by pushes. */
  id: Schema.NullOr(Schema.String),
  ...targetFields,
  /** The release it deploys. */
  tag: Schema.String,
  /** The Zerops user who approved the release, even if it created no delivery jobs. */
  requestedBy: Schema.String,
  /** Where it stands there. */
  state: ReleaseRolloutState,
  /** The same answer the release's own record carries (`Release.standing`). */
  standing: Schema.optionalKey(HqReleaseStanding),
  /** When its last job there ended, or when it was planned where it asked for none; ISO 8601. */
  endedAt: Schema.NullOr(Schema.String),
  /** Each service it asked nothing for there, and why: the job of the commit under way, if any. */
  leftOut: Schema.Array(
    Schema.Struct({
      service: Schema.String,
      sha: Schema.String,
      job: Schema.NullOr(Schema.String),
      reason: Schema.String,
      /**
       * HQ stopped the service because the release's tier does not declare it: by a rollback to
       * `rollbackTo`, or by an ordinary release where that is `null`. Absent for anything else.
       */
      stopped: Schema.optionalKey(Schema.Struct({ rollbackTo: Schema.NullOr(Schema.String) })),
    }),
  ),
  /**
   * Each of its deploys there that ended without going live, by service then job, whatever job
   * the service ran since, with the reason the job recorded: Zerops' own words for a build or
   * deploy it failed, HQ's for its refusal, `null` where it recorded none.
   */
  failed: Schema.Array(
    Schema.Struct({
      service: Schema.String,
      sha: Schema.String,
      job: Schema.String,
      state: Schema.Literals(["failed", "refused", "unresolved"]),
      reason: Schema.NullOr(Schema.String),
    }),
  ),
  /**
   * Its steps there (`ReleaseStep`), every one `next` before it is planned; none for a Git
   * production.
   */
  steps: Schema.Array(ReleaseStep),
  /**
   * The id of each job of its rollout there its steps read, in id order: its own, those it reuses,
   * and a Run again HQ reads in place of a failed one. A reader takes the release's jobs from the
   * environment's `jobs` by these ids. `[]` for a Git production and a release live by what its
   * production runs.
   */
  jobs: Schema.Array(Schema.String),
  /** The line of each service as production is set to it now; `[]` for a Git production. */
  containers: Schema.optionalKey(Schema.Array(ServiceContainers)),
}).check(Schema.makeFilter((value) => releaseTargetMatches({ ...value, entries: [] })));
export type ReleaseRollout = typeof ReleaseRollout.Type;

/**
 * A service HQ stopped because its environment's tier no longer declares it: by a stage's recipe
 * change, a release, or a rollback to the release `rollbackTo` (none for the first two). It stands
 * stopped until a tier declares it again or a person deletes it; HQ never deletes it. `service` is
 * its name, `serviceId` the very service.
 */
export const TierStop = Schema.Struct({
  service: Schema.String,
  serviceId: Schema.String,
  rollbackTo: Schema.NullOr(Schema.String),
});
export type TierStop = typeof TierStop.Type;

/** At least one service, and each once: what a release message can carry. */
const Entries = Schema.Array(GitReleaseEntry).check(
  Schema.makeFilter((entries: ReadonlyArray<ReleaseEntry>) =>
    entries.length === 0
      ? "Expected at least one service"
      : new Set(entries.map((entry) => entry.service)).size === entries.length
        ? undefined
        : "Expected each service once",
  ),
);

/**
 * A value the release reads that production's vault lacks, as HQ derives it from the vault's keys
 * alone: `scope` is `"shared"` (Shared's, `holder` `null`) or the runtime's service id (`holder` its
 * hostname), `readers` the release's runtimes that read it.
 */
export const ReleaseVaultGap = Schema.Struct({
  id: Schema.String,
  key: Schema.String,
  scope: Schema.String,
  holder: Schema.NullOr(Schema.String),
  readers: Schema.Array(Schema.String),
});
export type ReleaseVaultGap = typeof ReleaseVaultGap.Type;

/**
 * A value `service`'s build reads by its plain name while only that service holds it: a build does
 * not see its own service's values so. It asks for no value and holds no release.
 */
export const ReleaseBuildMiss = Schema.Struct({ service: Schema.String, key: Schema.String });
export type ReleaseBuildMiss = typeof ReleaseBuildMiss.Type;

/**
 * What the release reads that production's vault lacks (HQ `spec/protocol.md`, the review's
 * `vault`): `unknown`, with no gap, where HQ could not tell, and `why`: it could not read production's
 * `variables` or the `code` that reads them, or there is `no_production` yet.
 */
export const ReleaseVault = Schema.Struct({
  state: Schema.Literals(["known", "unknown"]),
  /** Absent where it is known; a word this build does not know says nothing. */
  why: Schema.optionalKey(Schema.String),
  gaps: Schema.Array(ReleaseVaultGap),
  /** Absent where there is none, and from an older HQ. */
  buildMisses: Schema.optionalKey(Schema.Array(ReleaseBuildMiss)),
});

/**
 * One tag push a release makes, as its review names it (`ReleaseServicePlan.tags`): a code repository
 * the release tags at one commit that the app keeps on GitHub, `repository` its `owner/name`, and the
 * workflow files of the released commit that may start a GitHub Actions run on the new tag;
 * `known: false` with none where HQ could not read them.
 */
export const ReleaseTagPush = Schema.Struct({
  repo: RepoName,
  repository: Schema.String,
  repositoryId: Schema.String,
  workflows: Schema.Array(Schema.String),
  known: Schema.Boolean,
});
export type ReleaseTagPush = typeof ReleaseTagPush.Type;

/** The settings a release or a rollback changes on a service its production runs. */
const SettingsOperation = Schema.Struct({
  kind: Schema.Literal("settings"),
  service: Schema.String,
  changes: Schema.Array(HqSettingChange),
  /** As `ReleaseEffect.line`. */
  line: Schema.optionalKey(Schema.String),
});

/**
 * HQ's persisted exact production effects, reviewed before service creation: the creations, the
 * settings it changes on a service production runs, then the deploys; `notCarried` the setup's
 * changes it leaves. A review of a first release before production exists stores nothing and binds
 * nothing: its `hash` is `""`, and its plan is never approved (S18a).
 */
export const ReleaseServicePlan = Schema.Struct({
  /** What a press approves instead of the plan's parts; absent from an older HQ and a first release. */
  basis: Schema.optionalKey(Schema.String),
  byHand: Schema.optionalKey(
    Schema.Array(
      Schema.Struct({
        service: Schema.NonEmptyString,
        serviceId: Schema.NonEmptyString,
        activeVersionId: Schema.NonEmptyString,
      }),
    ),
  ),
  /** The services it leaves on the version somebody put there by hand. */
  leftByHand: Schema.optionalKey(Schema.Array(Schema.String)),
  /** The running services it stops: releases listed them, and its setup no longer does. */
  stops: Schema.optionalKey(Schema.Array(Schema.String)),
  readAt: Schema.optionalKey(Schema.String),
  candidateKey: Schema.optionalKey(Schema.String),
  vault: ReleaseVault,
  hash: Schema.String.check(Schema.isPattern(/^(?:[0-9a-f]{64})?$/u)),
  operations: Schema.Array(
    Schema.Union([
      Schema.Struct({
        kind: Schema.Literal("create"),
        service: Schema.String,
        settings: Schema.Record(Schema.String, Schema.Unknown),
        cost: Schema.String,
      }),
      SettingsOperation,
      Schema.Struct({ kind: Schema.Literal("deploy"), service: Schema.String, sha: Sha }),
    ]),
  ),
  notCarried: Schema.optionalKey(Schema.Array(HqNotCarried)),
  /** Each service's line at the commits the release lists, on a first release's review too. */
  containers: Schema.optionalKey(Schema.Array(ServiceContainers)),
  /** Which parts a first release makes public; only on its review before production exists. */
  public: Schema.optionalKey(Schema.Array(ServicePublic)),
  /** The release's tag pushes to GitHub (`ReleaseTagPush`). */
  tags: Schema.Array(ReleaseTagPush),
});
export type ReleaseServicePlan = typeof ReleaseServicePlan.Type;

/**
 * Who a Zerops production is for, as the person answered it (HQ `spec/protocol.md`, production
 * shape): `small` creates every service one copy at the smallest size, `available` keeps the
 * production tier's high availability with every runtime on at least two copies. HQ keeps the
 * answer on production, so a release naming none follows it; with none kept the tier is created as
 * written.
 */
export const ProductionShape = Schema.Literals(["small", "available"]);
export type ProductionShape = typeof ProductionShape.Type;

/**
 * What the person set, service by service, before production is created (HQ `spec/delivery.md`,
 * production services), by hostname: `ha` a runtime on at least two containers or a managed
 * service on its `:ha` variant, a runtime's `maxContainers`, and each container's `cpuMode`,
 * whole `maxCpu` and `maxRam` in GB (a 0.125 GB step). HQ applies them over the shape to the
 * services the release creates and keeps them with it on production. A runtime's `ha` and
 * `maxContainers` left out follow the shape and its setup's line, now and at each later release.
 * `public` is whether a runtime gets a public address at its first deploy; left out, its setup says.
 */
export const ProductionServiceSettings = Schema.Struct({
  ha: Schema.optionalKey(Schema.Boolean),
  maxContainers: Schema.optionalKey(Schema.Int),
  cpuMode: Schema.Literals(["SHARED", "DEDICATED"]),
  maxCpu: Schema.Int,
  maxRam: Schema.Number,
  public: Schema.optionalKey(Schema.Boolean),
});
export const ProductionServiceChoices = Schema.Record(Schema.String, ProductionServiceSettings);
export type ProductionServiceChoices = typeof ProductionServiceChoices.Type;

/**
 * A release as the person was offered it: its name, the recipe repository's `main` head read with
 * the offer (never one read at the press), and each production service at its repository's `main`
 * head then. HQ tags that head only while it is still `main`.
 */
export const CreateReleaseRequest = Schema.Struct({
  /** The press's own id: the same person's press sent again under it is answered the release it made. */
  requestId: Schema.optionalKey(Schema.String),
  candidateKey: Schema.optionalKey(Schema.String),
  tag: ReleaseTag,
  groupHead: Sha,
  entries: Entries,
  planHash: Schema.optionalKey(Schema.String.check(Schema.isPattern(/^[0-9a-f]{64}$/u))),
  /** The ids of the vault gaps on screen at the press: HQ refuses a gap the person was not shown. */
  shownGaps: Schema.optionalKey(Schema.Array(Schema.String)),
  productionShape: Schema.optionalKey(ProductionShape),
  /**
   * The carried changes a release of part of `main` takes, as Work keys; absent, the whole
   * candidate. HQ cuts each repository at its newest chosen merge (G1). A Git production takes
   * everything merged, so a release to one names none.
   */
  selection: Schema.optionalKey(Schema.Array(Schema.String)),
  ...targetFields,
  preflight: Schema.optionalKey(Schema.Array(HqGitReleasePreflight)),
}).check(
  Schema.makeFilter((value) => {
    const verdict = releaseTargetMatches(value);
    if (verdict !== undefined) return verdict;
    if (value.target !== undefined && value.releaseTarget === undefined)
      return "Expected the reviewed attachment for an explicit target";
    if (value.target !== "git")
      return value.preflight === undefined ? undefined : "Expected Git preflight only for Git";
    const target = value.releaseTarget?.target;
    if (target?.kind !== "git" || value.preflight === undefined)
      return "Expected the reviewed direct-delivery preflight";
    if (value.selection !== undefined) return "Expected chosen changes only for Zerops";
    const entries = new Map(value.entries.map((entry) => [entry.service, entry.sha]));
    return value.preflight.length === entries.size &&
      new Set(value.preflight.map((review) => review.repo)).size === entries.size &&
      value.preflight.every(
        (review) =>
          review.verdict === "ready" &&
          review.ref === `refs/heads/${target.branch}` &&
          entries.get(review.repo) === review.sha,
      )
      ? undefined
      : "Expected a ready preflight for each fixed repository sha";
  }),
);
export type CreateReleaseRequest = typeof CreateReleaseRequest.Type;

/**
 * What a rollback does to the services production runs besides its deploys: the containers it turns,
 * and each service's line at the commits it goes back to.
 */
export const RollbackPlan = Schema.Struct({
  basis: Schema.optionalKey(Schema.String),
  leftByHand: Schema.optionalKey(Schema.Array(Schema.String)),
  /** The running services it stops: the release it goes back to has none of them. */
  stops: Schema.optionalKey(Schema.Array(Schema.String)),
  operations: Schema.Array(SettingsOperation),
  containers: Schema.Array(ServiceContainers),
});
export type RollbackPlan = typeof RollbackPlan.Type;

/**
 * Why HQ makes no release: the recipe repository's `main` moved since the offer, or what goes out
 * did (its candidate), or it has none; a release has the name already, or one is newer by version;
 * an entry names no production service of the application, or a commit that is not its repository's
 * `main` nor before it; the release rolled back to was refused; a branch production's release came
 * without a ready preflight of what it lists, or while its previous push is still under way;
 * production is still being set up (a Put live or an environment's setup holds it), its deploy
 * token not kept yet; production's review blocks it (its finding beside the refusal says what),
 * lacks a service the release needs and no reviewed plan creates it, changes a running service's
 * settings with no reviewed plan or cannot tell whether it does, or the reviewed plan is no longer
 * the one the current facts make; an entry's commit has no setup for its service's tier (its
 * finding beside the refusal names which); a rollback lists a service production no longer has.
 */
export const RELEASE_REFUSALS = [
  "group_moved",
  "candidate_moved",
  "production_moved",
  "no_group_main",
  "tag_taken",
  "tag_not_newer",
  "unknown_service",
  "entry_not_on_main",
  "release_not_approved",
  "git_release_blocked",
  "release_running",
  "production_preparing",
  "release_review_blocked",
  "release_creation_review_required",
  "release_plan_changed",
  "release_settings_review_required",
  "release_settings_unknown",
  "release_setup_missing",
  "release_rollback_service_missing",
] as const;

export type ReleaseRefusal = (typeof RELEASE_REFUSALS)[number];

/**
 * Why a tag's message is no release: it lists no service, has a line that is not `{service} {full
 * sha}`, or lists a service at two commits.
 */
export const RELEASE_MESSAGE_REFUSALS = [
  "release_empty",
  "release_line_unreadable",
  "release_service_twice",
] as const;

/** The message of a release listing `entries`: one `{service} {sha}` line each, by service. */
export function releaseMessage(entries: ReadonlyArray<ReleaseEntry>): string {
  return [...entries]
    .sort((left, right) => (left.service < right.service ? -1 : 1))
    .map((entry) => `${entry.service} ${entry.sha}\n`)
    .join("");
}

/**
 * What a release's message lists, by service, as main's broker read it: blank lines pass, any other
 * line that is not `{hostname} {full sha}` refuses the whole message — half a release would deploy
 * half an application — as does a service at two commits, or no service at all.
 */
export function parseReleaseMessage(
  message: string,
  target: "zerops" | "git" = "zerops",
):
  | { readonly entries: ReadonlyArray<ReleaseEntry> }
  | { readonly refused: (typeof RELEASE_MESSAGE_REFUSALS)[number] } {
  const found = new Map<string, string>();
  for (const raw of message.split("\n")) {
    const line = raw.trim();
    if (line === "") continue;
    const space = line.indexOf(" ");
    const service = space === -1 ? line : line.slice(0, space);
    const sha = space === -1 ? "" : line.slice(space + 1).trim();
    if (
      !(target === "git" ? Schema.is(RepoName)(service) : HOSTNAME.test(service)) ||
      !FULL_SHA.test(sha)
    )
      return { refused: "release_line_unreadable" };
    const listed = found.get(service);
    if (listed !== undefined && listed !== sha) return { refused: "release_service_twice" };
    found.set(service, sha);
  }
  if (found.size === 0) return { refused: "release_empty" };
  return {
    entries: [...found]
      .map(([service, sha]) => ({ service, sha }))
      .sort((left, right) => (left.service < right.service ? -1 : 1)),
  };
}

const versionOf = (tag: string) => {
  const match = TAG.exec(tag);
  return match === null ? undefined : [BigInt(match[1]!), BigInt(match[2]!), BigInt(match[3]!)];
};

/**
 * Two release names by version, numerically: `v0.10.0` after `v0.9.0`, whatever its digits; a name
 * that is no release before every one that is.
 */
export function compareReleaseTags(left: string, right: string): number {
  const a = versionOf(left);
  const b = versionOf(right);
  if (a === undefined || b === undefined) return a === b ? 0 : a === undefined ? -1 : 1;
  for (let i = 0; i < 3; i++) {
    if (a[i]! !== b[i]!) return a[i]! > b[i]! ? 1 : -1;
  }
  return 0;
}

/** The name the next release is offered: the patch over the newest by version; `v0.1.0` first. */
export function nextPatch(tags: ReadonlyArray<string>): string {
  const newest = tags
    .filter((tag) => versionOf(tag) !== undefined)
    .reduce<string | undefined>(
      (best, tag) => (best === undefined || compareReleaseTags(tag, best) > 0 ? tag : best),
      undefined,
    );
  const version = newest === undefined ? undefined : versionOf(newest);
  if (version === undefined) return "v0.1.0";
  const [major, minor, patch] = version;
  return `v${String(major)}.${String(minor)}.${String(patch! + 1n)}`;
}
