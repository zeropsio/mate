/**
 * An application's flow, joined from the parts each party proves (`projectFlows.ts`): HQ says which
 * of its projects are its stage and production and how each deploy went, what is waiting to land
 * and what landed, and what was released; its recipe says which tiers it can add and the
 * repository each runtime builds from; the account says which projects it holds and what each
 * service runs. Each application's flow is the same object until one of its own parts changes, so
 * one application answering never republishes another.
 */
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import {
  flowAppChanges,
  flowReleaseOf,
  nameStopByRelease,
  releaseCandidate,
  compareForRelease,
  releaseEntries,
  releaseRow,
  type AppRecipe,
  type CompareReads,
  type FlowPullRequest,
  type FlowRelease,
  type MovedCommits,
  type ProductionRun,
  WAITING_ON_COMPARISON,
  WAITING_ON_PRODUCTION,
  type ReleaseGate,
  type ReleaseComparison,
  type ReleaseEntry,
  type Moved,
  type GroupEnvironmentTier,
  type FlowReleaseRow,
} from "../../zerops/index.ts";
import type { UnreadEnvironment } from "../../zerops/hq/index.ts";
import type { HqChange, RepoListEntry } from "@t3tools/shared/hqChanges";
import type {
  HqNavigationAppReleases,
  HqNavigationChange,
  HqNavigationReleaseOffer,
} from "@t3tools/shared/hqStream";
import {
  canonicalEnvironmentRow,
  zeropsProjectOf,
  type CanonicalEnvironmentRow,
} from "../../zerops/groupRows.ts";
import type {
  CanonicalGroupEnvironmentRowInput,
  CanonicalGroupStops,
} from "../../zerops/groupDeploys.ts";
import { runsRelease } from "../../zerops/releaseCompare.ts";
import { compareReleaseTags, type HqReleaseTarget, type Release } from "@t3tools/shared/hqRelease";
import {
  type GitReleaseReviewFacts,
  isReleaseTag,
  liveRelease,
  releaseMoving,
  runsNewerParts,
} from "../../zerops/release.ts";
import { productionCommit } from "../../zerops/serviceRun.ts";
import {
  releaseOthersOf,
  releaseOfferWords,
  rollbackOthersOf,
  type ReleaseOthers,
} from "../../zerops/appOffers.ts";
import type { HqOutsideEnvironment } from "@t3tools/shared/hqEnvironment";

type ComparedCommits = MovedCommits & { readonly again?: (() => void) | undefined };

/** What *Release* offers on a project, when it is offered at all. */
/** A release offer's counts with the titles it carries, from the application's detail where read. */
type OfferSummary = HqNavigationReleaseOffer["summary"] & {
  readonly subjects?: ReadonlyArray<string> | undefined;
  readonly more?: number | undefined;
};

