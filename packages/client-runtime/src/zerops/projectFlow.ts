/**
 * The project's flow: who is working, what is waiting to land, where it
 * runs, what was released (spec §10.11, D26).
 *
 * One project (a group) has Mates and environments, and its code travels one
 * way — a Mate's branch, its change in HQ, the stage that follows `main`, a
 * release, the production. The left menu draws that as a timeline under each
 * project, the projects screen as rows under the Mates, and a Mate's own Git
 * tab shows only its own leg of it. All three read what this module decides,
 * so no surface grows a second opinion about whose change it is or whether a
 * release can be gone back to (design system R5).
 *
 * ## Whose change it is
 *
 * HQ records the Mate that opened each change (SPEC §3.2a), and a change sits
 * under that Mate: only Mates open changes, as people do not push (SPEC §5.4).
 * A change in the application's recipe repository is a recipe change (kind
 * `recipe`, SPEC §3.2c): it changes what the environments are made of, not
 * what runs in them.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 *
 * @module projectFlow
 */

import {
  changeHasHead,
  changeUrl,
  isActiveChange,
  type HqChange,
  type HqAcceptedVersionFacts,
  type HqCorePush,
  repoUrl,
} from "@t3tools/shared/hqChanges";
import type { HqPullRequest } from "@t3tools/shared/hqGithub";
import type { HqNavigationChange } from "@t3tools/shared/hqStream";
import { DESIGN_CHANGE_TITLE, RECIPE_PROPOSAL_TITLE } from "@t3tools/shared/hqRecipe";
import { RECIPE_REPO } from "@t3tools/shared/recipeRepo";
import { listWords } from "@t3tools/shared/listWords";
import { isSlashCommand } from "@t3tools/shared/userAsk";

import { productionProjectOf, type EnvironmentPlace } from "./groupRows.ts";
import { changePressWords } from "./applicationLadder.ts";
import { recordedLive, releaseMissedWords, type GitMiss } from "./release.ts";
import { movedCount, type Moved } from "./releaseCompare.ts";
import { mergedByOf } from "./work/changeByline.ts";
import { changeWorkTitle } from "./work/workTitle.ts";

export type FlowPullRequestKind = "code" | "recipe";

type ChangeStandingRecord = {
  readonly [
    Field in
      | "said"
      | "mateWork"
      | "standing"
      | "may"
      | "asks"
      | "next"
      | "open"
      | "mergeAsks"
      | "mergeCandidates"
      | "previewBuild"
      | "base"
      | "holds"
      | "heldBy"
  ]?: HqNavigationChange[Field] | undefined;
} & { readonly acceptedVersion?: HqAcceptedVersionFacts | undefined };

/** What a change is in one repository it touches, as every surface shows it. */
export interface FlowChangeRepo {
  /** The repository's name in its application. */
  readonly repo: string;
  /**
   * The repository at HQ (`repoUrl`), by which a lease's checkout finds its change: a lease names
   * its `repo` by the shared HQ's git address, with the organization, and the two are compared by
   * the application and repository they name (`leaseOfRepository`). Absent where it was not built
   * from HQ's address.
   */
  readonly url?: string | undefined;
  /** The change's head there; absent until its branch there holds one, and on a navigation row. */
  readonly headSha?: string | undefined;
  /**
   * The commit it landed as on that repository's `main`, once merged there: what a release's list
   * of commits names it by.
   */
  readonly mergedSha?: string | undefined;
  /** HQ's latest own push on its branch there; absent where HQ never moved it. */
  readonly corePush?: HqCorePush | undefined;
  /** Its pull request on GitHub there; absent where none. */
  readonly pullRequest?: HqPullRequest | undefined;
}

/** Each repository a flow change merged into, with the commit it landed as there. */
export const flowLandings = (
  pull: Pick<FlowPullRequest, "repos">,
): ReadonlyArray<{ readonly repo: string; readonly sha: string }> =>
  pull.repos.flatMap(({ repo, mergedSha }) =>
    mergedSha === undefined ? [] : [{ repo, sha: mergedSha }],
  );

/**
 * The checks of a change's pull requests as one: failing where any fails, pending where any runs,
 * passing where every reported one passes; none while none reported.
 */
export function pullRequestChecks(change: {
  readonly repos?:
    | ReadonlyArray<{ readonly pullRequest?: Pick<HqPullRequest, "checks"> | undefined }>
    | undefined;
}): "failing" | "pending" | "passing" | undefined {
  const checks = (change.repos ?? []).flatMap(({ pullRequest }) =>
    pullRequest?.checks === undefined ? [] : [pullRequest.checks],
  );
  if (checks.length === 0) return undefined;
  if (checks.includes("failing")) return "failing";
  return checks.includes("pending") ? "pending" : "passing";
}

