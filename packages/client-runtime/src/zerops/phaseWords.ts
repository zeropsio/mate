import type { HqChangeStanding } from "@t3tools/shared/hqChanges";
import type { HqWork, HqWorkVerdict } from "@t3tools/shared/hqWork";

export const CHECKING_WORD = "Checking";
const MAKING_WORD = "Making";

export const PHASE_WORDS = {
  draft: "Working on",
  preview: "Checked",
  stage: "Merged",
  production: "Live",
} as const;

export const WORK_STATE_WORDS = {
  notStarted: "Not started",
  making: PHASE_WORDS.draft,
  checked: PHASE_WORDS.preview,
  merged: PHASE_WORDS.stage,
  live: PHASE_WORDS.production,
  ended: "Ended",
} as const;

export type WorkState = keyof typeof WORK_STATE_WORDS;

export const WORK_GROUP_WORDS = {
  waits: "Waits for you",
  checking: CHECKING_WORD,
  merging: "Merging",
  making: "In the making",
  others: "Waits for others",
  queued: WORK_STATE_WORDS.notStarted,
  yours: "Yours",
  unassigned: "Unassigned",
  merged: (tag: string | null) => (tag === null ? "Merged so far" : `Merged since ${tag}`),
  live: (tag: string) => `In ${tag}`,
  unknownLive: (tag: string) => `What ${tag} carried is not known`,
  carries: "What goes live",
} as const;

export const WORK_EMPTY_WORDS = {
  draft: "Nothing in progress",
  preview: "Nothing checked yet",
  stage: (tag: string | null) =>
    tag === null ? "Nothing merged yet" : `Nothing merged since ${tag}`,
  stageUnavailable: "Release membership is unavailable",
  production: "Nothing live yet",
} as const;

