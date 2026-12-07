import type { HqChangeNext } from "@t3tools/shared/hqChanges";
import { HqWorkState, type HqWork } from "@t3tools/shared/hqWork";
import * as Schema from "effect/Schema";

import { ACCEPTANCE_MODE_WORDS } from "./standingTable.ts";
import { statusLabel } from "./statusWords.ts";

export const CHECKING_WORD = "Checking";
export const WORK_ENDED_WORD = statusLabel("done");
export const BACKLOG_WORD = "Backlog";
export const STOPPED_WORD = "Stopped";
export const DROPPED_WORD = "Dropped";
export const FAILED_WORD = statusLabel("failed");

/** A change's ladder, in order. Backlog has a mark but does not light a stop. */
export const STOP_WORDS = ["In progress", "In review", "Merged", "Live"] as const;
export const WORK_PHASE_WORDS = [BACKLOG_WORD, ...STOP_WORDS] as const;
export type WorkStop = 0 | 1 | 2 | 3 | 4;

/** Grouped rows show the change number once pushed, through its merge. */
export const showsWorkNumber = (phase: WorkStop | null): boolean =>
  phase === 1 || phase === 2 || phase === 3;

/** The one name of what blocks the person: asks, and a release they pressed that failed. */
export const NEEDS_YOU_WORD = "Needs you";
export const READY_TO_ACCEPT_WORD = "ready to accept";

/** The indicator above the composer: what its press does, and how a reader hears its count. */
export const WAITING_CARDS_WORDS = {
  opens: "Lists what waits on you in this conversation.",
  said: (count: number) => `${NEEDS_YOU_WORD}: ${String(count)}`,
} as const;

/** The stop a place's work stands at. */
export const PHASE_WORDS = {
  draft: STOP_WORDS[0],
  preview: STOP_WORDS[1],
  stage: STOP_WORDS[2],
  production: STOP_WORDS[3],
} as const;

/** The places by their own names, where a surface names the place rather than the stop. */
export const PLACE_WORDS = {
  draft: "Draft",
  preview: "Preview",
  stage: "Stage",
  production: "Production",
} as const;

/** A place's state, where its row in the project's places says one. */
export const PLACE_STATE_WORDS = {
  down: "Down",
  "release-failed": "Release failed",
  releasing: "Releasing",
  stopped: "Stopped",
  "build-failed": "Build failed",
  building: "Building",
} as const;

/** What went wrong at a place, in the block under its row. */
export const PLACE_TROUBLE_WORDS = {
  down: (services: ReadonlyArray<string>) =>
    services.length === 0
      ? "Its services failed on the platform."
      : `${services.join(", ")} failed on the platform.`,
  releaseFailed: (tag: string, serves: string | undefined) =>
    serves === undefined
      ? `${tag} didn’t go live.`
      : `${tag} didn’t go live. ${serves} still serves.`,
  buildFailed: "The clean build failed. Nothing runs on its Preview.",
} as const;