/** One open pull request of the project, as every surface shows it. */
export interface FlowPullRequest extends ChangeStandingRecord {
  /** HQ's Work verdict: only its detail record carries it; absent on a row from navigation. */
  readonly work?: HqChange["work"] | undefined;
  readonly authorUserId?: string | null | undefined;
  /** The person HQ recorded for the Merge that landed it (`HqChange.merge.by`); absent until it merged. */
  readonly mergedBy?: string | undefined;
  readonly task?: HqChange["task"];
  readonly recipeValidation?: HqChange["recipeValidation"] | undefined;
  readonly problems?: HqChange["problems"] | undefined;
  /** Each repository the change touches, in its merge order. */
  readonly repos: ReadonlyArray<FlowChangeRepo>;
  readonly number: number;
  readonly title: string;
  readonly kind: FlowPullRequestKind;
  /** The Mate that works on it: the one that opened it, or one it was handed to (SPEC §5.4). */
  readonly mateProjectId: string;
  /**
   * HQ's word that its Mate is no longer the application's (`HqChange.mateGone`): it waits for a
   * person to close it or hand it to another Mate. Absent otherwise.
   */
  readonly mateGone?: true | undefined;
  /** The branch it is on (`HqChange.branch`). */
  readonly branch?: string | undefined;
  readonly url: string | undefined;
  /**
   * Whether it has already landed.
   *
   * The flows every surface reads carry the open changes, so this was always
   * false and nobody needed it. A change's own page can now be asked for a
   * landed one by number, and a page that offered *Merge* on a change that had
   * merged an hour ago would be lying twice over.
   */
  readonly merged: boolean;
  /** When it landed — the moment a timeline places it. Absent unless `merged`. */
  readonly mergedAt: string | undefined;
  /** When it closed (`HqChange.closedAt`): a dropped change's ended lane orders it by this. */
  readonly closedAt?: string | undefined;
  /**
   * Whether it was the application's first merged code change, as HQ decided when it merged
   * (`HqChangeRepo.firstCodeMerge`); absent for a recipe change, one not merged, and one merged
   * before HQ said.
   */
  readonly firstCodeMerge?: boolean | undefined;
  /** The record's lifecycle, used for archived Drafts. */
  readonly state?: HqChange["state"] | undefined;
  readonly baseBranch: string;
  /** `#4`: its number alone names it in its application. */
  readonly line: string;
  readonly updatedAt: string | undefined;
  /**
   * Its description as its author wrote it, Markdown with its pictures; `undefined` where none was
   * written. What a review reads first.
   */
  readonly description?: string | undefined;
  /**
   * How many comments were said on it, as HQ counts them: the room its review's conversation
   * holds while it reads them (`HqChange.comments`).
   */
  readonly commentCount?: number | undefined;
}

/**
 * A Mate's proposal of the tiers `main` lacks: the recipe repository's change of zcp's title
 * (`RECIPE_PROPOSAL_TITLE`), never a part or scale proposal, which Core lands by itself when it
 * only adds files. A new Mate waits on it while `main` has no recipe, a new Stage while `main` has
 * no Stage tier.
 */
export function isRecipeProposal(pull: Pick<FlowPullRequest, "kind" | "title">): boolean {
  return pull.kind === "recipe" && pull.title === RECIPE_PROPOSAL_TITLE;
}

/** Every change in HQ is onto `main`. */
const FALLBACK_BASE = "main";

/** HQ's merged lifecycle applies even when it supplies no more specific review standing. */
export function isMergedChange(change: Pick<FlowPullRequest, "state"> | undefined): boolean {
  return change?.state === "merged";
}

