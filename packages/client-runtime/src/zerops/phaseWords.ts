import type { LeaseKept } from "@t3tools/contracts";
import { countWords, listWords, oneOrMany } from "@t3tools/shared/listWords";
import type { HqChangeNext } from "@t3tools/shared/hqChanges";
import { HqWorkState, type HqWork } from "@t3tools/shared/hqWork";
import * as Schema from "effect/Schema";

import { ACCEPTANCE_MODE_WORDS, WAIT_FOR_GITHUB, type GithubFreeMove } from "./standingTable.ts";
import { repoListWords } from "./mergeRefusal.ts";
import { PRODUCTION_MOVED_DETAIL, PRODUCTION_MOVED_HEAD } from "./movedAway.ts";
import { statusLabel } from "./statusWords.ts";
import { SIGN_IN_WORDS } from "./signInWords.ts";

export const CHECKING_WORD = "Checking";
export const WORK_ENDED_WORD = statusLabel("done");
export const BACKLOG_WORD = "Backlog";
export const STOPPED_WORD = "Stopped";
/** A check that Zerops, a preview or its Mate left without a verdict. */
export const NOT_CHECKED_WORDS = "Couldn’t be checked";
export const DROPPED_WORD = "Dropped";
export const FAILED_WORD = statusLabel("failed");

/**
 * A change's ladder, in order, each stop named by where its work stands there: its Draft, its pull
 * request (accepted, its Preview checked, waiting to merge), main, Production. Backlog has a mark
 * but does not light a stop.
 */
export const STOP_WORDS = ["Draft", "Pull request", "main", "Production"] as const;
export const WORK_PHASE_WORDS = [BACKLOG_WORD, ...STOP_WORDS] as const;
/**
 * The same steps where they hold many: the Board's lanes, a Mate's work panel and the drawing of the
 * way work goes, so the three name a step alike.
 */
export const LANE_WORDS = [BACKLOG_WORD, "Drafts", "Pull requests", "main", "Production"] as const;
/**
 * What a change that landed says of itself, where a stop's name would read as a place: merged into
 * main, then live in Production (a Board task's word, a merge's step).
 */
export const LANDED_WORDS = { merged: "Merged", live: "Live" } as const;
/**
 * What a work says of where it stands, its chapter's and its Board row's word: its stop's name while
 * it is under way there, and once it landed, how (`LANDED_WORDS`), never the place.
 */
export const STANDING_WORDS = [
  BACKLOG_WORD,
  STOP_WORDS[0],
  STOP_WORDS[1],
  LANDED_WORDS.merged,
  LANDED_WORDS.live,
] as const;
export type WorkStop = 0 | 1 | 2 | 3 | 4;

/**
 * A change keeps its number from its first push through Pull request, main and Production, wherever one
 * change is named; Backlog and an ended task have none. Production names its release instead.
 */
export const showsWorkNumber = (phase: WorkStop | null): boolean => phase !== null && phase !== 0;

/** The one name of what blocks the person: asks, and a release they pressed that failed. */
export const NEEDS_YOU_WORD = "Needs you";
export const READY_TO_ACCEPT_WORD = "ready to accept";
/** A ready Draft whose Accept HQ withholds until its Mate is updated (`needs a Mate update`). */
export const MATE_UPDATE_WORD = "needs a Mate update";
/** A check that did not pass, with no reason: the failure itself, nothing more to say of it. */
export const CHECK_NOT_PASSED_WORD = "check didn’t pass";

/**
 * The stop a place's work stands at, the one place-to-stop rule every surface reads: a Draft at
 * Draft, a change's preview at Pull request, a part's main's preview and Stage at main, Production
 * at Production.
 */
export const PLACE_STOP = {
  draft: 1,
  preview: 2,
  main: 3,
  stage: 3,
  production: 4,
} as const satisfies Record<string, WorkStop>;

/** The stop a place's work stands at, in words. */
export const PHASE_WORDS = {
  draft: WORK_PHASE_WORDS[PLACE_STOP.draft],
  preview: WORK_PHASE_WORDS[PLACE_STOP.preview],
  main: WORK_PHASE_WORDS[PLACE_STOP.main],
  stage: WORK_PHASE_WORDS[PLACE_STOP.stage],
  production: WORK_PHASE_WORDS[PLACE_STOP.production],
} as const;

/**
 * The places by their own names, where a surface names the place rather than the stop. Dev is the
 * place made of the Mates' own projects, each running its Mate's Drafts, its changes' previews and
 * its main's previews.
 */
export const PLACE_WORDS = {
  dev: "Dev",
  draft: "Draft",
  preview: "Preview",
  stage: "Stage",
  production: "Production",
} as const;

/**
 * A release's state, where Production's line and the work card say one; `notLive` before anything
 * is live, where a place's row and the next release's summary say so.
 */
export const PLACE_STATE_WORDS = {
  "release-failed": "Release failed",
  releasing: "Releasing",
  notLive: "Not live yet",
} as const;

export type WorkState = HqWorkState;
const isWorkState = Schema.is(HqWorkState);

export const WORK_PHASE = {
  notStarted: 0,
  making: 1,
  checked: 2,
  merged: 3,
  live: 4,
  ended: null,
} as const satisfies Record<WorkState, WorkStop | null>;

export function knownWorkState(state: string | undefined): WorkState | undefined {
  return isWorkState(state) ? state : undefined;
}

export const WORK_GROUP_WORDS = {
  waits: NEEDS_YOU_WORD,
  checking: CHECKING_WORD,
  merging: "Merging",
  making: "In the making",
  others: "Waits for others",
  queued: BACKLOG_WORD,
  yours: "Yours",
  unassigned: "Unassigned",
  merged: (tag: string | null) => (tag === null ? "Merged so far" : `Merged since ${tag}`),
  live: (tag: string) => `In ${tag}`,
  liveUntracked: "Release not recorded",
  carries: "What goes live",
} as const;

export const WORK_EMPTY_WORDS = {
  draft: "No Drafts",
  preview: "No pull requests",
  stage: (tag: string | null) =>
    tag === null ? "Nothing merged yet" : `Nothing merged since ${tag}`,
  stageUnavailable: "Release membership is unavailable",
  inMain: "Nothing merged yet",
  production: "Nothing live yet",
  /** Live with a version picked that brought live no change the Board lists (`stands.since`). */
  offBoard: (tag: string) => `Nothing on the Board went live with ${tag}`,
} as const;

export const WORK_PLACE_WORDS = {
  stage: PLACE_WORDS.stage,
  same: (tag: string) => `runs ${tag}, the same as production`,
  ahead: (count: number, tag: string) => `${count} merged since ${tag}`,
  different: "runs other commits than production",
  building: "takes the merge",
  runsMerged: "runs what is merged",
  noPicture: "No picture yet",
  openInNewTab: "Open it in a new tab",
  none: "not added",
  live: (tag: string, moment?: string) => (moment ? `${tag} · since ${moment}` : tag),
  release: (tag: string) => `Production runs ${tag}`,
  stoppedAt: (step: number) => `stopped at step ${step}`,
  first: "Not live yet",
  unavailable: "unavailable",
} as const;

/**
 * The production parts no comparison starts from (`releaseReads`' `untold`), as every surface
 * says them: what production runs there came from outside a release, or the account does not list
 * it, so its changes cannot be listed. Said with what a release does there, never as nothing
 * waiting.
 */
export const UNTOLD_WORDS = {
  /** The fact alone, where a press beside it releases (a stop, a health word). */
  runs: (services: ReadonlyArray<string>) =>
    `${listWords(services)} ${oneOrMany(services.length, "runs", "run")} a version no release made`,
  /** Under what a release offered or on its way puts live: it puts `main` there as it is. */
  release: (services: ReadonlyArray<string>, which: "this" | "the next") =>
    `${UNTOLD_WORDS.runs(services)}: ${which} release puts the merged code on ${oneOrMany(services.length, "it", "them")}`,
  /** Under what a roll back offered or on its way takes off: it puts `tag`'s commits there. */
  rollback: (services: ReadonlyArray<string>, tag: string) =>
    `${UNTOLD_WORDS.runs(services)}: the roll back puts ${tag}'s on ${oneOrMany(services.length, "it", "them")}`,
} as const;

/**
 * What a link to the running app opens, in a person's words: a change's own tiles carry no word
 * (its card's lit stop says where it is), everything merged and not live is a release named by the
 * version it would make, and what users have is Live, by its version. The place words above stay
 * where places are managed.
 */