export const WORK_PLACE_WORDS = {
  stage: "Stage",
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
      return "Checking what will go out";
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

export type WorkDeliveryLine =
  | { readonly kind: "outside-candidate" | "history-unknown" | "live"; readonly words: string }
  | { readonly kind: "not-production"; readonly words?: never };

/** Wording for HQ's per-work delivery evidence and the selection it describes. */
export function workDeliveryLine(
  work: HqWorkVerdict | undefined,
  release?: WorkReleaseSelection,
): WorkDeliveryLine | undefined {
  if (work?.state === "live" && work.stands?.liveIn === null)
    return { kind: "live", words: PHASE_WORDS.production.toLowerCase() };
  if (work?.state !== "merged") return undefined;
  switch (work.stands?.reason) {
    case "outside-candidate": {
      const tag = release?.inFlight ?? release?.tag;
      return {
        kind: "outside-candidate",
        words:
          tag == null
            ? "merged · goes live with a later release"
            : `merged · goes live with the release after ${tag}`,
      };
    }
    case "not-production":
      return { kind: "not-production" };
    case "history-unknown":
      return { kind: "history-unknown", words: "in main · whether Production has it isn't known" };
    default:
      return undefined;
  }
}

export const WORK_COUNT_WORDS = {
  waits: (count: number, total = count) =>
    total === 1 ? "waits for you" : `${count} ${count === 1 ? "waits" : "wait"} for you`,
  outside: (count: number) => `The release also carries ${count} from other Mates`,
  menu: (count: number, word: string) => `${count} ${word.toLowerCase()}`,
} as const;

export const WORK_CONVERSATION_WORDS = {
  new: "New work",
  current: "this conversation",
} as const;

export const WORK_BATCH_WORDS = {
  accept: { press: "Accept all", completed: "accepted" },
  merge: { press: "Merge all", completed: "merged" },
} as const;

export const WORK_PRESS_WORDS = {
  stop: "Stop",
  check: "Let it try again",
  board: "Board",
  fix: (mate: string) => `Ask ${mate} to fix it`,
  retry: (mate: string) => `Let ${mate} try again`,
  seeWhy: "See why",
  stage: "Add stage",
  review: "Review release",
  release: (tag: string) => `Release ${tag}…`,
  first: "Put it live…",
} as const;

export function workStepWords(step: number, of: number, batch = false): string {
  return `${batch ? "" : "step "}${step} of ${of}`;
}

type WorkWords = {
  readonly row?: string;
  readonly detail?: string;
  readonly bar: string;
  readonly menu: string;
};

function sentence(word: string, menu?: string) {
  const bar = word.charAt(0).toUpperCase() + word.slice(1);
  return { row: word, bar, menu: menu ?? bar };
}

function acceptedWords(actor: string | null | undefined, at: string | undefined): WorkWords {
  const words = sentence(actor == null ? "accepted" : `accepted by ${actor}`, PHASE_WORDS.preview);
  return at === undefined ? words : { ...words, bar: `${words.bar} ${at}` };
}

/** Wording for facts the Work read names. Optional actors are supplied by the owning read. */
export function workWords({
  state,
  ask,
  actor,
  askedOf,
  at,
  tag,
  queuePosition,
}: {
  readonly state: string | undefined;
  readonly ask?: string | undefined;
  readonly actor?: string | null | undefined;
  readonly askedOf?: string | undefined;
  readonly at?: string | undefined;
  readonly tag?: string | null | undefined;
  readonly queuePosition?: number | undefined;
}): WorkWords {
  switch (ask) {
    case "accept":
    case "accept-merge":
      return sentence("ready");
    case "answer":
      return sentence("asks you");
    case "broken-need":
      return sentence("a needed task didn’t pass");
    case "asks-other":
      if (actor != null) return sentence(`asks ${actor}`);
      break;
    case "merge":
      return acceptedWords(actor, at);
    case "merge-main":
    case "conflict":
      return sentence("conflicts with main");
    case "merge-after-check":
      return {
        row: "then it merges",
        bar: `${CHECKING_WORD} · then it merges`,
        menu: CHECKING_WORD,
      };
  }
  switch (knownWorkState(state)) {
    case "notStarted":
      return {
        ...(actor == null ? {} : { row: `put by ${actor}` }),
        bar:
          queuePosition === undefined
            ? WORK_STATE_WORDS.notStarted
            : `Not started · ${queuePosition} in line`,
        menu: "",
      };
    case "making":
      return { detail: MAKING_WORD, bar: MAKING_WORD, menu: WORK_GROUP_WORDS.making };
    case "checked": {
      if (askedOf !== undefined) {
        const words = sentence(`asked ${askedOf} to merge`, PHASE_WORDS.preview);
        return at === undefined ? words : { ...words, bar: `${words.bar} · ${at}` };
      }
      return actor == null
        ? {
            row: "checked",
            bar: at ? `Accepted ${at}` : PHASE_WORDS.preview,
            menu: PHASE_WORDS.preview,
          }
        : acceptedWords(actor, at);
    }
    case "merged":
      return {
        bar:
          actor == null ? PHASE_WORDS.stage : `Merged by ${actor}${at ? ` ${at}` : ""} · on Stage`,
        menu: PHASE_WORDS.stage,
      };
    case "live":
      return {
        bar: tag == null ? PHASE_WORDS.production : `Live in ${WORK_PLACE_WORDS.live(tag, at)}`,
        menu: tag == null ? PHASE_WORDS.production : `Live · ${tag}`,
      };
    case "ended":
      return sentence(WORK_STATE_WORDS.ended);
    case undefined:
      return { bar: "", menu: "" };
  }
}

export function knownWorkState(state: string | undefined): WorkState | undefined {
  return state !== undefined && Object.hasOwn(WORK_STATE_WORDS, state)
    ? (state as WorkState)
    : undefined;
}

export function workStateWords(
  state: string | undefined,
  busy: ReadonlyArray<string> = [],
  failed: ReadonlyArray<string> = [],
): string {
  if (failed[0] !== undefined) return workActivityWords(failed[0], true);
  if (state === "checked" && busy.includes("preview")) return CHECKING_WORD;
  const known = knownWorkState(state);
  return known === undefined ? "" : WORK_STATE_WORDS[known];
}

export function workActivityWords(code: string | undefined, failed = false, tag?: string): string {
  if (failed) {
    switch (code) {
      case "preview":
      case "check":
        return "Check did not pass";
      case "draft":
        return "Draft could not be prepared";
      case "task":
        return "Stopped on an error";
      case "rule-stopped":
        return "Automatic accept stopped";
      case "conflict":
        return workWords({ state: "checked", ask: "conflict" }).bar;
      case "merge":
        return "Merge was refused";
      case "stage":
        return "Stage build did not pass";
      case "release":
        return tag === undefined ? "Release did not go live" : `${tag} didn’t go live`;
    }
  } else {
    switch (code) {
      case "making":
        return MAKING_WORD;
      case "preview":
      case "checking":
        return CHECKING_WORD;
      case "merging":
        return WORK_GROUP_WORDS.merging;
      case "stage":
      case "staging":
        return "Building Stage";
      case "release":
      case "releasing":
        return tag === undefined ? "Putting work live" : `Putting ${tag} live`;
    }
  }
  return "";
}

/** The activity codes a named HQ change standing can say when the Work row is unavailable. */
export function workStandingActivity(standing: HqChangeStanding | undefined): {
  readonly busy: ReadonlyArray<string>;
  readonly failed: ReadonlyArray<string>;
} {
  const draft = standing?.draft;
  const change = standing?.change;
  const failed =
    draft?.kind === "failed" || change?.kind === "rebuild-failed"
      ? ["preview"]
      : draft?.kind === "rule-stopped"
        ? ["rule-stopped"]
        : change?.kind === "not-merged"
          ? ["merge"]
          : change?.kind === "conflict"
            ? ["conflict"]
            : [];
  const busy =
    (draft?.kind === "accepting" && draft.reason === "building") || change?.kind === "rebuilding"
      ? ["preview"]
      : change?.kind === "merging"
        ? ["merging"]
        : [];
  return { busy, failed };
}