/** One of a Mate's changes in HQ as a row, at the official HQ's address. */
export function flowChange(change: HqChange, hqAddress: string): FlowPullRequest {
  const merged = isMergedChange(change);
  const firstCodeMerge = change.repos.find((entry) => entry.firstCodeMerge !== undefined);
  return {
    ...changeStandingRecord(change),
    ...(change.work === undefined ? {} : { work: change.work }),
    ...(change.authorUserId === undefined ? {} : { authorUserId: change.authorUserId }),
    mergedBy: mergedByOf(change.merge),
    ...(change.task === undefined ? {} : { task: change.task }),
    ...(change.recipeValidation === undefined ? {} : { recipeValidation: change.recipeValidation }),
    ...(change.problems === undefined ? {} : { problems: change.problems }),
    repos: change.repos.map((entry) => ({
      repo: entry.repo,
      url: repoUrl(hqAddress, change.appId, entry.repo),
      ...(entry.head === null ? {} : { headSha: entry.head }),
      ...(merged && entry.mergedSha !== null ? { mergedSha: entry.mergedSha } : {}),
      ...(entry.corePush === undefined ? {} : { corePush: entry.corePush }),
      ...(entry.pullRequest === undefined ? {} : { pullRequest: entry.pullRequest }),
    })),
    number: change.number,
    title: change.title,
    kind: isRecipeChange(change) ? "recipe" : "code",
    mateProjectId: change.mateProjectId,
    ...(change.mateGone === true ? { mateGone: true } : {}),
    branch: change.branch,
    url: changeUrl(hqAddress, change.appId, change.number),
    merged,
    mergedAt: change.mergedAt ?? undefined,
    ...(change.closedAt === null ? {} : { closedAt: change.closedAt }),
    ...(firstCodeMerge === undefined
      ? {}
      : { firstCodeMerge: change.repos.some((entry) => entry.firstCodeMerge === true) }),
    state: change.state,
    baseBranch: FALLBACK_BASE,
    // Under its Mate the row does not say whose it is; its number alone names it in the application.
    line: `#${String(change.number)}`,
    updatedAt: change.updatedAt,
    description: change.body.trim().length === 0 ? undefined : change.body,
    commentCount: change.comments,
  };
}

/**
 * A recipe change touches the recipe repository alone; a code change that adds parts touches it
 * too, beside its code repositories, and stays a code change.
 */
export const isRecipeChange = (change: {
  readonly repos: ReadonlyArray<{ readonly repo: string }>;
}): boolean => change.repos.length > 0 && change.repos.every((entry) => entry.repo === RECIPE_REPO);

/**
 * A repository of a change as a person reads it, where the change touches several: by its name, and
 * the project's own by what it holds. It carries new parts' setup or a design, and HQ's rows do
 * not say which.
 */
export const changeRepoWords = (repo: string): string =>
  repo === RECIPE_REPO ? "project files" : repo;

/**
 * A recipe change that merges one design alone (`DESIGN_CHANGE_TITLE`): it touches no setup file
 * and nothing that runs, so no surface speaks of setup or of Production for it.
 */
export const isDesignChange = (change: {
  readonly repos: ReadonlyArray<{ readonly repo: string }>;
  readonly title?: string | undefined;
}): boolean => isRecipeChange(change) && change.title?.startsWith(DESIGN_CHANGE_TITLE) === true;

/**
 * Keep HQ's standing with the record that said it. Navigation and detail both say it; neither
 * carries Work here, so a navigation row laid over a detail row keeps the detail's verdict.
 */
function changeStandingRecord(change: ChangeStandingRecord): ChangeStandingRecord {
  const {
    standing,
    said,
    mateWork,
    may,
    asks,
    next,
    open,
    mergeAsks,
    mergeCandidates,
    acceptedVersion,
    previewBuild,
    base,
    holds,
    heldBy,
  } = change;
  return {
    standing,
    said,
    mateWork,
    may,
    asks,
    next,
    open,
    mergeAsks,
    mergeCandidates,
    acceptedVersion,
    previewBuild,
    base,
    holds,
    heldBy,
  };
}

/**
 * An application's changes in HQ as every surface shows them: the open ones a push reached — an
 * open change with no head yet has nothing to show — and the landed ones, newest first. A change
 * closed without merging is in neither, as a pull request closed on main was in no flow.
 */
export function flowChanges(input: {
  readonly changes: ReadonlyArray<HqChange>;
  /** The official HQ's address, which a change's own address is at. */
  readonly hqAddress: string;
}): {
  readonly pullRequests: ReadonlyArray<FlowPullRequest>;
  readonly merged: ReadonlyArray<FlowPullRequest>;
} {
  const row = (change: HqChange) => flowChange(change, input.hqAddress);
  return {
    pullRequests: input.changes
      .filter((change) => isActiveChange(change.state) && changeHasHead(change))
      .map(row),
    // Filtered into a fresh array, so the sort touches nothing else.
    merged: input.changes
      .filter(isMergedChange)
      .sort((left, right) => (right.mergedAt ?? "").localeCompare(left.mergedAt ?? ""))
      .map(row),
  };
}