export const LINK_WORDS = {
  /**
   * A release by the version its slide makes (HQ's suggestion while it is offered, the one on its
   * way after), as the Board's Merged lane and its sheet name it; plain words while that is unread.
   */
  release: (tag: string | undefined) => (tag === undefined ? "Release" : `Release ${tag}`),
  /**
   * A merged change's card: the release that carries it, by that version, beside the others it
   * holds; while the version is unread, that it waits for a release.
   */
  inRelease: (tag: string | undefined, others: number | undefined) =>
    [
      tag === undefined ? "Not live yet" : `In ${tag}`,
      ...(tag === undefined || others === undefined || others === 0
        ? []
        : [`with ${String(others)} ${oneOrMany(others, "other", "others")}`]),
    ].join(" "),
  /** A merged change's card where something else deploys Production: Mate releases nothing. */
  outside: "Goes live with your own deploy",
  /** Why: where Production runs outside Mate, no release here deploys it. */
  outsideWhy: "Production runs outside Mate, which has no release for this work.",
  /** A merged change's card where another organization has Production now. */
  moved: "Production moved away",
  movedWhy: `${PRODUCTION_MOVED_HEAD}. ${PRODUCTION_MOVED_DETAIL}.`,
  /** Why, of either: what the application's card adds is where Production is. */
  noRelease: "Mate has no release for this work.",
  /** The parts that did not build: of the next release on Stage, or of a Mate's main preview. */
  didntBuild: (parts: ReadonlyArray<string>) => `${listWords(parts)} didn't build`,
  /**
   * A Mate's main preview before anything is merged: nothing of it runs yet. A main preview is never
   * part of the next release, which only Stage runs.
   */
  nothing: "Nothing merged yet",
} as const;

export type WorkReleaseSelection = Pick<HqWork["release"], "inFlight" | "tag">;

export const WORK_COUNT_WORDS = {
  waits: (count: number, total = count) =>
    oneOrMany(total, "needs you", `${count} ${oneOrMany(count, "needs", "need")} you`),
  outside: (count: number) => `The release also carries ${count} from other Mates`,
  menu: (count: number, word: string) => `${count} ${word.toLowerCase()}`,
} as const;

export const WORK_CONVERSATION_WORDS = {
  new: "New work",
  current: "this conversation",
} as const;

/** What a Mate does while a person's answer holds its work on a change. */
export const WAITS_FOR_ANSWER = "waits for an answer";

/** How a clash's sentence says its Mate settles it, now or once it is back. */
export const clashMateWords = (turn: "mate" | "mate-asks" | "mate-away", mate: string): string => {
  switch (turn) {
    case "mate":
      return `${mate} is bringing in the merged code.`;
    case "mate-asks":
      return `${mate} ${WAITS_FOR_ANSWER}.`;
    case "mate-away":
      return `${mate} brings in the merged code once it picks this up.`;
  }
};

/**
 * Whose turn commits pushed only to GitHub are: its Mate's, its Mate's once a person answers it, its
 * people's, or its Mate's once updated.
 */
export type GithubTurn = "mate" | "mate-asks" | "people" | "update";

/** What comes next on a change whose branch on GitHub has commits its Mate lacks. */
export const githubWorkWords = ({
  mate,
  githubTurn,
  watcher,
  owner,
}: {
  readonly mate: string;
  readonly githubTurn?: GithubTurn | undefined;
  readonly watcher?: boolean | undefined;
  readonly owner?: string | undefined;
}): string => {
  const pushed = "Someone pushed to its branch on GitHub";
  switch (githubTurn) {
    case "mate":
      return `${pushed}. ${mate} brings that work in next, as a new version to accept.`;
    case "mate-asks":
      return `${pushed}. ${mate} ${WAITS_FOR_ANSWER}.`;
    case "people":
      return watcher
        ? `${pushed}, and ${mate} can’t bring that work in now. ${owner ?? "Its owner"} reviews it.`
        : `${pushed}, and ${mate} can’t bring that work in now. Review it.`;
    case "update":
      return `${pushed}. ${mate} brings that work in after its update.`;
    default:
      return `${pushed}.`;
  }
};

/** The roles HQ names in place of people, as a line names them. */
export const ROLE_ACTORS = {
  mergers: "a merger",
  "structure-writers": "an Owner or Admin",
} as const;

/** The most files, or commits, zcp names of a copy it refuses to release. */
const RELEASE_LIST_LIMIT = 20;

/**
 * A work's card in its Mate's conversation: the word at its head's line, and its number once a Draft
 * numbers it.
 */
export const WORK_CARD_WORDS = {
  readyToAccept: "Ready to accept",
  mateUpdate: "Needs a Mate update",
  readyToMerge: "Ready to merge",
  waitsOn: (name: string) => `Waits on ${name}`,
  /** A taken task waiting its turn behind the work under way. */
  upNext: "Up next",
  /**
   * What a taken task says once its Mate's run ended with no change of its own: its Mate replied,
   * be it the answer or a question back, and its taker's Mark done waits (HQ's `mark-done` ask).
   */
  replied: "Replied",
  /** The same, said in full where its sheet says where it stands. */
  repliedBy: (mate: string) => `${mate} replied without a change`,
  number: (draft: number) => `#${String(draft)}`,
  /**
   * A change whose work went into another (`changeFolds`): folded, where it goes on; carried by
   * that one's landing, what it went out with.
   */
  foldedInto: ({ into, carried }: { readonly into: number; readonly carried?: true }) =>
    carried === true ? `Merged with #${String(into)}` : `In #${String(into)}`,
  /** The name of a change whose title nothing read yet says (`workTitleOf`). */
  change: (draft: number) => `Change #${String(draft)}`,
  /** The card's ··· menu. */
  menu: "More",
  /**
   * What "Open a Draft" sends the Mate of work no Draft holds yet, by the words it is known by; a
   * request of pictures alone has none to quote.
   */
  openDraftAsk: (title: string) =>
    title === "" ? "Open a Draft of this work." : `Open a Draft of “${title}”.`,
  /** The quiet line of work the Mate stopped on with no Draft: what its copy holds, then where. */
  leftHeld: (files: number, commits: number, cut = { files: false, commits: false }) => {
    const counted = (count: number, more: boolean) => `${String(count)}${more ? " or more" : ""}`;
    return listWords(
      [
        files === 0
          ? null
          : `${counted(files, cut.files)} changed file${oneOrMany(files, "", "s")}`,
        commits === 0
          ? null
          : `${counted(commits, cut.commits)} commit${oneOrMany(commits, "", "s")}`,
      ].filter((part) => part !== null),
    );
  },
  leftArchived: (kept: ReadonlyArray<LeaseKept>): string => {
    let files = 0;
    let commits = 0;
    let busy = 0;
    let unread = 0;
    const cut = {
      files: kept.some((copy) => copy.files >= RELEASE_LIST_LIMIT),
      commits: kept.some((copy) => copy.commits >= RELEASE_LIST_LIMIT),
    };
    for (const copy of kept) {
      if (copy.unread) unread++;
      else if (copy.files + copy.commits > 0) {
        files += copy.files;
        commits += copy.commits;
      } else if (copy.sessions > 0) busy++;
      else unread++;
    }
    const copies = (count: number) => countWords(count, "copy", "copies");
    const subject = (count: number) => oneOrMany(kept.length, "Its copy", copies(count));
    const lines = [];
    if (files + commits > 0) {
      const where = oneOrMany(kept.length, "its copy", copies(kept.length - busy - unread));
      const work = WORK_CARD_WORDS.leftHeld(files, commits, cut);
      lines.push(
        `${work} ${oneOrMany(files + commits, "is", "are")} still in ${where}. Bring it back to save ${oneOrMany(files + commits, "it", "them")}.`,
      );
    }
    if (busy > 0) lines.push(`${subject(busy)} ${oneOrMany(busy, "is", "are")} still in use.`);
    if (unread > 0) lines.push(`${subject(unread)} could not be checked.`);
    return lines.join(" ");
  },
  leftWhere: (mate: string) => ` in ${mate}’s copy, not in a Draft`,
  /** Its open sheet, once its Mate stopped with no Draft: what happened, over Open a Draft. */
  leftStopped: (mate: string) => `${mate} stopped before opening a Draft.`,
} as const;

export const WORK_BATCH_WORDS = {
  accept: { press: "Accept all", completed: "accepted" },
  merge: { press: "Merge all", completed: "merged" },
} as const;

export const WORK_PRESS_WORDS = {
  stop: "Stop",
  board: "Board",
  /** The one yes, for a plan, a piece and a Draft. */
  accept: "Accept",
  /** The one not-yet: the maker gets what to change. */
  change: (maker: string) => `Ask ${maker} to change it`,
  fix: (mate: string) => `Ask ${mate} to fix it`,
  retry: (mate: string) => `Let ${mate} try again`,
  seeWhy: "See why",
  stage: "Add stage",
  review: "Review release",
} as const;