export interface ZeropsReleaseOffer {
  readonly problems?: HqNavigationAppReleases["problems"] | undefined;
  readonly releaseTarget?: HqReleaseTarget | undefined;
  readonly git?: GitReleaseReviewFacts | undefined;
  readonly comparisonFailure?:
    | { readonly reason: string; readonly again?: (() => void) | undefined }
    | undefined;
  readonly summary?: OfferSummary | undefined;
  /** "pending" while HQ has not read what a release would carry: `summary` then counts nothing. */
  readonly summaryRead?: "pending" | undefined;
  readonly gate: ReleaseGate;
  /**
   * HQ's offer to this person (`can`'s `release`), its refusal in words; `undefined` while HQ
   * has not said. HQ asks it again at the press.
   */
  readonly permission: ReleaseGate | undefined;
  /** Whose a release HQ does not let the reader make is (`releaseOthersOf`). */
  readonly others: ReleaseOthers;
  /**
   * A roll back to an earlier release: HQ's rule for this person rolling back (`releaserOf`), its
   * refusal in a roll back's words, and whose it is when it refuses them (`rollbackOthersOf`).
   */
  readonly rollback: {
    readonly permission: ReleaseGate | undefined;
    readonly others: ReleaseOthers;
  };
  /** The recipe's `main` as read with the offer: what the release tags; HQ refuses one that moved. */
  readonly groupHead: string | undefined;
  /** The next patch, suggested from the newest existing tag. */
  readonly suggestion: string;
  readonly comparison: ReadonlyArray<ReleaseComparison>;
  /** What the tag would list — what the verb tags, so it matches what was shown. */
  readonly entries: ReadonlyArray<ReleaseEntry>;
  /**
   * The release tag on its way to production; Release waits for it. The offer's own word counts
   * only for a release the list does not hold yet.
   */
  readonly inFlight: string | undefined;
  /**
   * What pressing it would put live, per repository HQ compared (`movedCommits`): the commits
   * `main` has that its services do not run. With squash merges each is one task delivered.
   * Nothing until all of it is known — the gate holds Release until then.
   */
  readonly contents: ReadonlyArray<Moved>;
  /** Whether HQ's comparison is in: until then `contents` is empty for want of an answer. */
  readonly contentsKnown: boolean;
  /** Production's services whose commit cannot be told: what goes live on them is not said. */
  readonly untold: ReadonlyArray<string>;
  /**
   * What each production service runs (`productionRuns`), whole; `undefined` until it is known. A
   * roll back compares from it what leaves production and what comes back.
   */
  readonly runs: ReadonlyMap<string, ProductionRun> | undefined;
  /** The repository each production runtime builds from (the recipe's); `undefined` until read. */
  readonly repositories: ReadonlyMap<string, string> | undefined;
  /**
   * The setup each production runtime builds with (the recipe's); `undefined` until read, and for
   * a release that deploys no Zerops services.
   */
  readonly setups: ReadonlyMap<string, string> | undefined;
}

/** Whether HQ answered an application's releases: not yet, answered, or refused. */
type ReleasesRead = "unread" | "answered" | "refused";

/** One project's flow: its environments, what is waiting, what was released. */
export interface ZeropsProjectFlow {
  readonly groupId: string;
  readonly declarations: CanonicalGroupStops["declarations"];
  /**
   * Whether HQ has told the project's environments: until then `declarations` is empty for want of
   * an answer, not because the project has none.
   */
  readonly declarationsRead: boolean;
  /** Stages first, then the production — the order code travels. */
  readonly environments: ReadonlyArray<CanonicalEnvironmentRow>;
  readonly environmentInputs: CanonicalGroupStops["environments"];
  /** Environments HQ sent that this build cannot read: present, never an application without them. */
  readonly unreadEnvironments: ReadonlyArray<UnreadEnvironment>;
  /** The tiers the recipe on `main` holds; empty until it is read (`recipeRead`). */
  readonly recipeTiers: ReadonlyArray<GroupEnvironmentTier>;
  /** Whether the recipe on `main` is read: until it is, `recipeTiers` is empty for want of an answer. */
  readonly recipeRead: boolean;
  /** Every open change a push reached on the project's repositories, as HQ's stream says. */
  readonly pullRequests: ReadonlyArray<FlowPullRequest>;
  /**
   * Whether HQ's stream has told the project's changes: until then
   * `pullRequests` is empty for want of an answer, not of a change, and the
   * left menu draws no change row. Once told, they stand through a stream
   * that goes quiet.
   */
  readonly changesKnown: boolean;
  /**
   * Why its changes were never told: HQ not answering while none are held. `undefined` once
   * they are, or while HQ answers.
   */
  readonly changesFailure?: string | undefined;
  /** The changes that have landed — what a conversation's timeline places. */
  readonly merged: ReadonlyArray<FlowPullRequest>;
  /** Newest first. */
  readonly releases: ReadonlyArray<FlowReleaseRow>;
  /**
   * Whether HQ answered the application's releases: `unread` while it is asked, `answered`, or
   * `refused` where HQ's read of the application failed or ended without them. Until answered,
   * `releases` is empty for want of an answer, and production's chip says only what the platform
   * says.
   */
  readonly releasesRead: ReleasesRead;
  /**
   * The application's repositories with their `main`, as HQ last listed them; `undefined` until it
   * answered. What a history and a release read from.
   */
  readonly repos: ReadonlyArray<RepoListEntry> | undefined;
  readonly release: ZeropsReleaseOffer;
  /**
   * Its production environment of the `outside` kind, from its environment list: deployed outside
   * Mate, as somebody said in HQ; absent where none stands. It is no stop: nothing deploys to it.
   */
  readonly outside?: HqOutsideEnvironment | undefined;
}