/** A change from HQ's compact navigation, including its standing before it has a head. */
export function flowNavigationChange(
  change: HqNavigationChange,
  address?: { readonly appId: string; readonly hqAddress: string },
): FlowPullRequest {
  return {
    ...changeStandingRecord(change),
    repos: change.repos.map((entry) => ({
      repo: entry.repo,
      ...(address === undefined
        ? {}
        : { url: repoUrl(address.hqAddress, address.appId, entry.repo) }),
      ...(entry.pullRequest === undefined ? {} : { pullRequest: entry.pullRequest }),
    })),
    url:
      address === undefined
        ? undefined
        : changeUrl(address.hqAddress, address.appId, change.number),
    number: change.number,
    title: change.title,
    kind: isRecipeChange(change) ? "recipe" : "code",
    mateProjectId: change.mateProjectId,
    ...(change.mateGone === true ? { mateGone: true } : {}),
    merged: false,
    mergedAt: undefined,
    state: change.state,
    baseBranch: FALLBACK_BASE,
    line: `#${String(change.number)}`,
    updatedAt: change.updatedAt,
  };
}

/**
 * An application's changes as every surface shows them: the open ones HQ's navigation lists that a
 * push reached, each drawn from the application's detail where a surface holds it and from its
 * menu row otherwise; the landed ones only from that detail, newest first.
 */
export function flowAppChanges(input: {
  readonly appId: string;
  readonly open: ReadonlyArray<HqNavigationChange>;
  /** The application's changes as its detail says them; `undefined` while nothing holds it. */
  readonly detail: ReadonlyArray<HqChange> | undefined;
  readonly hqAddress: string;
}): {
  readonly pullRequests: ReadonlyArray<FlowPullRequest>;
  readonly merged: ReadonlyArray<FlowPullRequest>;
} {
  const held =
    input.detail === undefined
      ? undefined
      : flowChanges({ changes: input.detail, hqAddress: input.hqAddress });
  return {
    pullRequests: input.open
      .filter(
        (change) =>
          change.repos.some((entry) => entry.hasHead) &&
          // Navigation lags the detail after a merge: a change the detail says merged or closed
          // never reopens from its navigation row.
          !(input.detail ?? []).some(
            (row) => row.number === change.number && !isActiveChange(row.state),
          ),
      )
      .map((change) => {
        const detail = held?.pullRequests.find((pull) => pull.number === change.number);
        if (detail === undefined) return flowNavigationChange(change, input);
        // Navigation owns which active state is listed; detail supplies its head and description.
        return {
          ...detail,
          ...changeStandingRecord(change),
          state: change.state,
          updatedAt: change.updatedAt,
        };
      }),
    merged: held?.merged ?? [],
  };
}

export type MateFlowChange = HqNavigationChange & {
  readonly authorUserId?: string | null | undefined;
  readonly conflictPaths?: ReadonlyArray<string> | undefined;
  readonly task?: HqChange["task"];
};

/** One of a Mate's open Drafts, as HQ lists it. */
export type MateOpenDraft = Pick<HqNavigationChange, "repos" | "number" | "title">;

/**
 * A Mate's open Drafts, as HQ's navigation lists its application's changes: its open setup
 * changes are no Draft a crew builds in.
 */
export const mateOpenDrafts = (
  changes: ReadonlyArray<HqNavigationChange>,
  mateProjectId: string,
): ReadonlyArray<MateOpenDraft> =>
  changes.filter(
    (change) =>
      change.mateProjectId === mateProjectId && change.state === "open" && !isRecipeChange(change),
  );

/**
 * One of a Mate's changes landing, as a conversation places it.
 *
 * A Mate's message is frozen when it is written, so "two pull requests wait
 * for review" goes on saying so after both have landed (the owner,
 * 2026-09-20). The chip in the message says where a change stands now; this
 * says *when* it moved, in the one place a person reads the work in order.
 */
export interface ChangeLandedEvent {
  /** Stable across reads, so a timeline can key on it. */
  readonly key: string;
  /** Its application, by which its review opens. */
  readonly groupId: string;
  readonly number: number;
  readonly title: string;
  /** `#1` — the same line every other surface names a change by. */
  readonly line: string;
  readonly landedAt: string;
}

/**
 * The landings that belong on one Mate's timeline, oldest first.
 *
 * A change with no `mergedAt` has no moment to be placed at and is left out
 * rather than guessed at. Another Mate's change belongs to that Mate's.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 */