/**
 * The one act a need asks of the person, said in the attention ink wherever a need is listed:
 * always an act, never a state, and never the failure (that is a glyph and a muted reason).
 */
export const NEED_WORDS = {
  accept: "Accept",
  merge: "Merge",
  answer: "Answer",
  /** A Mate's question to another Mate, which goes once a person sends it. */
  send: "Send",
  /** A change to look at first, where HQ offers no Accept; and a release somebody asks for. */
  review: "Review",
  fix: "Fix",
  /** A failed release: its sheet's way out depends on why, so the row opens it to see why. */
  seeWhy: WORK_PRESS_WORDS.seeWhy,
  signIn: SIGN_IN_WORDS.press,
  /** A task given to a stopped Mate: its page is where it starts. */
  open: "Open",
  /** A GitHub app its account suspended, which the press resumes. */
  resume: "Resume",
  /** The key a handed-over Mate had, still valid in Zerops. */
  deleteKey: "Delete old key",
  /** A Mate whose key Zerops refuses: a hand-over makes it a new one. */
  handOver: "Hand over",
  /** The organization's key a model provider refuses. */
  replaceKey: "Replace",
  /** A Mate's plan, read before it is accepted. */
  seePlan: "See plan",
  add: "Add",
  putOnBoard: "Put on board",
  /** A task its Mate answered without a change: the reply is read before Mark done. */
  readReply: "Read reply",
} as const;

/** Words with the names in them (a vault key) set apart: a surface draws those in code type. */
export type NamingWords = ReadonlyArray<string | { readonly code: string }>;

/**
 * A piece of work's steps by their act, done steps in the past where the
 * step's name is the act. Merge and Accept as presses are `changePressWords`'.
 */
/** Main's GitHub checks on what a merge nobody checked first put there (`merge.repos[].ci`). */
export const MAIN_CHECK_WORDS = {
  running: "GitHub checks running on main",
  passed: "GitHub's checks passed on main",
  /** The first check that failed, and how many more did. */
  failed: (name: string | undefined, more: number) =>
    `GitHub's ${name ?? "check"} failed on main${more > 0 ? ` (and ${String(more)} more)` : ""}`,
  /** Its page on GitHub, which says why. */
  details: "Details",
  unreadable: "GitHub's checks on main unreadable",
  /** HQ stopped watching before every check finished, or before any reported. */
  stopped: (none: boolean) =>
    none ? "No GitHub check reported on main" : "Stopped watching GitHub's checks on main",
} as const;

export const PROCESS_STEP_WORDS = {
  plan: "Plan",
  /**
   * The Mate's own step, making the change: the word its run says ("worked 6m"). Never "Build",
   * which names a pipeline's build (`BUILD_PHASE_WORDS`, Stage build) in the same steps.
   */
  build: "Work",
  built: "Worked",
  /** A crew's run that ended in a Draft, as its history: the pieces it put in its Mate's code. */
  crewBuilt: (pieces: number | null) =>
    pieces === null || pieces === 0
      ? "Worked"
      : `Built ${String(pieces)} ${oneOrMany(pieces, "piece", "pieces")}`,
  openDraft: "Open a Draft",
  draftOpened: "Draft opened",
  /** The person's step on a Draft: its press says the act. */
  you: "You",
  /** A person whose name the reader's directory no longer knows (they left the org). */
  someone: "Someone",
  /** The person's step on a crew piece, in its own sheet; or its crewmates'. */
  review: "Review",
  reviewed: "Reviewed",
  accepted: "Accepted",
  /** The GitHub pull request a change is mirrored to, as the glossary names it ("PR #n"). */
  pullRequest: "PR",
  github: "GitHub",
  check: "Check",
  checked: "Checked",
  /** A pressed Merge under way, its working word in place of its label (design-system §9). */
  merging: "Merging…",
  /** The repositories a merge goes into one after another: "api, then web". */
  mergeOrder: (repos: ReadonlyArray<string>) =>
    repos.length < 2
      ? (repos[0] ?? "")
      : `${repos.slice(0, -1).join(", ")}, then ${repos.at(-1) ?? ""}`,
  /** One repository of a change already merged, and where: "api merged on GitHub", "web merged in Mate". */
  repoMerged: (repo: string, where: "in Mate" | "on GitHub") => `${repo} merged ${where}`,
  githubChecks: "GitHub's checks",
  /** Its merge landed: what the merge did, never the stop's name, main. */
  intoMain: LANDED_WORDS.merged,
  inMain: LANDED_WORDS.merged,
  stageBuild: "Stage build",
  /** Its Mate repairing what failed: a setup change HQ could not merge, a check that did not pass. */
  fix: "Fix",
  /** HQ's own merge, nobody's press: under way, and still to come. */
  mergingAutomatically: "Merging automatically",
  mergesAutomatically: "Merges automatically",
  /** While HQ keeps the Accept and merge for its Mate's fix: nobody presses it again. */
  mergesOnceFixed: "Merges once fixed",
  /** Merging by hand what HQ merges by itself, sooner. */
  mergeNow: "Merge now",
  /** HQ's merge of a setup change waiting for the setup it builds on: the change bringing it. */
  setupFirst: (number: number | undefined) =>
    number === undefined
      ? "Lands once the code it needs is merged"
      : `Lands once #${String(number)} is merged`,
  /** A setup change HQ lets nobody merge. */
  noMerger: "Nobody here may merge it",
  nothingToMerge: "Nothing new to merge",
  release: "Release",
  /** The pressed Release, done: it started the release, whose deploys may still run under it. */
  released: "Release started",
  /** A roll back's first step: it releases an earlier version again. */
  rollback: "Roll back",
  rolledBack: "Roll back started",
  /**
   * Who may release where the reader may not, as HQ decides it: a Zerops production's developers
   * (Full access to its project), a Git production's mergers.
   */
  releaser: (git: boolean) => (git ? "a merger" : "someone with Full access to production"),
  releaseFailed: "Release failed",
  goesOut: (tag: string) => `Goes out in ${tag}`,
  /** A live change, before the release that brought it (its step's tag); `live` where none is known. */
  liveIn: "Live in",
  /** Live again, before the release that brought it back after a roll back took it out. */
  liveAgainIn: "Live again in",
  /** Before the roll back that took a live change out of Production. */
  rolledBackIn: "Rolled back in",
  live: "Live",
  /** A release HQ ended without production running it, no step of it failed. */
  notLive: "Not live",
  liveAt: (host: string | undefined) =>
    host === undefined ? "Live in production" : `Live at ${host}`,
  /**
   * Production's front door, named before it answers: where the release will be opened, by the
   * person's own domain; a generated Zerops hostname is never printed.
   */
  opensAt: (host: string | undefined, part: string) =>
    host === undefined
      ? `Opens at its Zerops address once ${part} is up`
      : `Opens at ${host} once ${part} is up`,
  /**
   * Under a release's first step: the values added to production's vault for it, by key, past
   * three their count. A value itself is never said.
   */
  valuesAdded: (keys: ReadonlyArray<string>): NamingWords => {
    if (keys.length > 3) return [`Added ${String(keys.length)} values to production's vault`];
    const named = keys.flatMap((key, index): NamingWords => [
      ...(index === 0 ? [] : [index === keys.length - 1 ? " and " : ", "]),
      { code: key },
    ]);
    return ["Added ", ...named, " to production's vault"];
  },
  /** A release's step in production before it answers, as HQ names it (`ReleaseStep`). */
  rolloutStep: (name: "build" | "deploy" | "check", state: "done" | "now" | "next" | "failed") =>
    ROLLOUT_STEP_WORDS[name][state],
  /** A release's build Zerops never started (HQ's `deploy_not_built`): none of its code ran. */
  notBuilt: "Didn't build",
} as const;

const ROLLOUT_STEP_WORDS = {
  build: { next: "Build", now: "Building", done: "Built", failed: "Build failed" },
  deploy: { next: "Deploy", now: "Deploying", done: "Deployed", failed: "Deploy failed" },
  check: { next: "Check it runs", now: "Checking it runs", done: "Runs", failed: "Check failed" },
} as const;