/** One group's changes as its flow shows them: the open ones a push reached, and the landed. */
export interface GroupChanges {
  readonly pullRequests: ReadonlyArray<FlowPullRequest>;
  readonly merged: ReadonlyArray<FlowPullRequest>;
}

/** Stands for an application's detail no surface holds, as a key of {@link changeRows}. */
const UNHELD_DETAIL: ReadonlyArray<HqChange> = [];

/**
 * Each application's changes as rows, by the identity of its menu rows and of its detail's changes
 * as HQ last sent them, so an application nothing came down for keeps its rows.
 */
const changeRows = new WeakMap<
  ReadonlyArray<HqNavigationChange>,
  WeakMap<ReadonlyArray<HqChange>, Map<string, GroupChanges>>
>();

/**
 * Every application's changes as its group's flow shows them, at HQ's official address: the open
 * ones from HQ's navigation, with what a held detail adds.
 */
export function groupChangesOf(
  open: Readonly<Record<string, ReadonlyArray<HqNavigationChange>>>,
  detail: ReadonlyMap<string, ReadonlyArray<HqChange>>,
  hqAddress: string,
): ReadonlyMap<string, GroupChanges> {
  const rows = new Map<string, GroupChanges>();
  for (const [appId, listed] of Object.entries(open)) {
    const held = detail.get(appId);
    let byDetail = changeRows.get(listed);
    if (byDetail === undefined) {
      byDetail = new WeakMap();
      changeRows.set(listed, byDetail);
    }
    let byAddress = byDetail.get(held ?? UNHELD_DETAIL);
    if (byAddress === undefined) {
      byAddress = new Map();
      byDetail.set(held ?? UNHELD_DETAIL, byAddress);
    }
    let shown = byAddress.get(hqAddress);
    if (shown === undefined) {
      shown = flowAppChanges({ appId, open: listed, detail: held, hqAddress });
      byAddress.set(hqAddress, shown);
    }
    rows.set(appId, shown);
  }
  return rows;
}

/** What the flow says while HQ has never told it any change, and does not answer. */
export const HQ_CHANGES_UNANSWERED = "No answer right now.";

/** What a release lists while HQ's repositories or the recipe are not read. */
const NOTHING_TO_LIST: ReadonlyMap<string, string> = new Map();

/**
 * What a release of a group would put live, the production services nothing is told of, and what
 * each production service runs (`productionRuns`) — what a roll back compares from.
 */
export interface ReleaseLive {
  readonly git?: Omit<GitReleaseReviewFacts, "repositories"> | undefined;
  /** What HQ compared; `undefined` where nothing was asked of it (the release stays unasked). */
  readonly moved: ComparedCommits | undefined;
  readonly untold: ReadonlyArray<string>;
  readonly runs: ReadonlyMap<string, ProductionRun> | undefined;
}

/** What to ask HQ of a group's release, and what production runs, which it is asked from. */
export interface ReleasePlan extends CompareReads {
  readonly running: ReadonlyMap<string, ProductionRun>;
}