export function changeLandedEvents(
  changes: ReadonlyArray<FlowPullRequest>,
  mateProjectId: string | undefined,
  groupId: string,
): ReadonlyArray<ChangeLandedEvent> {
  if (mateProjectId === undefined) return [];
  const events: Array<ChangeLandedEvent> = [];
  for (const change of changes) {
    if (!change.merged || change.mateProjectId !== mateProjectId) continue;
    const landedAt = change.mergedAt;
    if (landedAt === undefined) continue;
    events.push({
      key: `change-landed:${groupId}#${String(change.number)}`,
      groupId,
      number: change.number,
      title: changeWorkTitle(change),
      line: change.line,
      landedAt,
    });
  }
  return events.toSorted((left, right) => left.landedAt.localeCompare(right.landedAt));
}

/** How many landings one turn carries. A Mate is being told, not fed. */
const AGENT_NOTE_LIMIT = 5;

/** How much of a change's title a note carries before it stops being a line. */
const AGENT_NOTE_TITLE = 80;

/**
 * What to tell a Mate that it does not know, in the turn that wakes it.
 *
 * `since` is when the agent last heard (`agentLastHeardAt`). Without it nothing is said: with no
 * moment to compare against every landing looks new, and a Mate told the same
 * thing every turn is worse off than one told late.
 *
 * A Mate cannot merge its own change — that is beyond its token — so every
 * landing here is genuinely news to it.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 */
export function agentTurnNotes(
  events: ReadonlyArray<ChangeLandedEvent>,
  since: string | undefined,
): ReadonlyArray<string> {
  if (since === undefined) return [];
  const fresh = events.filter((event) => event.landedAt.localeCompare(since) > 0);
  const kept = fresh.slice(Math.max(0, fresh.length - AGENT_NOTE_LIMIT));
  return kept.map((event) => {
    const title = event.title.trim().slice(0, AGENT_NOTE_TITLE);
    const what = `#${String(event.number)} landed`;
    return title.length === 0 ? `${what}.` : `${what}: ${title}`;
  });
}

/** The release production runs, as a Mate is told of it. */
export interface ProductionLive {
  readonly tag: string;
  /** The earlier release the current version restored. */
  readonly rollbackOf?: string | undefined;
  /** When HQ made it. */
  readonly taggedAt: string;
  /** When it went live, once known. */
  readonly liveAt?: string | undefined;
  /** Where production answers, once known. */
  readonly address: string | undefined;
}

/**
 * The release production runs and the Zerops project it runs in, as an application's flow says
 * them: what a Mate is told (`productionTurnNotes`) once the project's address is read. None
 * before a release runs there, and where production is a Git repository: what runs is its own.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 */
export function productionRelease(
  flow:
    | {
        readonly releases: ReadonlyArray<{
          readonly tag: string;
          readonly rollbackOf?: string | undefined;
          readonly taggedAt: string;
          readonly standing: string | undefined;
          readonly standingAt?: string | undefined;
          readonly receipt?: object | undefined;
          readonly pushed?: true | undefined;
        }>;
        readonly environments: ReadonlyArray<EnvironmentPlace>;
      }
    | undefined,
):
  | (Pick<ProductionLive, "tag" | "taggedAt" | "liveAt" | "rollbackOf"> & {
      readonly projectId: string | undefined;
    })
  | undefined {
  const live = flow?.releases.find(recordedLive);
  if (flow === undefined || live === undefined || live.pushed === true) return undefined;
  return {
    tag: live.tag,
    taggedAt: live.taggedAt,
    liveAt: live.standingAt,
    rollbackOf: live.rollbackOf,
    projectId: productionProjectOf(flow.environments),
  };
}

/**
 * A production release ending, as a conversation places it and its Mate is told of it: it runs
 * there now, went live earlier, or did not go live. Read from the application's releases and its
 * retained receipts, so a reload says the same.
 */
export interface ReleaseEndedEvent {
  /** Stable across reads, so a timeline can key on it. */
  readonly key: string;
  readonly tag: string;
  readonly outcome: "live" | "failed";
  /** A successful release seen in retained history that production has moved past. */
  readonly historical?: true;
  /** The target of a completed rollback. */
  readonly rollbackOf?: string;
  /** A live one whose production is a Git repository (`FlowRelease.pushed`). */
  readonly pushed?: true;
  /** A failed one whose production is a Git repository: how much of it was not pushed. */
  readonly git?: GitMiss;
  /** When HQ made the release. */
  readonly taggedAt: string;
  /** When it ended, as far as the flow says, to place it: its deploy's end, else when HQ made it. */
  readonly endedAt: string;
  /**
   * A live one: when it went live, only where the flow knows it (its own rollout's or deploys'
   * end); absent where `endedAt` is a placement only.
   */
  readonly liveAt?: string;
  /** A failed one's cause in a clause, where the flow knows it: "db could not be created". */
  readonly cause: string | undefined;
  /** A failed one: the release production still runs, where an earlier one does. */
  readonly stillRuns: string | undefined;
  /** A failed one: the services production runs its commit on, where HQ says it; none is `[]`. */
  readonly runsOfIt?: ReadonlyArray<string>;
}