/** The steps' own presses, each with what happens on click. */
export const PROCESS_PRESS_WORDS = {
  whatChanged: {
    label: "Description",
    tip: "Opens its sheet at its description and its files.",
  },
  askToChangeDraft: (mate: string) => ({
    label: WORK_PRESS_WORDS.change(mate),
    tip: `Write what to change. ${mate} updates the Draft.`,
  }),
  askToFix: (who: string) => ({
    label: WORK_PRESS_WORDS.fix(who),
    tip: `Sends ${who} what failed.`,
  }),
  releaseAgain: { label: "Release again", tip: "Runs the same release again." },
  /** A stopped release's press where the release offered now carries more: its review. */
  reviewNext: (next: string) => ({
    label: `Review ${next}`,
    tip: "Opens the review of what goes out now.",
  }),
  openLog: { label: "Open the log", tip: "Opens the deploy's log." },
  /** A release by its version once it has one; the next release while it is only offered. */
  openRelease: (tag: string | undefined) => ({
    label: tag === undefined ? "Open the next release" : `Open the release ${tag}`,
    tip: undefined,
  }),
  /** The crew's run works in the Draft: the reader's note goes to its lead, as the crew's tell. */
  tellCrew: (lead: string | undefined) => ({
    label: "Tell the crew…",
    tip: `${lead ?? "The crew"} gets your note and the crew goes on with it.`,
  }),
  /** A repair its Mate is on: its conversation, where the reader sees it at work. */
  openConversation: (mate: string) => ({
    label: "Open conversation",
    tip: `Opens the conversation where ${mate} fixes it.`,
  }),
} as const;

const YOUR_TURN = " · your turn";

export function workTurnWord(word: string, waits: boolean): string {
  return waits && word !== "" ? `${word}${YOUR_TURN}` : word;
}

/** A step's word without its turn (`workTurnWord`): where the ink already says whose turn it is. */
export function workWordWithoutTurn(word: string): string {
  return word.endsWith(YOUR_TURN) ? word.slice(0, -YOUR_TURN.length) : word;
}

/** Where a work stands in its shortest words, as a line beside its title says it: its summary, else its word without the turn. */
export function workPhase(standing: {
  readonly word: string;
  readonly summary?: string | undefined;
}): string {
  return standing.summary ?? workWordWithoutTurn(standing.word);
}

/** Where a work stands in its shortest words (`workPhase`), as a line that starts with them says it. */
export function workPhaseLine(standing: {
  readonly word: string;
  readonly summary?: string | undefined;
}): string {
  const words = workPhase(standing);
  return words.charAt(0).toUpperCase() + words.slice(1);
}

type CellText = {
  readonly word: string;
  readonly summary?: string;
  readonly explain?: string;
  readonly tone?: "busy" | "failed";
};
const quiet = (word: string, explain?: string): CellText =>
  explain === undefined ? { word } : { word, explain };
const failed = (word: string, explain: string): CellText => ({ word, explain, tone: "failed" });
const running = (word: string, explain: string): CellText => ({
  word,
  explain: explain + " You can close this.",
  tone: "busy",
});
const working = "building";
const turn = "waits its turn";
const untaken = "not taken";
const checked = "checked";
const inMain = "not live yet";

/**
 * An application's Production as its environments say it (`appProductionOf`): one stands, none
 * does, somebody said it is deployed outside Mate, or another organization has it now (`moved`).
 */
export type AppProduction = "stands" | "none" | "outside" | "moved";

/*
 * The setting words take their own shapes of HQ's (`HqSettingChange`, `HqNotCarried`, `HqWorkSetup`,
 * `HqWorkReach`), never the wire's types: the surfaces read these words, and a surface reads no wire
 * name (the owner map). HQ's answers fit them as they are.
 */

/** One setting of a service Production runs, as HQ names it (`HqSettingChange`). */
export interface SettingChange {
  readonly field: string;
  readonly from: unknown;
  readonly to: unknown;
  /** Production's last release could not write it; this one carries it again. */
  readonly owed?: boolean | undefined;
}

/**
 * How a release's effect went in Production, as HQ says it (`ReleaseEffect.state`): said in the
 * present while it is to come or not known, in the past once done, and as not done once it failed.
 */
export type EffectTense = "to come" | "done" | "failed";

export const effectTense = (state: string | undefined): EffectTense =>
  state === "done" ? "done" : state === "failed" ? "failed" : "to come";

/** A setting the setup changed that a release leaves as Production runs it, and why (`HqNotCarried`). */
export interface SettingLeft extends SettingChange {
  readonly service: string;
  readonly why: "variant" | "version" | "held-value" | "unsupported" | "unread";
}

/**
 * HQ's verdict on a merged setup change (`HqWorkSetup`): what it adds, what no release carries,
 * which on the tier alone is only a variant or a version, and whether it leaves Production as it is.
 */
export interface MergedSetup {
  readonly adds: ReadonlyArray<string>;
  readonly uncarried: ReadonlyArray<SettingLeft & { readonly why: "variant" | "version" }>;
  readonly untouched?: boolean | undefined;
}

/** What HQ's Work says of a merged setup change: its verdict on the merge, and HQ's reach of it. */
export interface SetupMerged {
  readonly setup?: MergedSetup | undefined;
  readonly reach?: { readonly production: boolean } | undefined;
}

/**
 * A setup field as a person reads it, by the name HQ gives it (`HqSettingChange.field`), and the unit
 * its value is in.
 */
const SETTING_LABELS: {
  readonly [field: string]: { readonly label: string; readonly unit?: string };
} = {
  profile: { label: "scaling profile" },
  "profileOverrides.maxmemory-policy": { label: "eviction policy" },
  "verticalAutoscaling.minCpu": { label: "minimum CPU cores" },
  "verticalAutoscaling.maxCpu": { label: "maximum CPU cores" },
  "verticalAutoscaling.minRam": { label: "minimum RAM", unit: "GB" },
  "verticalAutoscaling.maxRam": { label: "maximum RAM", unit: "GB" },
  "verticalAutoscaling.minDisk": { label: "minimum disk", unit: "GB" },
  "verticalAutoscaling.maxDisk": { label: "maximum disk", unit: "GB" },
  "verticalAutoscaling.cpuMode": { label: "CPU mode" },
  "verticalAutoscaling.startCpuCoreCount": { label: "CPU cores at start" },
  "verticalAutoscaling.swapEnabled": { label: "swap" },
  "verticalAutoscaling.minFreeRamGB": { label: "free RAM kept", unit: "GB" },
  "verticalAutoscaling.minFreeRamPercent": { label: "free RAM kept", unit: "%" },
  "verticalAutoscaling.minFreeCpuCores": { label: "free CPU cores kept" },
  "verticalAutoscaling.minFreeCpuPercent": { label: "free CPU kept", unit: "%" },
  minContainers: { label: "minimum containers" },
  maxContainers: { label: "maximum containers" },
  ports: { label: "ports" },
  envSecrets: { label: "secret variables" },
  mode: { label: "mode" },
  priority: { label: "start order" },
  enableSubdomainAccess: { label: "subdomain access" },
  buildFromGit: { label: "repository it builds from" },
  zeropsSetup: { label: "build setup" },
  envIsolation: { label: "variable isolation" },
  sshIsolation: { label: "SSH isolation" },
  objectStorageSize: { label: "storage size", unit: "GB" },
  objectStoragePolicy: { label: "storage policy" },
  objectStorageRawPolicy: { label: "storage policy" },
};

/** A field's own name as words: `minFreeRamGB` reads "min free ram gb". */
const spoken = (name: string): string => name.replace(/([a-z0-9])([A-Z])/gu, "$1 $2").toLowerCase();

/**
 * A setup field's name for a person: its label; another of the scaling profile's settings by the name
 * the service gives it ("maxmemory-samples setting"), a variable by its key; any other field by its own
 * name in words, never by its path or its code spelling.
 */
const settingLabel = (field: string): string => {
  const known = SETTING_LABELS[field]?.label;
  if (known !== undefined) return known;
  if (field.startsWith("profileOverrides."))
    return `${field.slice("profileOverrides.".length)} setting`;
  if (field.startsWith("variables.")) return `${field.slice("variables.".length)} variable`;
  return spoken(field.slice(field.lastIndexOf(".") + 1));
};

/** A setting's value for a person, in its field's unit: unset is the default, a switch on or off. */
const settingValue = (value: unknown, field?: string): string => {
  if (value === null || value === undefined) return "the default";
  if (typeof value === "boolean") return value ? "on" : "off";
  if (typeof value === "object") return JSON.stringify(value);
  const unit = field === undefined ? undefined : SETTING_LABELS[field]?.unit;
  if (unit === undefined) return String(value);
  return unit === "%" ? `${String(value)}%` : `${String(value)} ${unit}`;
};

const VARIANT_WORDS = { single: "single-node", ha: "highly available" } as const;
const variantWords = (value: unknown): string | undefined =>
  value === "single" || value === "ha" ? VARIANT_WORDS[value] : undefined;
const versionWords = (value: unknown): string =>
  value === null || value === undefined ? "its version" : `version ${String(value)}`;

/**
 * What a release changes on one service Production runs (`ReleaseEffect`): "Changes cache's
 * eviction policy from allkeys-lru to noeviction", "Changed …" once done, "Couldn't change …" once
 * it failed.
 */