/** The project's places: its head, its rows' marks and presses, the menus. */
export const PROJECT_PLACES_WORDS = {
  label: (project: string) => `${project}’s places`,
  reading: "Reading the project’s places",
  openPage: (project: string) => `Open ${project}’s page`,
  more: "More",
  domains: "Domains",
  versions: "Versions window",
  settings: "Project settings",
  up: {
    answers: "It answers",
    down: "It does not answer",
    coming: "Coming up",
    none: "Nothing runs there yet",
    stopped: PLACE_STATE_WORDS.stopped,
  },
  open: (place: string) => `Open ${place}`,
  draft: (number: string) => `${PLACE_WORDS.draft} ${number}`,
  carried: "What it carried",
  waits: "What waits for the release",
  moreAddresses: (more: number, down: boolean) =>
    `${more} more ${more === 1 ? "address" : "addresses"}${down ? ", one does not answer" : ""}`,
  domainsAndAddresses: "Domains and addresses",
  putOnDomain: "Put it on your domain",
  start: "Start",
  startHint: "Starts it again",
  copy: "Copy the address",
  copied: "Copied",
  openInTab: "Open in a new tab",
  openInWindow: "Open in its own window",
  placePage: (place: string) => `${place}’s page`,
  manageAddresses: "Manage addresses",
  openInPlatform: "Open in Platform",
  addressDown: (host: string) => `${host} does not answer`,
  backTo: (tag: string) => `Roll back to ${tag}`,
  releaseAgain: "Release again",
  change: (title: string, by: string) => `${title}, by ${by}`,
  startFailed: "Could not start it",
  fixBuild: "Find out why and fix it.",
  /** Who made a change that came through Git, not a Mate. */
  git: "GitHub",
  others: (names: ReadonlyArray<string>, count: number) =>
    `${names.join(" and ")}, ${count} ${count === 1 ? "site" : "sites"}`,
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
  notDraftYet: "Not a Draft yet",
  yours: "Yours",
  unassigned: "Unassigned",
  merged: (tag: string | null) => (tag === null ? "Merged so far" : `Merged since ${tag}`),
  inMain: "In main",
  live: (tag: string) => `In ${tag}`,
  liveUntracked: "Release not recorded",
  unknownLive: (tag: string) => `What ${tag} carried is not known`,
  carries: "What goes live",
} as const;

export const WORK_EMPTY_WORDS = {
  draft: "Nothing in progress",
  preview: "Nothing in review",
  stage: (tag: string | null) =>
    tag === null ? "Nothing merged yet" : `Nothing merged since ${tag}`,
  stageUnavailable: "Release membership is unavailable",
  inMain: "Nothing in main yet",
  production: "Nothing live yet",
  /** Live with an earlier version picked whose changes the Board no longer lists. */
  offBoard: (tag: string) => `What ${tag} carried is no longer on the Board`,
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

export function workReleaseReason(code: string | null): string | undefined {
  switch (code) {
    case null:
    case "first-setup":
    case "in-flight":
    case "nothing-merged":
    case "nothing-new":
      return undefined;
    case "pending":
      return "Working out what the next release carries…";
    case "outside-production":
      return "Production is managed outside Mate";
    case "no-group-main":
      return "The application has no main branch";
    case "git-unsettled":
      return "Waiting for Git to settle";
    case "git-credential":
      return "HQ could not read the repository";
    default:
      return "Release is unavailable";
  }
}

export type WorkReleaseSelection = Pick<HqWork["release"], "inFlight" | "tag">;

export const WORK_COUNT_WORDS = {
  waits: (count: number, total = count) =>
    total === 1 ? "needs you" : `${count} ${count === 1 ? "needs" : "need"} you`,
  outside: (count: number) => `The release also carries ${count} from other Mates`,
  menu: (count: number, word: string) => `${count} ${word.toLowerCase()}`,
} as const;

export const WORK_CONVERSATION_WORDS = {
  new: "New work",
  current: "this conversation",
} as const;

/**
 * A work's card in its Mate's conversation: the word at its head's line, and its number once a Draft
 * numbers it.
 */
export const WORK_CARD_WORDS = {
  readyToAccept: "Ready to accept",
  readyToMerge: "Ready to merge",
  waitsOn: (name: string) => `Waits on ${name}`,
  planToAccept: "Plan to accept",
  checking: CHECKING_WORD,
  merging: WORK_GROUP_WORDS.merging,
  /** A taken task waiting its turn behind the work under way. */
  upNext: "Up next",
  number: (draft: number) => `#${String(draft)}`,
  /** The name of a change whose title nothing read yet says (`workTitleOf`). */
  change: (draft: number) => `Change #${String(draft)}`,
  /** The card's ··· menu. */
  menu: "More",
  /** What "Ask <Mate> to change it" writes into the composer, naming the work, for the person to go on. */
  askAbout: (draft: number, title: string) => `Draft #${String(draft)}, “${title}”: `,
  /** What "Ask <Mate> to open a Draft" sends of work no Draft holds yet. */
  openDraftAsk: (title: string) => `Open a Draft of “${title}”.`,
  /** What Drop writes into the composer for work no Draft holds yet, for the person to send. */
  dropAsk: (title: string) => `Drop the work on “${title}”: discard what you changed for it.`,
} as const;

/**
 * Where a change stands as the person whose move it is reads it, in the work card's words: its
 * Accept or its Merge waits on them; none for any other move.
 */
export function heldMoveStanding(move: HqChangeNext["move"] | undefined): string | undefined {
  switch (move) {
    case "accept":
    case "accept-merge":
      return WORK_CARD_WORDS.readyToAccept;
    case "merge":
      return WORK_CARD_WORDS.readyToMerge;
    default:
      return undefined;
  }
}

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
  release: (tag: string) => `Release ${tag}…`,
  first: "Put it live…",
} as const;