/** What goes live while nothing has been asked of HQ: what production runs is not known yet. */
export const NOT_COMPARED: MovedCommits = { state: "reading", waitingOn: WAITING_ON_COMPARISON };
/** What goes live while what production runs is not read: nothing can be asked of HQ yet. */
export const PRODUCTION_UNREAD: MovedCommits = {
  state: "reading",
  waitingOn: WAITING_ON_PRODUCTION,
};
/** What a release waits on while HQ has not said what it offers. */
const WAITING_ON_OFFER = "the check of what can be released";
const NOT_ASKED: ReleaseLive = { moved: undefined, untold: [], runs: undefined };

/** What a flow's key says of what goes live: the commits each comparison moves, or its state. */
function liveKey(live: MovedCommits | undefined): unknown {
  if (live?.state !== "known") return live;
  return live.moved.map(({ repository, services, commits, total }) => [
    repository,
    services,
    total,
    commits.map(({ sha }) => sha),
  ]);
}

/** Stands for a part a group has no answer for, as a key of {@link joinedFlows}. */
const UNREAD_HALF = {};

/**
 * Every group's flow, by the identity of its parts — its stops, its releases, its changes: a group
 * whose parts did not change keeps its flow object.
 */
const joinedFlows = new WeakMap<
  object,
  WeakMap<object, WeakMap<object, Map<string, ZeropsProjectFlow>>>
>();

/**
 * Joins each group's parts into its flow. A group is shown once any part
 * answered.
 */