/** The words and version spans in a release receipt. */
export function releaseEndedTitle(
  event: ReleaseEndedEvent,
): ReadonlyArray<string | { readonly tag: string }> {
  const tag = { tag: event.tag };
  if (event.outcome !== "live") {
    const [before = "", after = ""] = releaseMissedWords("\n", event.git).split("\n");
    const lead = event.git === undefined ? "Release " : before;
    return [...(lead === "" ? [] : [lead]), tag, after];
  }
  // The tag a roll back was released as is its own bookkeeping: what runs is the release it went back to.
  if (event.rollbackOf !== undefined) return ["Rolled back to ", { tag: event.rollbackOf }];
  if (event.pushed === true) return [tag, " was pushed"];
  return [tag, event.historical === true ? " went live" : " is live"];
}

export function releaseEndedWords(event: ReleaseEndedEvent): string {
  const title = releaseEndedTitle(event)
    .map((part) => (typeof part === "string" ? part : part.tag))
    .join("");
  if (event.outcome === "live") return title;
  const failed = event.cause === undefined ? title : `${title}: ${event.cause}`;
  return event.stillRuns === undefined ? failed : `${failed} · ${event.stillRuns} still runs`;
}

/**
 * What to tell a Mate of its application's production, in the turn that wakes it: a release that
 * went live there since it last heard, and where the app answers now — or the newest release that
 * did not go live since, why, and what still runs. Its own address previews the work with test
 * data; once production runs a release, that is the app the person uses, and a Mate that was never
 * told keeps sending them to its preview. A Mate never told a release failed goes on as if its
 * work were live.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 */
export function productionTurnNotes(
  live: ProductionLive | undefined,
  since: string | undefined,
  ended: ReadonlyArray<ReleaseEndedEvent> = [],
): ReadonlyArray<string> {
  if (since === undefined) return [];
  const spoke = Date.parse(since);
  const notes: Array<string> = [];
  if (live !== undefined && Date.parse(live.liveAt ?? live.taggedAt) > spoke) {
    const outcome =
      live.rollbackOf === undefined
        ? `${live.tag} is live on production`
        : `Production rolled back to ${live.rollbackOf} as ${live.tag}`;
    notes.push(
      live.address === undefined
        ? `${outcome}: that is the app now. Your own address is only their preview.`
        : `${outcome} at ${live.address}: that is the app now. Send the person there for anything real; your own address is only their preview.`,
    );
  }
  // A failure a later release put behind it is history: the live note says what matters now.
  const failed = ended.findLast(
    (event) =>
      event.outcome === "failed" &&
      Date.parse(event.endedAt) > spoke &&
      (live === undefined || Date.parse(event.taggedAt) > Date.parse(live.taggedAt)) &&
      // Of a Git production no live release is read: a later push took this one's place.
      !(
        event.git !== undefined &&
        ended.some(
          ({ outcome, taggedAt }) =>
            outcome === "live" && Date.parse(taggedAt) > Date.parse(event.taggedAt),
        )
      ),
  );
  if (failed?.git !== undefined) {
    const cause = failed.cause?.trim().slice(0, AGENT_NOTE_TITLE);
    const said = releaseMissedWords(`Release ${failed.tag}`, failed.git);
    notes.push(
      `${said} to production's repository${cause === undefined || cause === "" ? "" : `: ${cause}`}.`,
    );
  } else if (failed !== undefined) {
    // A long cause is cut so what still runs and where to read more stay in the line.
    const cause = failed.cause?.trim().slice(0, AGENT_NOTE_TITLE);
    notes.push(
      [
        `Release ${failed.tag} did not go live on production${cause === undefined || cause === "" ? "" : `: ${cause}`}.`,
        failed.stillRuns === undefined ? undefined : `Production still runs ${failed.stillRuns}.`,
        failed.runsOfIt === undefined
          ? undefined
          : failed.runsOfIt.length > 0
            ? `Of ${failed.tag}, production runs ${listWords(failed.runsOfIt)}.`
            : failed.stillRuns === undefined
              ? "Nothing of it runs there."
              : undefined,
        "zerops_observe (action deployments) has Zerops' own words for why.",
      ]
        .filter((sentence) => sentence !== undefined)
        .join(" "),
    );
  }
  return notes;
}