/**
 * The one act a need asks of the person, said in the attention ink wherever a need is listed:
 * always an act, never a state, and never the failure (that is a glyph and a muted reason).
 */
export const NEED_WORDS = {
  accept: "Accept",
  merge: "Merge",
  answer: "Answer",
  fix: "Fix",
  releaseAgain: "Release again",
  signIn: "Sign in",
  add: "Add",
  connect: "Connect",
  putOnBoard: "Put on board",
} as const;

/**
 * A piece of work's process block: its steps by their act, done steps in the past where the
 * step's name is the act. Merge and Accept as presses are `changePressWords`'.
 */
export const PROCESS_STEP_WORDS = {
  plan: "Plan",
  build: "Build",
  built: "Built",
  openDraft: "Open a Draft",
  draftOpened: "Draft opened",
  notDraftYet: WORK_GROUP_WORDS.notDraftYet,
  /** The person's step on a Draft: its press says the act. */
  you: "You",
  /** The person's step on a crew piece, in its own sheet. */
  review: "Review",
  accepted: "Accepted",
  /** The GitHub pull request a change is mirrored to, as the glossary names it ("PR #n"). */
  pullRequest: "PR",
  github: "GitHub",
  check: "Check",
  checked: "Checked",
  githubChecks: "GitHub's checks",
  intoMain: "Into main",
  inMain: WORK_GROUP_WORDS.inMain,
  stageBuild: "Stage build",
  release: "Release",
  released: "Released",
  releaseFailed: "Release failed",
  goesOut: (tag: string) => `Goes out in ${tag}`,
  liveIn: (tag: string) => `Live in ${tag}`,
  liveAt: (host: string | undefined) =>
    host === undefined ? "Live in production" : `Live at ${host}`,
  create: (service: string, state: "queued" | "running" | "done" | "failed") =>
    state === "done"
      ? `Created ${service}`
      : state === "running"
        ? `Creating ${service}`
        : state === "failed"
          ? `Create ${service} failed`
          : `Create ${service}`,
  deploy: (service: string, state: "queued" | "running" | "done" | "failed") =>
    state === "done"
      ? `Deployed ${service}`
      : state === "running"
        ? `Deploying ${service}`
        : state === "failed"
          ? `Deploy ${service} failed`
          : `Deploy ${service}`,
} as const;

/** What a step's row waits on the person for, as the press they would make. */
export const PROCESS_NEED_WORDS = {
  answer: NEED_WORDS.answer,
  /** A row holding several questions to answer: their count. */
  questions: (count: number) => `${String(count)} questions`,
  accept: NEED_WORDS.accept,
  add: NEED_WORDS.add,
  fix: NEED_WORDS.fix,
} as const;

/** The process block's own presses, each with what happens on click. */
export const PROCESS_PRESS_WORDS = {
  openDraftSite: { label: "Open the Draft's site", tip: "Opens the Draft's own site." },
  openSite: { label: "Open its site", tip: "Opens its site." },
  whatChanged: {
    label: "What changed",
    tip: "Opens its sheet at What changed: the description and the files.",
  },
  askToChangeDraft: (mate: string) => ({
    label: WORK_PRESS_WORDS.change(mate),
    tip: `Write what to change. ${mate} updates the Draft.`,
  }),
  askToOpenDraft: (mate: string) => ({
    label: `Ask ${mate} to open a Draft`,
    tip: `Sends ${mate} a message to open a Draft from this work.`,
  }),
  askToFix: (who: string) => ({
    label: WORK_PRESS_WORDS.fix(who),
    tip: `Sends ${who} what failed.`,
  }),
  addValue: (vault: string, key: string) => ({
    label: "Add the value",
    tip: `Opens the ${vault} vault at ${key}. Only the app reads it.`,
  }),
  releaseAgain: { label: NEED_WORDS.releaseAgain, tip: "Runs the same release again." },
  openLog: { label: "Open the log", tip: "Opens the deploy's log." },
  openRelease: (tag: string) => ({ label: `Open the release ${tag}`, tip: undefined }),
} as const;