export function settingsChangeSaid(
  service: string,
  changes: ReadonlyArray<SettingChange>,
  state?: string | undefined,
): string {
  const verb = { "to come": "Changes", done: "Changed", failed: "Couldn't change" }[
    effectTense(state)
  ];
  return `${verb} ${service}'s ${listWords(
    changes.map(
      ({ field, from, to }) =>
        `${settingLabel(field)} from ${settingValue(from, field)} to ${settingValue(to, field)}`,
    ),
  )}`;
}

/** "2 to 4 containers", "1 container". */
export const containersWords = (least: number, most: number): string =>
  most > least
    ? `${String(least)} to ${String(most)} containers`
    : `${String(least)} ${oneOrMany(least, "container", "containers")}`;

/** What is so and why, one sentence: "1 container, because it keeps uploads on its disk." */
export function becauseSaid(said: string, because: string | undefined): string {
  const why = because?.trim().replace(/\.$/u, "") ?? "";
  return why === "" ? `${said}.` : `${said}, because ${why}.`;
}

const CONTAINER_FIELDS = ["minContainers", "maxContainers"];

/** Whether a setting is one of a service's containers, said as one number (`containersChangeSaid`). */
export const isContainersChange = ({ field }: Pick<SettingChange, "field">): boolean =>
  CONTAINER_FIELDS.includes(field);

/**
 * How many containers a service runs once a release turns what its setup says, and why where it is
 * one: "chat: 2 to 4 containers → 1, because it keeps uploads on its disk."
 */
export function containersChangeSaid(
  service: string,
  changes: ReadonlyArray<SettingChange>,
  effect: {
    readonly line: string;
    readonly because?: string | undefined;
    readonly state?: string | undefined;
  },
): string {
  const [least, most] = CONTAINER_FIELDS.map((field) =>
    changes.find((change) => change.field === field),
  );
  const range = (side: "from" | "to"): readonly [number, number] | undefined => {
    const low = least?.[side] ?? most?.[side];
    const high = most?.[side] ?? least?.[side];
    return typeof low === "number" && typeof high === "number" ? [low, high] : undefined;
  };
  const [before, after] = [range("from"), range("to")];
  const now =
    after === undefined
      ? "another number"
      : before === undefined
        ? containersWords(...after)
        : after[1] > after[0]
          ? `${String(after[0])} to ${String(after[1])}`
          : String(after[0]);
  const said = `${service}: ${before === undefined ? now : `${containersWords(...before)} → ${now}`}`;
  if (effectTense(effect.state) === "failed") return `Couldn't change ${said}.`;
  return becauseSaid(
    said,
    effect.line === "one"
      ? effect.because
      : effect.line === "none"
        ? "its setup no longer says it can run several"
        : undefined,
  );
}

/** One service's settings and the values a release sets them to: "cache's eviction policy to noeviction". */
export function settingsSetSaid(
  service: string,
  changes: ReadonlyArray<Pick<SettingChange, "field" | "to">>,
): string {
  return `${service}'s ${listWords(
    changes.map(({ field, to }) => `${settingLabel(field)} to ${settingValue(to, field)}`),
  )}`;
}

/**
 * The settings a release carries again because Production's last release could not write them:
 * "Changes cache's eviction policy to noeviction (the last release couldn't)", "Changed …" once
 * done, "Couldn't change … (nor could the last release)" once it failed again.
 */
export function owedSettingsSaid(
  service: string,
  changes: ReadonlyArray<SettingChange>,
  state?: string | undefined,
): string {
  const set = settingsSetSaid(service, changes);
  switch (effectTense(state)) {
    case "done":
      return `Changed ${set} (the last release couldn't)`;
    case "failed":
      return `Couldn't change ${set} (nor could the last release)`;
    case "to come":
      return `Changes ${set} (the last release couldn't)`;
  }
}

/**
 * A service a release creates in Production, by its name and what it runs (`serviceKindWords`), in
 * the merged setup change's words (`setupMergedWhere`): "Production gets cache (Valkey 7.2)",
 * "Production got …" once done, "Production didn't get …" once its creation failed.
 */
export function creationSaid(
  service: string,
  kind: string | undefined,
  state?: string | undefined,
): string {
  const verb = { "to come": "gets", done: "got", failed: "didn't get" }[effectTense(state)];
  return `Production ${verb} ${service}${kind === undefined ? "" : ` (${kind})`}`;
}

/** A line of the release sheet, keyed by what it says of which service, never by its words. */
export interface SettingLine {
  readonly key: string;
  readonly words: string;
}

/**
 * What the setup changed that a release leaves as Production runs it, and why, before its press: one
 * line per service and reason, naming each variable a service holds by its key and each other field
 * by its label, each once.
 */
export function notCarriedLines(left: ReadonlyArray<SettingLeft>): ReadonlyArray<SettingLine> {
  const groups = new Map<string, Array<SettingLeft>>();
  for (const entry of left) {
    const key = `left:${entry.service}:${entry.why}`;
    groups.set(key, [...(groups.get(key) ?? []), entry]);
  }
  return [...groups].map(([key, entries]) => {
    const { service, from, to, why } = entries[0]!;
    const names = (each: (entry: SettingLeft) => string) =>
      listWords([...new Set(entries.map(each))]);
    switch (why) {
      case "variant": {
        const runs = variantWords(from);
        return {
          key,
          words: `${service} stays ${runs ?? "as it runs"}: a release can't make a running service ${variantWords(to) ?? "another kind"}.`,
        };
      }
      case "version":
        return {
          key,
          words: `${service} stays on ${versionWords(from)}: a release can't move a running service to ${versionWords(to)}.`,
        };
      case "held-value":
        return {
          key,
          words: `${service} keeps its own ${names(({ field }) => field.replace(/^variables\./u, ""))}: a release never replaces a value Production holds.`,
        };
      case "unsupported": {
        // A variable Production lacks is one no release adds; every other field one no release changes.
        const added = entries.filter(({ field }) => field.startsWith("variables."));
        const changed = entries.filter(({ field }) => !field.startsWith("variables."));
        const label = ({ field }: SettingLeft) => settingLabel(field);
        const unique = (some: ReadonlyArray<SettingLeft>) =>
          listWords([...new Set(some.map(label))]);
        return {
          key,
          words: [
            changed.length > 0 ? `A release doesn't change ${service}'s ${unique(changed)}.` : "",
            added.length > 0
              ? `No release adds ${service}'s ${listWords([...new Set(added.map(({ field }) => field.replace(/^variables\./u, "")))])} ${oneOrMany(new Set(added.map(label)).size, "variable", "variables")}.`
              : "",
          ]
            .filter((words) => words !== "")
            .join(" "),
        };
      }
      case "unread": {
        const them = oneOrMany(new Set(entries.map(({ field }) => field)).size, "it", "them");
        const they = oneOrMany(new Set(entries.map(({ field }) => field)).size, "it", "they");
        return {
          key,
          words: `Mate can't tell whether the setup changed ${service}'s ${names(({ field }) => settingLabel(field))}, so this release leaves ${them} as Production runs ${them}. If ${they} should change, set ${them} on ${service} in the Platform.`,
        };
      }
    }
  });
}

/**
 * What each service's build doesn't get though the service holds it, and the two ways to give it,
 * one line per service: the running app gets the value, so the release goes out all the same.
 */
export function buildMissLines(
  misses: ReadonlyArray<{ readonly service: string; readonly key: string }>,
): ReadonlyArray<SettingLine> {
  return [...new Set(misses.map(({ service }) => service))].map((service) => {
    const keys = [
      ...new Set(misses.filter((miss) => miss.service === service).map(({ key }) => key)),
    ];
    const them = oneOrMany(keys.length, "it", "them");
    const inBuild = oneOrMany(
      keys.length,
      `as RUNTIME_${keys[0]!}`,
      "with RUNTIME_ before the name",
    );
    return {
      key: `build-misses:${service}`,
      words: `${service}'s build doesn't get ${listWords(keys)}: only ${service} itself holds ${them}. Add ${them} to Shared, or read ${them} in the build ${inBuild}.`,
    };
  });
}

/** What no release changes on Production's running service, as a merged setup change says it. */
const uncarriedWhere = ({ service, to, why }: MergedSetup["uncarried"][number]): string => {
  switch (why) {
    case "variant":
      return `a release can't make its running ${service} ${variantWords(to) ?? "another kind"}`;
    case "version":
      return `a release can't move its running ${service} to ${versionWords(to)}`;
  }
};