export function joinProjectFlows(input: {
  readonly groups: ReadonlyArray<{ readonly groupId: string }>;
  readonly running?: ReadonlyMap<string, ReadonlySet<string>> | undefined;
  readonly review?: boolean | undefined;
  readonly navigationOffers?:
    | Readonly<
        Record<
          string,
          | (NonNullable<HqNavigationAppReleases["releaseOffer"]> & {
              readonly summary: OfferSummary;
            })
          | null
          | undefined
        >
      >
    | undefined;
  /** Each group's stops, by its id, while HQ has told its environments. */
  readonly stops: ReadonlyMap<string, CanonicalGroupStops>;
  /** Each group's releases as HQ records them, newest first, by its id, once HQ answered. */
  readonly releases: ReadonlyMap<string, ReadonlyArray<Release>>;
  /** Each group's repositories with their `main`, read with its releases. */
  readonly repos: ReadonlyMap<string, ReadonlyArray<RepoListEntry>>;
  /** Each group's recipe on `main`: the repository each production runtime builds from. */
  readonly recipes: ReadonlyMap<string, AppRecipe>;
  /** HQ's rule for this person releasing each group, in its words; absent while it cannot be asked. */
  readonly permissions: ReadonlyMap<string, ReleaseGate | undefined>;
  /** The same rule for a roll back, said in a roll back's words. */
  readonly rollbackPermissions: ReadonlyMap<string, ReleaseGate | undefined>;
  /** Why nobody can roll a group's Production back now: it has none, or it is being removed. */
  readonly rollbackBlocked?: ReadonlyMap<string, string>;
  /**
   * What a release of each group would put live, as HQ compared it, and the production services
   * whose commit cannot be told; absent while not asked.
   */
  readonly live: ReadonlyMap<string, ReleaseLive>;
  /** Each group's changes, by its id, once HQ told them; `null` without HQ's address to link. */
  readonly changes: ReadonlyMap<string, GroupChanges> | null;
  /** Why HQ has told nothing of them, while it does not answer. */
  readonly changesFailure: string | undefined;
  /** The groups whose detail HQ refused or ended without their releases (`hqAppDetail.failure`). */
  readonly releasesRefused?: ReadonlySet<string> | undefined;
  /** Why the grant withholds a project, by project id, for each project it withholds alone. */
  readonly withheld: ReadonlyMap<string, string>;
}): ReadonlyMap<string, ZeropsProjectFlow> {
  const flows = new Map<string, ZeropsProjectFlow>();
  for (const group of input.groups) {
    const navigationOffer = input.navigationOffers?.[group.groupId];
    const git = navigationOffer?.releaseTarget?.target.kind === "git";
    // Releases measure Zerops environments only: an environment HQ delivers to Git runs nothing here.
    const told = git ? undefined : input.stops.get(group.groupId);
    const stops =
      told === undefined
        ? undefined
        : {
            ...told,
            declarations: told.declarations.filter(({ target }) => target.kind === "zerops"),
            environments: told.environments.filter(({ target }) => target.kind === "zerops"),
          };
    const records = input.releases.get(group.groupId);
    const changes = input.changes?.get(group.groupId);
    if (
      stops === undefined &&
      records === undefined &&
      changes === undefined &&
      navigationOffer == null
    )
      continue;
    let byReleases = joinedFlows.get(told ?? UNREAD_HALF);
    if (byReleases === undefined) {
      byReleases = new WeakMap();
      joinedFlows.set(told ?? UNREAD_HALF, byReleases);
    }
    let byChanges = byReleases.get(records ?? UNREAD_HALF);
    if (byChanges === undefined) {
      byChanges = new WeakMap();
      byReleases.set(records ?? UNREAD_HALF, byChanges);
    }
    let byGroup = byChanges.get(changes ?? UNREAD_HALF);
    if (byGroup === undefined) {
      byGroup = new Map();
      byChanges.set(changes ?? UNREAD_HALF, byGroup);
    }
    const withheld = new Map(
      (stops?.environments ?? []).flatMap((entry) => {
        const projectId = zeropsProjectOf(entry);
        const notice = projectId === undefined ? undefined : input.withheld.get(projectId);
        return notice === undefined ? [] : [[entry.id, notice] as const];
      }),
    );
    const repos = input.repos.get(group.groupId);
    const recipe = git ? undefined : input.recipes.get(group.groupId);
    const permission = input.permissions.get(group.groupId);
    const rollbackPermission = input.rollbackPermissions.get(group.groupId);
    const rollbackBlocked = input.rollbackBlocked?.get(group.groupId);
    const live = input.live.get(group.groupId) ?? NOT_ASKED;
    const changesFailure = input.changesFailure;
    const releasesRead: ReleasesRead =
      records !== undefined
        ? "answered"
        : input.releasesRefused?.has(group.groupId) === true
          ? "refused"
          : "unread";
    const target = stops?.environments.find(({ tier }) => tier === "production")?.target;
    const running = target?.kind === "zerops" ? input.running?.get(target.projectId) : undefined;
    const key = JSON.stringify([
      running === undefined ? null : [...running],
      navigationOffer,
      releasesRead,
      input.review,
      group.groupId,
      changes === undefined ? (changesFailure ?? null) : null,
      [...withheld],
      repos ?? null,
      recipe === undefined
        ? null
        : [
            recipe.head,
            recipe.tiers,
            [...recipe.productionRepositories],
            [...recipe.productionSetups],
          ],
      permission ?? null,
      rollbackPermission ?? null,
      rollbackBlocked ?? null,
      liveKey(live.moved),
      live.untold,
      live.runs === undefined ? null : [...live.runs],
      live.git === undefined
        ? null
        : {
            ...live.git,
            delivery:
              live.git.delivery === undefined
                ? undefined
                : {
                    ...live.git.delivery,
                    lastPushed: [...live.git.delivery.lastPushed],
                  },
          },
    ]);
    let flow = byGroup.get(key);
    if (flow === undefined) {
      flow = projectFlow(
        group,
        { stops, running, records, releasesRead, changes, changesFailure },
        {
          repos,
          recipe,
          permission,
          rollbackPermission,
          rollbackBlocked,
          live,
          navigationOffer,
          review: input.review,
        },
        withheld,
      );
      byGroup.set(key, flow);
    }
    flows.set(group.groupId, flow);
  }
  return flows;
}

/**
 * A stop's row. A production is named by the release that is live there, where one is; a stage, and
 * a production without one, keep the first labelled service's name.
 */