export function workStepWords(step: number, of: number, batch = false): string {
  return `${batch ? "" : "step "}${step} of ${of}`;
}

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
const inMain = "in main";
const notLive = "merged · not live yet";
const live = (tag?: string) => (tag === undefined ? "live" : `live in ${tag}`);
const checking = (progress?: string) =>
  progress === undefined ? "checking" : `checking · ${progress}`;
const because = (line: string, reason?: string) =>
  reason === undefined ? `${line}.` : `${line}. ${reason.replace(/[.!?]$/u, "")}.`;

interface CellEvidence {
  readonly mate: string;
  readonly app?: string | undefined;
  readonly owner?: string | undefined;
  readonly actor?: string | undefined;
  readonly acceptance?: keyof typeof ACCEPTANCE_MODE_WORDS | undefined;
  readonly at?: string | undefined;
  readonly tag?: string | undefined;
  readonly oldTag?: string | undefined;
  readonly title?: string | undefined;
  readonly reason?: string | undefined;
  readonly repo?: string | undefined;
  readonly branch?: string | undefined;
  readonly count?: number | undefined;
  readonly progress?: string | undefined;
  readonly stage?:
    | {
        readonly word?: string | undefined;
        readonly text: string;
        readonly link?: string | undefined;
        readonly tone?: CellText["tone"] | undefined;
      }
    | undefined;
  readonly address?: string | undefined;
  readonly first?: boolean | undefined;
  readonly rebuilding?: boolean | undefined;
  readonly taken?: boolean | undefined;
  readonly checksFailed?: boolean | undefined;
  readonly baseDropped?: boolean | undefined;
  readonly watcher?: boolean | undefined;
  readonly canMerge?: boolean | undefined;
  readonly canReconnect?: boolean | undefined;
  readonly observed?: CellText | undefined;
  readonly releaseReason?: HqWork["release"]["reason"] | undefined;
}