/**
 * Where a merged setup change goes, on every surface that says it: only what holds for every merge
 * of one, whether HQ lands it or a person merges one that changes environments. A production's
 * tier is the release it deploys, so its next release takes it, or its first where none stands yet;
 * HQ's verdict on the merge (`setup`) names the services the next release creates, what no release
 * changes on a running service, or that it leaves Production as it is, which says nothing of a
 * Production yet to come; a merge HQ did not judge still goes out with the next release. Where HQ's reach says no release carries it to Production
 * (a Git production), it says nothing of Production. What a stage does with it depends on how the
 * change merged, which the web is not told, so no surface says it. Nothing while the environments
 * are untold, or for a production outside Mate, which no release here deploys. `besidePath`: beside
 * the work's path, which names Production already.
 */
export function setupMergedWhere(
  production: AppProduction | undefined,
  merged?: SetupMerged | undefined,
  besidePath = false,
): string | undefined {
  const setup = merged?.setup;
  if (setup?.untouched === true)
    return production === "stands" && merged?.reach?.production !== false
      ? "Production doesn't change"
      : undefined;
  if (production === "none") return "Production starts with it when the app is first put live";
  if (production !== "stands" || merged?.reach?.production === false) return undefined;
  const adds = setup?.adds ?? [];
  return [
    adds.length > 0
      ? `Production gets ${listWords(adds)} with its next release`
      : besidePath
        ? "In the next release"
        : "Production takes it with its next release",
    ...(setup?.uncarried ?? []).map(uncarriedWhere),
  ].join("; ");
}
/** A merged change that no release has taken live yet. */
export const NOT_LIVE_WORD = "merged · not live yet";
const live = (tag?: string) => (tag === undefined ? "live" : `live in ${tag}`);
/** HQ builds an accepted change's preview again because main moved under it. */
export const BUILDING_AGAIN_WORD = "Checking again on today’s merged code";
const checking = "checking";
const because = (line: string, reason?: string) =>
  reason === undefined ? `${line}.` : `${line}. ${reason.replace(/[.!?]$/u, "")}.`;

/** Why a Merge and put live stopped once it merged (HQ's `goal.end`), under the word Merged. */
const PUT_LIVE_STOPPED: Readonly<Record<string, string>> = {
  no_production: "It didn’t go live: this project has no Production yet",
  needs_review: "It didn’t go live by itself: its release waits for a person’s review",
  no_right: "It didn’t go live: whoever asked for it may not release",
  not_carried: "It didn’t go live: the release didn’t carry it",
  rides_along: "It changes nothing Production runs, so the next release takes it along",
};

/** Why a Merge and put live waits for a review at `vault_unknown`. */
export const VALUES_UNREAD = "Mate couldn’t read Production’s values";

interface CellEvidence {
  readonly mate: string;
  readonly owner?: string | undefined;
  readonly actor?: string | undefined;
  readonly acceptance?: keyof typeof ACCEPTANCE_MODE_WORDS | undefined;
  readonly at?: string | undefined;
  readonly tag?: string | undefined;
  /** Why its Merge and put live stopped (M20): HQ's `goal.end`. */
  readonly end?: string | undefined;
  readonly title?: string | undefined;
  readonly reason?: string | undefined;
  readonly repo?: string | undefined;
  /** GitHub's own words for the push it refused (C7, `github_refused`). */
  readonly githubSaid?: string | undefined;
  /** The repository whose merge HQ refused, in a change touching several. */
  readonly refusedIn?: string | undefined;
  /** The repositories of a change touching several already in their `main`. */
  readonly mergedIn?: ReadonlyArray<string> | undefined;
  /** The repositories of such a change its Merge did not try, behind the refused one. */
  readonly notTriedIn?: ReadonlyArray<string> | undefined;
  /** The repositories of such a change whose merge HQ has not learned yet. */
  readonly unknownIn?: ReadonlyArray<string> | undefined;
  readonly count?: number | undefined;
  readonly stage?:
    | {
        readonly word?: string | undefined;
        readonly text: string;
        readonly link?: string | undefined;
        readonly tone?: CellText["tone"] | "attention" | undefined;
      }
    | undefined;
  readonly rebuilding?: boolean | undefined;
  /** A running Accept that merges and then releases (HQ's note "then puts live", Merge and release). */
  readonly goesLive?: boolean | undefined;
  /** The repositories whose `main` moved under the accepted version's check: "api", "api and web". */
  readonly moved?: string | undefined;
  readonly taken?: boolean | undefined;
  /** Whose turn a clash with main is (`clashTurn`). */
  readonly clashTurn?: "mate" | "mate-asks" | "mate-away" | "people" | "nobody" | undefined;
  /** Who brings in the commits only GitHub has (`githubTurn`). */
  readonly githubTurn?: GithubTurn | undefined;
  readonly checksFailed?: boolean | undefined;
  /** The required GitHub checks HQ names as not passed (C6): failed, and running or unreported. */
  readonly required?:
    | { readonly failed: ReadonlyArray<string>; readonly waiting: ReadonlyArray<string> }
    | undefined;
  /** A GitHub review that asked for changes (C6b): its words. */
  readonly requested?: { readonly said: string } | undefined;
  readonly baseDropped?: boolean | undefined;
  /** The merged change a conflicting change clashes with (HQ's `standing.change.with`). */
  readonly clashWith?: number | undefined;
  /** Where it clashes, for a change of several repositories: "api", "api and web". */
  readonly clashIn?: string | undefined;
  /** The open change whose merge brings the setup a change waits for (C6d: HQ's `with`). */
  readonly setupWith?: number | undefined;
  /** A design's own change (`isDesignChange`): it has no setup files (S0, S1, S5). */
  readonly design?: boolean | undefined;
  readonly watcher?: boolean | undefined;
  readonly canMerge?: boolean | undefined;
  /** HQ offers the reader Drop on it (S6). */
  readonly canDrop?: boolean | undefined;
  readonly canReconnect?: boolean | undefined;
  /** What frees a change GitHub holds (C13), by what GitHub last told of its repository. */
  readonly move?: GithubFreeMove | undefined;
  readonly observed?: CellText | undefined;
}

function liveLine({ tag }: CellEvidence) {
  return tag === undefined ? "Production runs this work." : `Live in ${tag}.`;
}

const tryFirst = () =>
  quiet(
    READY_TO_ACCEPT_WORD,
    "Look at it first. Accept checks this version with a clean build; you merge it after.",
  );