export function canonicalStopRow(
  entry: CanonicalGroupEnvironmentRowInput,
  releases: ReadonlyArray<FlowReleaseRow> | undefined,
  /** The last release HQ says landed, which names the row until its releases are read. */
  landed?: string | undefined,
): CanonicalEnvironmentRow {
  const row = canonicalEnvironmentRow(entry);
  if (releases !== undefined) {
    const live = entry.tier === "production" ? liveRelease(releases) : undefined;
    return live === undefined ? row : nameStopByRelease(row, live.tag);
  }
  // A part a later release left unchanged keeps the name of the release that deployed it.
  const deployedBy = row.version.sha === undefined ? undefined : row.version.label;
  return entry.tier === "production" &&
    landed !== undefined &&
    deployedBy !== undefined &&
    isReleaseTag(deployedBy) &&
    compareReleaseTags(landed, deployedBy) > 0
    ? nameStopByRelease(row, landed)
    : row;
}
/** What a release compares production against: the commit each of its services runs, by hostname. */
function productionRunning(
  environments: ReadonlyArray<CanonicalGroupEnvironmentRowInput>,
): ReadonlyMap<string, string> {
  const production = new Map<string, string>();
  for (const environment of environments) {
    if (environment.tier !== "production") continue;
    if (environment.git !== undefined) {
      for (const [repo, sha] of environment.git.lastPushed) production.set(repo, sha);
      continue;
    }
    for (const service of environment.services) {
      const sha = productionCommit(service);
      if (sha === undefined || production.has(service.hostname)) continue;
      production.set(service.hostname, sha);
    }
  }
  return production;
}