/**
 * The notes a message carries: none on a slash command, which the agent runs
 * only when it stands first. A Mate keeps them off a command itself; an older
 * one would put them in front of it, and tell them again with the next message.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 */
export function agentNotesFor(text: string, notes: ReadonlyArray<string>): ReadonlyArray<string> {
  return isSlashCommand(text) ? [] : notes;
}

/**
 * When the agent last spoke, read from the conversation's messages: what was live by then is no
 * news to it (`vaultIsNews`).
 *
 * A slash command's turn carries no notes (the server keeps them off it, or
 * the agent would not run the command), so its reply is not the agent hearing
 * them. Where every reply so far answered a command, the first one counts.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 */
export function agentLastSpokeAt(
  messages: ReadonlyArray<{
    readonly role: string;
    readonly text: string;
    readonly createdAt: string;
  }>,
): string | undefined {
  let answersCommand = false;
  let spokeAt: string | undefined;
  let firstSpokeAt: string | undefined;
  for (const message of messages) {
    if (message.role === "user") answersCommand = isSlashCommand(message.text);
    else if (message.role === "assistant") {
      firstSpokeAt ??= message.createdAt;
      if (!answersCommand) spokeAt = message.createdAt;
    }
  }
  return spokeAt ?? firstSpokeAt;
}

/**
 * When the last message the agent read was sent, of those that tell it what happened since — the
 * `since` of `agentTurnNotes`, `productionTurnNotes` and `vaultChangesSince`. What happened while it
 * worked on that message came after it, so the next one still tells it.
 *
 * A slash command carries no notes, nor does another Mate's message, a task's or the crew's. One
 * that waits, or that never reached the agent, told it nothing. Where it answered none that does,
 * its first reply bounds the notes, so what landed after it is still told.
 *
 * Pure: no network, no clock, no platform globals (rule R1).
 */
export function agentLastHeardAt(
  messages: ReadonlyArray<{
    readonly role: string;
    readonly text: string;
    readonly createdAt: string;
    readonly sentAt?: string | undefined;
    readonly queued?: true | undefined;
    readonly notDelivered?: unknown;
    readonly stoppedUnread?: unknown;
    readonly crewCard?: unknown;
    readonly task?: unknown;
    readonly taskMessage?: unknown;
    readonly mateMessage?: unknown;
  }>,
): string | undefined {
  let told: string | undefined;
  let heardAt: string | undefined;
  let firstSpokeAt: string | undefined;
  for (const message of messages) {
    if (message.role === "assistant") {
      firstSpokeAt ??= message.createdAt;
      heardAt = told ?? heardAt;
    } else if (
      message.role === "user" &&
      !isSlashCommand(message.text) &&
      message.queued === undefined &&
      message.notDelivered === undefined &&
      message.stoppedUnread === undefined &&
      message.crewCard === undefined &&
      message.task === undefined &&
      message.taskMessage === undefined &&
      message.mateMessage === undefined
    )
      told = message.sentAt ?? message.createdAt;
  }
  return heardAt ?? firstSpokeAt;
}

/** The tag a change's row wears: `change` for a Mate's code, `recipe` for an environment's shape. */
export function changeKindTag(pull: Pick<FlowPullRequest, "kind">): string {
  return pull.kind === "recipe" ? "recipe" : "change";
}

/** Newest first — the one a person is most likely waiting on. */
export function byNewest(left: FlowPullRequest, right: FlowPullRequest): number {
  return (right.updatedAt ?? "").localeCompare(left.updatedAt ?? "") || right.number - left.number;
}

/**
 * Each listed Mate's changes, newest first, and those whose Mate is no longer listed.
 * Open work belongs to the application even after its container leaves.
 */
export function pullRequestsByMate(
  pulls: ReadonlyArray<FlowPullRequest>,
  mateProjectIds: ReadonlyArray<string>,
): {
  readonly byMate: ReadonlyMap<string, ReadonlyArray<FlowPullRequest>>;
  readonly others: ReadonlyArray<FlowPullRequest>;
} {
  const byMate = new Map<string, Array<FlowPullRequest>>(
    mateProjectIds.map((projectId) => [projectId, []]),
  );
  const others: Array<FlowPullRequest> = [];
  for (const pull of [...pulls].sort(byNewest)) {
    const own = byMate.get(pull.mateProjectId);
    if (own === undefined) others.push(pull);
    else own.push(pull);
  }
  return { byMate, others };
}