/** The Work matrix. The classifier selects a cell and supplies only evidence from the owning reads. */
export const WORK_CELLS = {
  unknown: () => quiet(""),
  T1: ({ count, mate }) =>
    quiet(
      count === undefined ? turn : `${turn} · ${count} in line`,
      `In line. ${mate} starts it when the earlier tasks finish.`,
    ),
  T2: () => quiet(untaken, "Waits for someone to take it."),
  T2b: () => quiet(untaken, "Nobody has taken it yet. Taking a task needs your own Mate."),
  T3: () =>
    quiet(
      "waits for approval",
      "An owner or admin accepts it before a Mate takes it, or dismisses it.",
    ),
  T4: ({ mate }) => quiet(working, `${mate} is working on it. You can keep writing.`),
  T5: ({ mate }) => quiet(`${mate} asks you`, `${mate} needs your answer to go on.`),
  T6: ({ title, reason }) =>
    quiet(
      title === undefined ? "a needed task didn’t pass" : `waits for ${title}`,
      title === undefined
        ? "A task this needs couldn’t finish. Decide whether it still needs it."
        : `It needs “${title}”, which ${reason}. Decide whether it still needs it.`,
    ),
  T7: ({ mate, reason }) => failed(FAILED_WORD, because(`${mate} failed`, reason)),
  T8: ({ observed }) => observed ?? quiet(working),
  T9: ({ mate, count, repo }) =>
    quiet(
      "waits for a free slot",
      `${mate} has ${count} open works in ${repo}. It can open this one when one of them merges or is dropped.`,
    ),
  T10: () => quiet("done"),
  T11: () => quiet(DROPPED_WORD),
  T12: () => quiet("stopped"),
  T13: () => running("starting", "The Mate is starting the task."),
  T14: () => running("stopping", "The Mate is stopping the task."),
  D1: ({ mate }) =>
    quiet(working, `${mate} hasn’t finished it yet. Accept appears when it’s ready.`),
  D3: tryFirst,
  D4: () =>
    quiet(
      READY_TO_ACCEPT_WORD,
      "Look at it first. Accept and merge checks this version and merges it when it passes.",
    ),
  // HQ withholds its Accept until its Mate is updated: nobody accepts it before.
  D12: ({ mate }) =>
    quiet(
      MATE_UPDATE_WORD,
      `${mate} needs an update before it can put this on the Preview: update ${mate}, then accept it.`,
    ),
  D6: ({ reason }) =>
    failed(
      CHECK_NOT_PASSED_WORD,
      because("The check didn’t pass", reason) + " The merged code stays as it was.",
    ),
  D7: ({ reason }) =>
    failed(
      "automatic accept stopped",
      because("The rule stopped", reason) + " You can accept it yourself or let it try again.",
    ),
  D8: ({ mate, reason }) =>
    failed("couldn’t prepare it", because(`${mate} couldn’t prepare it`, reason)),
  D9: ({ owner, mate, reason }) =>
    quiet(
      reason === "ready" ? READY_TO_ACCEPT_WORD : working,
      owner === undefined ? `Work with ${mate}.` : `${owner}’s work with ${mate}.`,
    ),
  // Nothing builds until its Mate hands the newer version over: it says whom it waits on.
  D10: ({ mate }) =>
    quiet(
      `waits for ${mate}`,
      `${mate} made a newer version and hasn’t handed it over yet. Accept appears once it does.`,
    ),
  // A Draft its Mate did not push: a person's push names them; a reason HQ adds later names nobody.
  D11: ({ mate, actor }) =>
    actor === undefined
      ? quiet(working, `It was changed outside ${mate}. Accept appears once ${mate} takes it in.`)
      : quiet(
          `${actor} pushed to it`,
          `${actor === "you" ? "You" : actor} pushed to its branch. ${mate} takes that push into its work; Accept appears when it’s ready.`,
        ),
  C1: ({ mate, rebuilding, moved }) =>
    rebuilding === true
      ? running(
          BUILDING_AGAIN_WORD,
          (moved === undefined ? "" : `Other work reached ${moved} since it was built. `) +
            "Merge waits for it; nothing is merged until you do.",
        )
      : running(
          checking,
          `${mate} checks the accepted version with a clean build. Nothing is merged until you merge.`,
        ),
  C2: ({ goesLive }) =>
    goesLive === true
      ? running(
          `${checking} · then it merges and goes out with the next release`,
          "When the check passes it merges, then goes out with the next release.",
        )
      : running(`${checking} · then it merges`, "When the check passes it merges."),
  C3: ({ actor, acceptance, at, canMerge }) => {
    const text = quiet(
      actor === undefined ? checked : `accepted by ${actor}${at === undefined ? "" : ` ${at}`}`,
      canMerge === false
        ? "Checked."
        : "Checked. Merge adds it to the merged code; the next release can take it live.",
    );
    if (canMerge === false) return text;
    return {
      ...text,
      summary:
        acceptance === undefined
          ? "ready to merge"
          : `ready to merge · ${ACCEPTANCE_MODE_WORDS[acceptance]}`,
    };
  },
  "C3-judging": () =>
    running(
      "comparing with the merged code",
      "Checked. It’s being compared with the merged code; Merge appears once that’s done.",
    ),
  C4: ({ actor }) =>
    quiet(
      actor === undefined ? checked : `waits for ${actor}`,
      `Checked. Only named people merge here${actor === undefined ? "." : `; ${actor} has it waiting.`}`,
    ),
  C4b: () => quiet(checked, "Checked. Only named people merge here; you can ask one to merge it."),
  C5: ({ actor }) =>
    quiet(
      actor === undefined ? checked : `${actor} asks you to merge`,
      `${actor ?? "The person who accepted it"} asks you to merge.`,
    ),
  C6: ({ taken, checksFailed, required }) => {
    if (required !== undefined) {
      const failedNames = repoListWords(required.failed);
      const waitingNames = repoListWords(required.waiting);
      const plural = (names: ReadonlyArray<string>) => oneOrMany(names.length, "check", "checks");
      return required.failed.length > 0
        ? failed(
            `required ${plural(required.failed)} ${failedNames} failed`,
            `GitHub needs ${repoListWords([...required.failed, ...required.waiting])} to pass before this can merge.`,
          )
        : running(
            `waits for ${waitingNames}`,
            `GitHub needs the required ${plural(required.waiting)} ${waitingNames} to pass before this can merge. It is running or has not reported yet.`,
          );
    }
    return checksFailed
      ? failed("GitHub checks failed", "GitHub needs passing checks before this can merge.")
      : running(
          taken ? "GitHub checks running" : "waits for GitHub checks",
          "GitHub runs its checks before this can merge.",
        );
  },
  C6b: ({ requested }) => {
    if (requested === undefined)
      return quiet("waits for a GitHub review", "GitHub needs an approving review first.");
    return failed(
      "changes requested on GitHub",
      `Changes requested on GitHub${requested.said === "" ? "." : `: “${requested.said}”`} It can merge once a review approves it.`,
    );
  },
  C6c: ({ title, baseDropped }) =>
    baseDropped
      ? failed("base was dropped", "It still contains the dropped work.")
      : quiet(
          title === undefined ? "waits for another work" : `waits for ${title}`,
          title === undefined
            ? "It builds on another work that must merge first."
            : `It builds on “${title}”, which must merge first.`,
        ),
  // HQ merges it by itself once the setup it needs is in main; a merger may merge it before.
  C6d: ({ setupWith, canMerge }) => {
    const after = setupWith === undefined ? undefined : `#${String(setupWith)}`;
    const now = canMerge === true ? " You can merge it now." : "";
    return quiet(
      after === undefined
        ? "merges once the code it needs is merged"
        : `merges once ${after} is merged`,
      after === undefined
        ? `It needs setup that isn’t merged yet, and merges by itself once that is merged.${now}`
        : `It needs setup that ${after} brings, and merges by itself once ${after} is merged.${now}`,
    );
  },
  C7: ({ mate, reason, repo, githubSaid, githubTurn, watcher, owner }) =>
    reason === "github_refused"
      ? failed(
          "GitHub refused the push",
          githubSaid === undefined
            ? `GitHub refused this version on its branch${repo === undefined ? "" : ` in ${repo}`}. Change that on GitHub, then Check again.`
            : // What to do leads: a narrow line cut at its end still says it; GitHub's words follow.
              `Fix it on GitHub, then Check again. GitHub said “${githubSaid}”.`,
        )
      : reason === "unrelated_history"
        ? failed(
            "can’t go to GitHub",
            `Its code${repo === undefined ? "" : ` in ${repo}`} shares no history with the GitHub repository it follows. Ask ${mate} to make it again from the current main.`,
          )
        : reason === "diverged"
          ? failed("changed on GitHub", githubWorkWords({ mate, githubTurn, watcher, owner }))
          : running("sending to GitHub", "Mate brings GitHub in step before merging."),
  C8: ({ mate, owner, clashTurn, watcher, clashWith, clashIn }) => {
    const place = clashIn === undefined ? "" : ` in ${clashIn}`;
    const clash = `${clashWith === undefined ? "the merged code" : `#${String(clashWith)}`}${place}`;
    const word = `clashes with ${clash}`;
    switch (clashTurn) {
      case "mate":
      case "mate-away":
        return running(word, clashMateWords(clashTurn, mate));
      case "mate-asks":
        return quiet(word, clashMateWords(clashTurn, mate));
      case "people":
        return quiet(
          word,
          watcher
            ? `It clashes with ${clash}. ${owner ?? "Its owner"} reviews it.`
            : `It clashes with ${clash}, and ${mate} isn’t bringing in the merged code. Review it.`,
        );
      default:
        return quiet(word, `It clashes with ${clash}.`);
    }
  },
  C9: ({ reason, refusedIn, mergedIn, notTriedIn, unknownIn }) =>
    failed(
      "didn’t merge",
      (refusedIn === undefined ? "" : `${refusedIn} didn’t merge. `) +
        (reason ?? "It hasn’t merged.") +
        (mergedIn === undefined
          ? ""
          : ` ${repoListWords(mergedIn)} ${oneOrMany(mergedIn.length, "is", "are")} already merged.`) +
        (unknownIn === undefined
          ? ""
          : ` Whether ${repoListWords(unknownIn)} merged isn’t known yet.`) +
        (notTriedIn === undefined
          ? ""
          : ` ${repoListWords(notTriedIn)} ${oneOrMany(notTriedIn.length, "wasn’t", "weren’t")} tried; the next Merge takes ${oneOrMany(notTriedIn.length, "it", "them")}.`),
    ),
  C10: () =>
    failed(
      "doesn’t build on today’s merged code",
      "This change no longer builds on today’s merged code. The merged code stays as it was.",
    ),
  /** Brought over before the Preview existed: no version of it was ever built there. */
  "C10-not-yet": ({ mate }) =>
    quiet(
      "not on the Preview yet",
      `${mate} built it before the Preview existed. Accept puts it there.`,
    ),
  /**
   * Built on a `main` that moved since, and no build runs again: Merge waits for one, which the
   * card's Check again starts where HQ offers it to the reader.
   */
  "C10-main-moved": ({ moved }) =>
    quiet(
      "out of date",
      `Other changes merged${moved === undefined ? "" : ` into ${moved}`} since this Preview was built. Update its Preview before it merges.`,
    ),
  "C10-unavailable": () =>
    failed("couldn’t be checked", "The build service didn’t answer. Nothing changed."),
  C11: ({ repo }) => running("merging", repo === undefined ? "Merging." : `Merging ${repo}…`),
  C12: ({ stage }) =>
    quiet(stage?.word ?? DROPPED_WORD, stage?.text ?? "Dropped. Its code is kept."),
  C13: ({ repo, canReconnect, move }) => {
    if (move === undefined)
      return quiet(
        "can’t merge · GitHub disconnected",
        "Mate cannot tell what will restore the GitHub connection.",
      );
    if (move !== "reconnect" && move !== "disconnect" && move !== "unarchive")
      return quiet(
        "can’t merge · GitHub disconnected",
        !canReconnect
          ? WAIT_FOR_GITHUB[move]
          : move === "accept-installation"
            ? "Accept the installation in GitHub settings."
            : "Open the repository to see how to restore the GitHub connection.",
      );
    return move === "disconnect"
      ? quiet(
          "can’t merge · GitHub repo gone",
          canReconnect
            ? `${repo} was deleted on GitHub, or is out of the app's reach: give the app access to it again, or disconnect it and keep working in Mate.`
            : "Waits for an organisation owner or admin to disconnect GitHub.",
        )
      : move === "unarchive"
        ? quiet(
            "can’t merge · archived on GitHub",
            canReconnect
              ? `${repo} is archived on GitHub. Unarchive it there, or disconnect it to merge in Mate.`
              : "Waits for an organisation owner or admin to unarchive it on GitHub or disconnect it.",
          )
        : quiet(
            "can’t merge · GitHub disconnected",
            canReconnect
              ? `GitHub is disconnected for ${repo}; its repository page says why. Reconnect it there, or disconnect it to merge in Mate.`
              : "Waits for an organisation owner or admin to reconnect GitHub.",
          );
  },
  /**
   * A setup change, open (never a Draft: no Accept, no Preview check), by HQ's next move: nothing
   * asked yet; HQ merging it by itself; its Mate fixing what HQ can't merge; a person's Merge, the
   * reader's or someone else's; one HQ can't land and its Mate won't repair (gone, or never told),
   * the person HQ asks to review it, offered Merge and Drop as HQ offers them; nobody HQ lets merge it,
   * with Drop where HQ offers it. Merged. Where it goes once merged depends on the application's
   * Production (`setupMergedWhere`), which only its card and its project's rows read.
   */
  S0: ({ design }) =>
    quiet(
      "not merged yet",
      design === true ? "The design isn’t merged yet." : "Its setup files aren’t merged yet.",
    ),
  S1: ({ design }) =>
    running(
      "merging by itself",
      design === true
        ? "The design merges by itself. If it can’t, it says why here."
        : "Its setup files are checked, then merge by themselves. If they can’t, it says why here.",
    ),
  S2: ({ mate }) =>
    running(`${mate} is fixing it`, `It can’t be merged as it is. ${mate} is fixing it.`),
  S3: () =>
    quiet("ready to merge", "This one doesn’t merge by itself. Merge adds it to the merged code."),
  S4: ({ actor }) =>
    quiet(
      actor === undefined ? "waits for a merger" : `waits for ${actor}`,
      "This one doesn’t merge by itself: someone who may merge it does.",
    ),
  S5: ({ design }) =>
    quiet(
      "merged",
      design === true
        ? "Merged. The design is in the merged code."
        : "Merged. Its setup files are in the merged code.",
    ),
  /** HQ can't land it and asks the reader to review it: their Merge and Drop as HQ offers them. */
  S6: ({ canMerge, canDrop }) =>
    quiet(
      "asks you to review it",
      canMerge === true && canDrop === true
        ? "It can’t be merged as it is. Review it: merge it, or drop it."
        : canMerge === true
          ? "It can’t be merged as it is. Review it, and merge it if it’s right."
          : canDrop === true
            ? "It can’t be merged as it is. Review it, and drop it if it’s no longer needed."
            : "It can’t be merged as it is. Review it.",
    ),
  /** HQ can't land it and asks someone else to review it. */
  S7: ({ actor }) =>
    quiet(
      actor === undefined ? "waits for a merger" : `waits for ${actor}`,
      "It can’t be merged as it is: someone who may merge it reviews it.",
    ),
  /** HQ can't land it, its Mate won't repair it and HQ lets nobody merge it: Drop where HQ offers it. */
  S8: ({ canDrop }) =>
    quiet(
      "nobody may merge it",
      canDrop === true
        ? "Nobody here may merge it. Drop it if it’s no longer needed."
        : "Nobody here may merge it.",
    ),
  M1: ({ stage }) => running(stage?.word ?? "going to Stage", "Merged. Stage is building it."),
  M1g: ({ stage }) =>
    stage?.tone === "busy"
      ? running(stage.word ?? inMain, stage.text)
      : quiet(stage?.word ?? inMain, stage?.text),
  M2: ({ reason }) =>
    failed(
      "Stage didn’t take it",
      because("Stage couldn’t build the merged code with it", reason) + " Production is untouched.",
    ),
  M6: () => quiet(inMain, "Working out what the next release carries…"),
  M7: () => quiet(inMain, "Merged. The selected release doesn’t carry it."),
  M10: () => quiet(inMain, LINK_WORDS.noRelease),
  M14b: () => quiet(inMain),
  M15: () => quiet(inMain, "Merged."),
  M16: () => quiet(inMain, "Whether Production has it isn’t known."),
  M19: () => quiet(inMain, "Merged. Nothing can be released yet."),
  /** Merge and put live merged it, and its release did not follow. */
  M20: ({ end, reason }) =>
    quiet(inMain, because(PUT_LIVE_STOPPED[end ?? ""] ?? "It didn’t go live", reason)),
  L1: (input) => quiet(live(input.tag), liveLine(input)),
  L2: ({ tag }) => quiet(live(tag), `Live since ${tag}; later releases kept it.`),
  L3: () => quiet("on Production? Unknown", "Production now runs a deploy Mate didn’t make."),
  L4: ({ tag, reason }) =>
    quiet(
      live(tag),
      `${tag === undefined ? "Live." : `Live in ${tag}.`} ${because("A later run of its task stopped", reason)}`,
    ),
} satisfies Record<string, (evidence: CellEvidence) => CellText>;