function projectFlow(
  group: { readonly groupId: string },
  halves: {
    readonly stops: CanonicalGroupStops | undefined;
    readonly running: ReadonlySet<string> | undefined;
    /** Its releases as HQ records them, newest first; `undefined` until HQ answered. */
    readonly records: ReadonlyArray<Release> | undefined;
    readonly releasesRead: ReleasesRead;
    readonly changes: GroupChanges | undefined;
    readonly changesFailure: string | undefined;
  },
  /** What a release is offered from; each `undefined` until it is read or can be asked. */
  offered: {
    readonly repos: ReadonlyArray<RepoListEntry> | undefined;
    readonly recipe: AppRecipe | undefined;
    readonly permission: ReleaseGate | undefined;
    readonly rollbackPermission: ReleaseGate | undefined;
    readonly rollbackBlocked: string | undefined;
    readonly live: ReleaseLive;
    readonly review?: boolean | undefined;
    readonly navigationOffer?: HqNavigationAppReleases["releaseOffer"] | undefined;
  },
  /** Why the grant withholds each of the group's environments it withholds alone, by environment id. */
  withheld: ReadonlyMap<string, string>,
): ZeropsProjectFlow {
  const { stops, records, changes } = halves;
  const navigation = offered.navigationOffer;
  const attachment = navigation?.releaseTarget;
  const gitTarget = attachment?.target.kind === "git";
  const environmentInputs = gitTarget ? [] : (stops?.environments ?? []);
  // A production the grant withholds shows nothing it runs, so
  // nothing is measured against it, and no release is listed.
  const withheldProduction = environmentInputs.find(
    (entry) => entry.tier === "production" && withheld.has(entry.id),
  );
  const productionWithheld =
    withheldProduction === undefined ? undefined : withheld.get(withheldProduction.id);
  const production = gitTarget
    ? new Map<string, string>()
    : productionRunning(environmentInputs.filter((entry) => !withheld.has(entry.id)));
  const releaseList = (records ?? []).map((record): FlowRelease => {
    const release = flowReleaseOf(record);
    return gitTarget ? { ...release, pushed: true } : release;
  });
  const runs = liveRelease(releaseList);
  const mixed = runsNewerParts(releaseList);
  const offeredInFlight = navigation?.inFlight ?? undefined;
  const inFlight =
    offeredInFlight !== undefined && !releaseList.some((entry) => entry.tag === offeredInFlight)
      ? offeredInFlight
      : releaseList.find(releaseMoving)?.tag;
  // Known once HQ has told the environments: an application holds a production in whatever state
  // HQ records it, and one with none has nothing to release to, nor to roll back.
  const hasProduction =
    stops === undefined
      ? undefined
      : environmentInputs.some((entry) => entry.tier === "production");
  const { running } = halves;
  const destination = environmentInputs.find((entry) => entry.tier === "production");
  const matches = (target: HqReleaseTarget | undefined) =>
    target === undefined ||
    (target.environmentId === destination?.id &&
      target.target.kind === "zerops" &&
      destination.target.kind === "zerops" &&
      target.target.projectId === destination.target.projectId);
  const current =
    runs !== undefined &&
    productionWithheld === undefined &&
    destination !== undefined &&
    matches(attachment) &&
    matches(runs.releaseTarget) &&
    runsRelease(
      runs,
      destination.services.filter(
        (service) =>
          service.serviceId !== undefined &&
          running?.has(service.serviceId) === true &&
          (offered.recipe === undefined ||
            offered.recipe.productionRepositories.has(service.hostname)),
      ),
    );
  const releaseRows = releaseList.map((entry, at) => {
    const older = runs !== undefined && at > releaseList.indexOf(runs);
    const row = releaseRow(entry, runs, { mixed, older, current: entry === runs && current });
    return hasProduction === true && offered.rollbackBlocked === undefined
      ? row
      : { ...row, rollBack: false };
  });
  // Until HQ's releases, its repositories and the recipe are read, nothing is known to release:
  // the gate says it is checking.
  const { repos, recipe, permission, live } = offered;
  const projected = live.git;
  // The standing and preflight of this very attachment, never of one it replaced.
  const sameAttachment =
    gitTarget &&
    projected?.attachment.environmentId === attachment.environmentId &&
    projected.attachment.createdAt === attachment.createdAt &&
    projected.attachment.target.kind === "git" &&
    projected.attachment.target.branch === attachment.target.branch &&
    projected.attachment.target.delivery === attachment.target.delivery;
  const delivery = sameAttachment ? projected.delivery : undefined;
  const read =
    records === undefined || repos === undefined
      ? undefined
      : gitTarget
        ? releaseCandidate({ target: attachment.target, repos })
        : recipe === undefined ||
            (recipe.head !== undefined &&
              !repos.some(({ name, mainHead }) => name === RECIPE_REPO && mainHead === recipe.head))
          ? undefined
          : releaseCandidate({ productionRepositories: recipe.productionRepositories, repos });
  const candidate = read?.candidate ?? NOTHING_TO_LIST;
  const offer = {
    entries: releaseEntries(candidate),
    comparison: compareForRelease({
      candidate,
      production: gitTarget ? (delivery?.lastPushed ?? NOTHING_TO_LIST) : production,
    }),
    contents: live.moved?.state === "known" ? live.moved.moved : [],
    contentsKnown: live.moved?.state === "known",
    suggestion: "",
  };
  // HQ's gate is the release's own standing, the same for everyone; whether this person may
  // release is their own verdict (`permission`), and a refusal of it wins.
  const ownerGate: ReleaseGate =
    navigation === undefined
      ? { allowed: false, reason: "Release offer is unknown." }
      : navigation === null
        ? { allowed: false, reason: "Checking what can be released…", waitingOn: WAITING_ON_OFFER }
        : permission?.allowed === false
          ? permission
          : navigation.gate.allow
            ? { allowed: true }
            : { allowed: false, reason: releaseOfferWords(navigation) ?? "" };
  // What a release still read waits on, named on the sheet instead of a bare wait.
  const waitingOn =
    records === undefined
      ? "the merged changes' records"
      : repos === undefined
        ? "the application's repositories"
        : read === undefined
          ? "production's setup in the recipe"
          : live.moved?.state === "reading"
            ? (live.moved.waitingOn ?? WAITING_ON_COMPARISON)
            : gitTarget && delivery === undefined
              ? "the Git target's standing"
              : WAITING_ON_OFFER;
  const gate: ReleaseGate =
    gitTarget && !ownerGate.allowed
      ? ownerGate
      : gitTarget && delivery?.release.allowed === false
        ? { allowed: false, reason: delivery.release.reason ?? delivery.line }
        : offered.review &&
            (read === undefined ||
              live.moved?.state === "reading" ||
              (gitTarget &&
                (delivery === undefined || navigation == null || navigation.head === null)))
          ? { allowed: false, reason: "Checking what can be released…", waitingOn }
          : offered.review && live.moved?.state === "failed"
            ? {
                allowed: false,
                reason: `Can't check what can be released: ${live.moved.reason.replace(/\.$/u, "")}.`,
              }
            : !gitTarget && read !== undefined && offer.entries.length === 0 && ownerGate.allowed
              ? // Production's own setup names what a release deploys: naming no part, it has none.
                { allowed: false, reason: "Production's setup lists no part to deploy." }
              : ownerGate;
  return {
    groupId: group.groupId,
    declarations: stops?.declarations ?? [],
    declarationsRead: stops !== undefined,
    environments: environmentInputs.map((entry) => canonicalStopRow(entry, releaseRows)),
    environmentInputs,
    unreadEnvironments: stops?.unread ?? [],
    recipeTiers: recipe?.tiers ?? [],
    recipeRead: recipe !== undefined,
    pullRequests: changes?.pullRequests ?? [],
    changesKnown: changes !== undefined,
    changesFailure: changes === undefined ? halves.changesFailure : undefined,
    merged: changes?.merged ?? [],
    releases: releaseRows,
    releasesRead: halves.releasesRead,
    repos,
    // A production the grant withholds is measured against nothing, and offers nothing.
    release:
      productionWithheld === undefined
        ? {
            ...offer,
            ...(navigation?.problems !== undefined ? { problems: navigation.problems } : {}),
            releaseTarget: attachment,
            gate,
            suggestion: navigation?.suggestion ?? offer.suggestion,
            summary: navigation?.summary,
            summaryRead: navigation?.summaryRead,
            comparisonFailure: live.moved?.state === "failed" ? live.moved : undefined,
            permission,
            others: releaseOthersOf(navigation),
            rollback:
              offered.rollbackBlocked === undefined
                ? {
                    permission: offered.rollbackPermission,
                    others: rollbackOthersOf(navigation),
                  }
                : {
                    permission: { allowed: false, reason: offered.rollbackBlocked },
                    others: rollbackOthersOf(undefined),
                  },
            groupHead: gitTarget ? (navigation?.head ?? undefined) : read?.groupHead,
            ...(gitTarget
              ? {
                  git: {
                    attachment: { ...attachment, target: attachment.target },
                    delivery,
                    repositories: read?.repositories,
                    replaceTokenPermission: projected?.replaceTokenPermission,
                    preflight: sameAttachment ? projected.preflight : undefined,
                  },
                }
              : {}),
            inFlight,
            untold: live.untold,
            runs: gitTarget ? undefined : live.runs,
            repositories: gitTarget
              ? new Map([...candidate.keys()].map((repo) => [repo, repo]))
              : recipe?.productionRepositories,
            setups: gitTarget ? undefined : recipe?.productionSetups,
          }
        : {
            ...offer,
            gate: { allowed: false, reason: productionWithheld },
            permission,
            others: releaseOthersOf(undefined),
            rollback: {
              permission: offered.rollbackPermission,
              others: rollbackOthersOf(undefined),
            },
            groupHead: undefined,
            comparison: [],
            entries: [],
            inFlight,
            contents: [],
            contentsKnown: false,
            untold: [],
            runs: undefined,
            repositories: undefined,
            setups: undefined,
          },
  };
}