function liveLine({ address, at, tag }: CellEvidence) {
  const place =
    address !== undefined ? `Live at ${address}` : tag !== undefined ? `Live in ${tag}` : undefined;
  return place === undefined
    ? "Production runs this work."
    : `${place}${at === undefined ? "" : ` since ${at}`}.`;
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
  D1: ({ mate }) => quiet(working, `${mate} is still changing it. Accept appears when it’s ready.`),
  D2: tryFirst,
  D3: tryFirst,
  D4: () =>
    quiet(
      READY_TO_ACCEPT_WORD,
      "Look at it first. Accept and merge checks this version and merges it when it passes.",
    ),
  D5: () =>
    quiet(
      READY_TO_ACCEPT_WORD,
      "Look at it first. Accept checks this version so someone who merges can put it into main.",
    ),
  D6: ({ reason }) =>
    failed("check didn’t pass", because("The check didn’t pass", reason) + " Main is untouched."),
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
  D10: ({ mate }) =>
    quiet(working, `${mate} made a newer version. Accept appears when it’s ready.`),
  C1: ({ mate, progress, rebuilding }) =>
    running(
      checking(progress),
      (rebuilding
        ? `${mate} checks the accepted version again on today’s main.`
        : `${mate} checks the accepted version with a clean build.`) +
        " Main is untouched until you merge.",
    ),
  C2: ({ progress }) =>
    running(`${checking(progress)} · then it merges`, "When the check passes it merges into main."),
  C3: ({ actor, acceptance, at, canMerge }) => {
    const text = quiet(
      actor === undefined ? checked : `accepted by ${actor}${at === undefined ? "" : ` ${at}`}`,
      canMerge === false
        ? "Checked."
        : "Checked. Merge puts it into main; the next release can take it live.",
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
  C4: ({ actor, app }) =>
    quiet(
      actor === undefined ? checked : `waits for ${actor}`,
      `Checked. Only named people merge${app === undefined ? " here" : ` in ${app}`}${actor === undefined ? "." : `; ${actor} has it waiting.`}`,
    ),
  C4b: ({ app }) =>
    quiet(
      checked,
      `Checked. Only named people merge${app === undefined ? " here" : ` in ${app}`}; you can ask one to merge it.`,
    ),
  C5: ({ actor }) =>
    quiet(
      actor === undefined ? checked : `${actor} asks you to merge`,
      `${actor ?? "The person who accepted it"} asks you to merge.`,
    ),
  C6: ({ taken, checksFailed }) =>
    checksFailed
      ? failed("GitHub checks failed", "GitHub needs passing checks before this can merge.")
      : running(
          taken ? "GitHub checks running" : "waits for GitHub checks",
          "GitHub runs its checks before this can merge.",
        ),
  C6b: () => quiet("waits for a GitHub review", "GitHub needs an approving review first."),
  C6c: ({ title, baseDropped }) =>
    baseDropped
      ? failed("base was dropped", "It still contains the dropped work.")
      : quiet(
          title === undefined ? "waits for another work" : `waits for ${title}`,
          title === undefined
            ? "It builds on another work that must merge first."
            : `It builds on “${title}”, which must merge first.`,
        ),
  C7: ({ reason }) =>
    reason === "diverged"
      ? failed("sending to GitHub", "GitHub’s branch has commits Mate didn’t make.")
      : running("sending to GitHub", "Mate brings GitHub in step before merging."),
  C8: ({ mate, owner, taken, watcher }) =>
    taken
      ? running("clashes with main", `${mate} is bringing main in.`)
      : quiet(
          "clashes with main",
          watcher
            ? `It clashes with main. ${owner ?? "Its owner"} can ask ${mate} to bring main in.`
            : `Main moved and clashes with it. Ask ${mate} to bring main in.`,
        ),
  C9: ({ reason }) => failed("didn’t merge", reason ?? "It hasn’t merged."),
  C10: () =>
    failed(
      "no longer builds on main",
      "This version no longer builds on today’s main. Main is untouched.",
    ),
  "C10-unavailable": () =>
    failed("couldn’t be checked", "The build service didn’t answer. Nothing changed."),
  C11: () => running("merging", "Merging into main."),
  C12: ({ stage }) =>
    quiet(stage?.word ?? DROPPED_WORD, stage?.text ?? "Dropped. Its code is kept."),
  C13: ({ repo, count, canReconnect }) =>
    quiet(
      "can’t merge · GitHub disconnected",
      canReconnect
        ? `GitHub is disconnected for ${repo}. ${count === undefined || count < 2 ? "Reconnect it in Settings › Git." : `Reconnecting frees ${count} checked works.`}`
        : "Waits for an organisation owner or admin to reconnect GitHub.",
    ),
  M1: ({ stage, oldTag }) =>
    running(
      stage?.word ?? "in main · going to Stage",
      `In main. Stage is building it.${oldTag === undefined ? "" : ` Production keeps ${oldTag}.`}`,
    ),
  M1g: ({ stage }) =>
    stage?.tone === "busy"
      ? running(stage.word ?? inMain, stage.text)
      : quiet(stage?.word ?? inMain, stage?.text),
  M2: ({ reason, oldTag }) =>
    failed(
      "Stage didn’t take it",
      because("Stage couldn’t build main with it", reason) +
        (oldTag === undefined ? " Production is untouched." : ` Production keeps ${oldTag}.`),
    ),
  M3: ({ stage, tag }) => quiet(notLive, stage?.text ?? `In main. Release ${tag} takes it live.`),
  M4: ({ tag }) => quiet(notLive, `In main. Release ${tag} takes it live.`),
  M5: ({ app, tag }) =>
    quiet(
      notLive,
      `In main. You can’t release${app === undefined ? " here" : ` in ${app}`}; someone who can puts ${tag} live.`,
    ),
  M6: () => quiet(inMain, "Working out what the next release carries…"),
  M7: () => quiet(inMain, "In main. The selected release doesn’t carry it."),
  M8: ({ tag, stage }) =>
    quiet(
      notLive,
      `${stage?.link === undefined ? "" : "On Stage. "}Put it live creates Production at its own address${tag === undefined ? "." : ` and makes this part of its first version, ${tag}.`}`,
    ),
  M9: () =>
    quiet(notLive, "Production isn’t set up. Someone who manages the project can put it live."),
  M10: () => quiet(inMain, "Production runs outside Mate, which has no release for this work."),
  M11: ({ tag, branch }) =>
    quiet(
      notLive,
      `Release ${tag} pushes it to ${branch}; the repository handles what happens next.`,
    ),
  M12: ({ first, app, tag, oldTag, progress }) =>
    running(
      [first ? `putting ${app ?? "the app"} live` : `releasing ${tag}`, progress]
        .filter(Boolean)
        .join(" · "),
      first
        ? `Production is set up first, then ${tag ?? "its first release"} starts there.`
        : oldTag === undefined
          ? "The release is running."
          : `Production keeps ${oldTag} until ${tag} is live.`,
    ),
  M13: ({ actor, tag, progress }) =>
    running(
      `going live in ${tag}`,
      `${actor === undefined ? `The release of ${tag} is running` : `${actor} is releasing ${tag}`}${progress === undefined ? "" : ` · ${progress}`}.`,
    ),
  M14: ({ tag, reason, first, oldTag }) =>
    failed(
      tag === undefined ? "release didn’t go live" : `${tag} didn’t go live`,
      first
        ? `${because("It stopped while starting", reason)} Production exists, but ${tag} isn’t running there.`
        : `${because("The release stopped", reason)} ${oldTag === undefined ? "This work stays in main." : `Production still runs ${oldTag}.`}`,
    ),
  M14b: () => quiet(inMain),
  "M2+M14": ({ tag, reason, oldTag }) =>
    failed(
      `Stage and ${tag} failed`,
      `${because("Stage couldn’t build it and the release stopped", reason)} ${oldTag === undefined ? "This work stays in main." : `Production still runs ${oldTag}.`}`,
    ),
  M15: ({ releaseReason }) => quiet(inMain, workReleaseReason(releaseReason ?? null) ?? "In main."),
  M16: () => quiet(inMain, "Whether Production has it isn’t known."),
  M17: ({ reason }) =>
    quiet(
      inMain,
      reason === undefined
        ? "Put it live doesn’t carry it."
        : `Put it live doesn’t carry it: ${reason} isn’t part of Production.`,
    ),
  M18: () => quiet("not tracked", "There’s no recorded release for this work."),
  M19: () => quiet(inMain, "In main. Nothing can be released yet."),
  L1: (input) => quiet(live(input.tag), liveLine(input)),
  L2: ({ tag }) => quiet(live(tag), `Live since ${tag}; later releases kept it.`),
  L3: () => quiet("on Production? Unknown", "Production now runs a deploy Mate didn’t make."),
  L4: ({ tag, reason }) =>
    quiet(
      live(tag),
      `${tag === undefined ? "Live." : `Live in ${tag}.`} ${because("A later run of its task stopped", reason)}`,
    ),
  L5: (input) => quiet(live(input.tag), `${liveLine(input)} Want it on your own domain?`),
} satisfies Record<string, (evidence: CellEvidence) => CellText>;

export type WorkCellId = keyof typeof WORK_CELLS;
export function workCellText(id: WorkCellId, evidence: CellEvidence): CellText {
  return WORK_CELLS[id](evidence);
}

/** Group heads use the cell's word before adding any person or run context. */
export function workCellHeading(id: WorkCellId): string {
  const { word } = workCellText(id, { mate: "" });
  return word.trim().replace(/^./u, (first) => first.toUpperCase());
}