export type WorkCellId = keyof typeof WORK_CELLS;
export function workCellText(id: WorkCellId, evidence: CellEvidence): CellText {
  return WORK_CELLS[id](evidence);
}

/**
 * Changes HQ sent that this build could not read whole, left out or missing a section
 * (`hqAppDetail.unreadChanges`), in the words every
 * surface that counts or lists a project's changes says them (the Board, its project's card on the
 * Overview, the pill): what is shown is not whole. None where all were read.
 */
export function unreadChangesWords(unread: number): string | undefined {
  if (unread === 0) return undefined;
  return `${String(unread)} of this project's changes could not be read in full, so what is shown is not whole. Reload the page; if it stays, tell us.`;
}

/** Tasks HQ sent for the Board that this build could not read, in the words the Board says them. */
export function unreadTasksWords(unread: number): string | undefined {
  if (unread === 0) return undefined;
  return `${String(unread)} of this project's tasks could not be read, so what is shown is not whole. Reload the page; if it stays, tell us.`;
}

/** Comments of a change that this build could not read, in the words its Conversation says them. */
export function unreadCommentsWords(unread: number): string | undefined {
  if (unread === 0) return undefined;
  return `${countWords(unread, "comment")} could not be read. Reload the page; if it stays, tell us.`;
}

/**
 * Where a change stands while a colleague holds its move, in the work card's words: its Accept
 * waits on its author; its Merge leaves it at Pull request, since Ready to merge is only its merger's
 * word, which HQ's ask gives them; none for any other move.
 */
export function heldMoveStanding(move: HqChangeNext["move"] | undefined): string | undefined {
  switch (move) {
    case "accept":
    case "accept-merge":
      return WORK_CARD_WORDS.readyToAccept;
    case "merge":
      return WORK_PHASE_WORDS[2];
    default:
      return undefined;
  }
}

/**
 * An accepted change's Preview and the Draft newer than it, in the words the Browser's address
 * menu says (`yourAppHas`): the main it was built on, and its Draft newer than the accepted version.
 */
export const COPY_WORDS = {
  onMainBefore: (repo: string) => `on the merged code as it was before ${repo} moved`,
  newerThan: (version: number) => `newer than version ${version}`,
} as const;