/** GitHub's `(#n)` a squash adds, every one stacked: "Add a chip (#9) (#11)" → "Add a chip". */
export function changeTitle(subject: string): string {
  const title = subject.replace(/(?:\s*\(#\d+\))+\s*$/u, "");
  return title.length === 0 ? subject : title;
}

/** The commits in a release comparison, with as many subjects as a hover has room for. */
export interface ReleaseContentsSummary {
  /** The commit subjects, newest first. */
  readonly subjects: ReadonlyArray<string>;
  /** How many more there are than the summary lists. */
  readonly more: number;
  /** Every commit the release carries, listed or not. */
  readonly total: number;
  /** Whether `total` is only how many at least: HQ stopped counting (`movedCount`). */
  readonly atLeast: boolean;
}

/**
 * Every commit a release would carry, once each and in order: one commit reaches several services
 * in a monorepo, and it is one change however many take it.
 */
export function releaseContentsCommits<Commit extends { readonly sha: string }>(
  contents: ReadonlyArray<{ readonly commits: ReadonlyArray<Commit> }>,
): ReadonlyArray<Commit> {
  const seen = new Set<string>();
  return contents
    .flatMap((entry) => entry.commits)
    .filter((commit) => {
      if (seen.has(commit.sha)) return false;
      seen.add(commit.sha);
      return true;
    });
}

/**
 * The words a release is about to put in front of people.
 *
 * "Release" names the mechanism, not the thing — and someone who has never
 * merged a branch cannot tell from the verb what it would do. With squash
 * merges each commit on `main` that production is not running IS a task
 * delivered, under the words the person asked for it in, so the list reads as
 * plain English and no vocabulary has to be invented for it (the owner,
 * 2026-09-18: "it would be great if you could show like what is it going to
 * release").
 *
 * One commit reaches several services in a monorepo, so a sha is counted
 * once: the person is being told what changes, not how many services take it.
 */
export function releaseContentsSummary(
  contents: ReadonlyArray<Moved>,
  limit = 4,
): ReleaseContentsSummary {
  const commits = releaseContentsCommits(contents);
  const subjects = commits
    .map((commit) => changeTitle(commit.subject.trim()))
    .filter((subject) => subject.length > 0);
  // HQ lists at most a hundred commits of a comparison and counts the rest: those it did not list
  // are more, as much as the ones a hover has no room for.
  const { count, atLeast } = movedCount(contents);
  return {
    subjects: subjects.slice(0, limit),
    more: Math.max(0, subjects.length - limit) + Math.max(0, count - commits.length),
    total: count,
    atLeast,
  };
}

/** A verb the person runs on the flow, as the surfaces key its progress. */
export type FlowVerb =
  | { readonly kind: "release"; readonly groupId: string }
  | {
      readonly kind: "roll-back";
      readonly groupId: string;
      readonly tag: string;
    }
  /** Push tag again: the release `tag`'s tag in the code repository `repo`, to GitHub once more. */
  | {
      readonly kind: "push-tag-again";
      readonly groupId: string;
      readonly tag: string;
      readonly repo: string;
    }
  /**
   * In the environment `projectId`: a service's deploy asked again in HQ, or a service its tier
   * declares added.
   */
  | {
      readonly kind: "redeploy" | "add-service";
      readonly groupId: string;
      readonly projectId: string;
      readonly service: string;
    };

/**
 * One key per verb and target: a row shows its own verb running and takes
 * no second click, and no other row's verb changes it (the audit run,
 * 2026-09-17: *Merge* and *Release* gave no sign where they were pressed).
 */
export function flowVerbKey(verb: FlowVerb): string {
  switch (verb.kind) {
    case "release":
      return `${verb.kind} ${verb.groupId}`;
    case "roll-back":
      return `${verb.kind} ${verb.groupId} ${verb.tag}`;
    case "push-tag-again":
      return `${verb.kind} ${verb.groupId} ${verb.tag} ${verb.repo}`;
    case "redeploy":
    case "add-service":
      return `${verb.kind} ${verb.groupId}/${verb.projectId}/${verb.service}`;
  }
}

/** Push tag again (`releaseTagsSaid`): what its press says. */
export const PUSH_TAG_AGAIN_PRESS = { label: "Push tag again", running: "Pushing…" } as const;

/** The wording of a release or environment press. */
export function flowVerbLabel(
  kind: Exclude<FlowVerb["kind"], "push-tag-again">,
  running: boolean,
): string {
  switch (kind) {
    case "release":
      return running ? "Releasing…" : changePressWords("release").label;
    case "roll-back":
      return running ? "Rolling back…" : "Roll back to this";
    case "redeploy":
      return running ? "Running again…" : "Run again";
    case "add-service":
      return running ? "Adding…" : "Add";
  }
}
