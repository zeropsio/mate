/**
 * Crew mode's phrase producer (R5): every word a crew surface shows — the
 * Crew tab's head, rows, plan, "In Fen's code", its views (setup, the goal, a
 * crewmate's job) and dialogs; a crewmate's face and menu on the
 * conversation's line; its chat's notices; refusal sentences; and the drafts
 * a crew surface hands the Mate. A crew surface renders crew words only from
 * here; a thread's own status still comes only from `resolveThreadStatus`.
 *
 * The words are the person's, never the engine's (the owner, 2026-09-29: the
 * crew's version chips, @handles, task states and board columns "absolute
 * shit"): no version, handle, task number, branch or state word, and the
 * Mate's code is its code — "Fen's code" — wherever the engine says "your
 * tree". Every line names the Mate it was handed.
 *
 * Pure: no clock, no I/O; every fact arrives from the crew snapshot.
 */
import { clockWords, dayWords, type HourClock, sameDay } from "@t3tools/shared/dateWords";
import { AGENT_OWNERSHIP_RECOVERY_LABEL, ZEROPS_AGENT_NAMES } from "../agentSignIn.ts";
import { statusLabel } from "../statusWords.ts";
import { crewShowsPlan, type CrewMeter } from "./crewMeter.ts";
import { CREW_BROKE_WORDS, crewPieceRead, type CrewBrokeKind } from "./crewPieceStands.ts";
import type {
  CrewAttention,
  CrewLaneSummary,
  CrewLogin,
  CrewProgress,
  CrewRefusalAbout,
  CrewRefusalReason,
  CrewTakeRefused,
  CrewRun,
  CrewRunOptions,
  CrewSnapshot,
  CrewTask,
  Crewmate,
} from "@t3tools/contracts";
import { quoteWords } from "@t3tools/shared/messagePreview";
import { countWords, listSome, listWords, oneOrMany } from "@t3tools/shared/listWords";

/* ------------------------------------------------------------ helpers */

/** "Game systems'" and "Lead's": whose, in plain English. */
export const crewPossessive = (name: string): string =>
  name.endsWith("s") ? `${name}'` : `${name}'s`;

/** `1 h 12 m`, `45 m`, `8 h`. */
export function formatCrewDuration(ms: number): string {
  const minutes = Math.floor(ms / 60_000);
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} m`;
  return rest === 0 ? `${hours} h` : `${hours} h ${rest} m`;
}

/** A sentence of the engine's words, or the person's: capitalised, ended. */
function sentence(words: string): string {
  const said = words.trim();
  if (said === "") return said;
  const capital = `${said.charAt(0).toUpperCase()}${said.slice(1)}`;
  return /[.!?…]$/u.test(capital) ? capital : `${capital}.`;
}

/** Someone's words after a colon — the engine's, a crewmate's — as written, ended. */
function clause(words: string): string {
  const said = words.trim();
  return said === "" || /[.!?…]$/u.test(said) ? said : `${said}.`;
}

/** A path as the person reads it: its file's name. */
const fileName = (path: string): string => path.slice(path.lastIndexOf("/") + 1);

/** `hud.ts`, or `hud.ts and 2 more` — by name, or by path where which file matters. */
function filesWord(paths: ReadonlyArray<string>, whole = false): string {
  const [first, ...rest] = paths;
  if (first === undefined) return "a file";
  const said = whole ? first : fileName(first);
  return rest.length === 0 ? said : `${said} and ${rest.length} more`;
}

/* ------------------------------------------------------------ the run */

/** The mode line while no run is on and nobody works. */
export const CREW_WORKS_WHEN_ASKED = "Works when you give it something to do";

/**
 * The mode line while nobody works and something waits on the person, run or not: the need word
 * `phaseWords.ts` owns (`NEEDS_YOU_WORD`), which this zone cannot import.
 */
export const CREW_WAITING_ON_YOU = "Needs you";

/**
 * Where a piece stands for the reader it waits on, at the end of its row: their move, where a
 * colleague reading along reads only that it is ready or asks.
 */
export const CREW_YOUR_ROW = { review: "Your review", answer: "Your answer" } as const;

/** The mode line while no run is on and someone works: finished work waits for your review. */
export const CREW_WORKING_WITH_YOU = "Working with you";

/** The mode line, and the crew card, while a crewmate's copy is still being made. */
export const CREW_COPIES_READYING = "Getting the copies ready";

/** A run's line once every piece is in: its lead finishes it and the Mate opens a Draft. */
export const crewLeadFinishesWords = (lead: string, mate: string): string =>
  `${lead} finishes the run, then ${mate} opens a Draft`;

/** The mode line while a run ends. */
export const CREW_WRAPPING_UP = "Wrapping up";

/**
 * A run as it goes, by what it is at: "Working on its own" while a crewmate works, "Needs you"
 * while nobody does and something waits on the person, "On its own" between turns. Where it
 * stands against its plan's stop is its own line (`crewRunLimitParts`).
 */
export const crewOnItsOwnWord = (at: "working" | "waiting-on-you" | "between"): string =>
  at === "working"
    ? "Working on its own"
    : at === "waiting-on-you"
      ? CREW_WAITING_ON_YOU
      : "On its own";

/** The plan's usage a run stands against, as its words and how far along it is. */
export interface CrewRunLimitPart {
  readonly kind: "plan";
  /** "35% of your Claude plan". */
  readonly words: string;
  /** What it is of, beside its figure: "Claude plan". */
  readonly label: string;
  /** Its figure after that label: "35%". */
  readonly figure: string;
  /** Where a plan's use stops, said after its figure: "stops at 80%"; `null` for none. */
  readonly stops: string | null;
  /** How far it is, 0 to 1. */
  readonly used: number;
  /** Where it stops, 0 to 1; `null` where its stop is off. */
  readonly stop: number | null;
  /** It reached where it stops. */
  readonly reached: boolean;
}

/** How much of a plan is left, as its agent's own page says it: "17%" for 83% used. */
export const crewPlanLeft = (usedPercent: number): string =>
  `${String(Math.max(0, 100 - Math.round(usedPercent)))}%`;

/**
 * A plan as a limit's label names it: "your Claude plan" is "Claude plan", "your AI subscription"
 * "AI subscription" — never "Plan" alone, which reads as the crew's plan of pieces beside it.
 */
export const crewPlanLabel = (plan: string = NEUTRAL_PLAN): string => {
  const bare = plan.replace(/^your /u, "");
  return bare.charAt(0).toUpperCase() + bare.slice(1);
};

/**
 * The limit a run under way nears, said once it has used most of it (`CREW_LIMIT_NEAR` of where
 * its use stops) and not yet reached it: its stop, "Claude plan is nearly at its stop: 14% left,
 * stops at 5%"; with its stop off, the plan's own end, "Claude plan nearly used up: 10% left".
 * `null` while it is far, or reached (its login's usage-limit row says that).
 */
export function crewLimitNearWords(parts: ReadonlyArray<CrewRunLimitPart>): string | null {
  const near = parts.find(
    (part) => !part.reached && part.used >= CREW_LIMIT_NEAR * (part.stop ?? 1),
  );
  if (near === undefined) return null;
  return near.stops === null
    ? `${near.label} nearly used up: ${near.figure}`
    : `${near.label} is nearly at its stop: ${near.figure}, ${near.stops}`;
}

/** The share of a limit used from which the run's card says it nears it. */
export const CREW_LIMIT_NEAR = 0.9;

/**
 * Where a run stands against the plan's usage it stops at, where a plan limits the crew: none
 * where no plan does (`crewShowsPlan`) or the login reports no usage. A run has no other limit.
 */
export function crewRunLimitParts(
  run: Pick<CrewRun, "usagePercent" | "options">,
  meter: CrewMeter,
  plan: string = NEUTRAL_PLAN,
): ReadonlyArray<CrewRunLimitPart> {
  const { stopAtUsagePercent } = run.options;
  if (!crewShowsPlan(meter) || run.usagePercent === null) return [];
  return [
    {
      kind: "plan",
      words: `${crewPlanLeft(run.usagePercent)} of ${plan} left`,
      label: crewPlanLabel(plan),
      figure: `${crewPlanLeft(run.usagePercent)} left`,
      stops: stopAtUsagePercent === null ? null : `stops at ${crewPlanLeft(stopAtUsagePercent)}`,
      used: run.usagePercent / 100,
      stop: stopAtUsagePercent === null ? null : stopAtUsagePercent / 100,
      reached: stopAtUsagePercent !== null && run.usagePercent >= stopAtUsagePercent,
    },
  ];
}

/**
 * Where the crew's next run stops, said at rest where a run's use stands while it works: "Stops
 * with 20% of your Claude plan left", the plan's stop only where a plan limits the crew (`crewMetered`).
 */
export function crewRunKeepsWords(
  options: Pick<CrewRunOptions, "stopAtUsagePercent">,
  meter: CrewMeter,
  plan: string = NEUTRAL_PLAN,
): string {
  return crewShowsPlan(meter) && options.stopAtUsagePercent !== null
    ? `Stops with ${crewPlanLeft(options.stopAtUsagePercent)} of ${plan} left`
    : "Stops only when you stop it";
}

/** When a paused run stopped, as its line says it: today its time, earlier its day. */
function stoppedAt(at: string | undefined, nowMs: number, clock: HourClock): string | null {
  const atMs = at === undefined ? Number.NaN : Date.parse(at);
  if (Number.isNaN(atMs)) return null;
  return sameDay(atMs, nowMs) ? clockWords(atMs, "time", clock) : dayWords(atMs, "day");
}

/**
 * Why a run stopped working on its own, as the crew card and its mode line say it: the state with
 * its time ("Stopped 1:47 PM"), then why.
 */
export function crewStoppedWords(
  run: Pick<CrewRun, "reason" | "reasonDetail" | "pausedAt">,
  nowMs: number,
  clock: HourClock,
): string {
  const when = stoppedAt(run.pausedAt, nowMs, clock);
  const stopped = when === null ? "Stopped" : `Stopped ${when}`;
  switch (run.reason) {
    // A past run's limits, which no run started now has: said without the figure it had.
    case "budget":
      return `${stopped}: its money ran out`;
    case "time":
      return `${stopped}: its time ran out`;
    // A past run paused at its usage stop, which no run pauses at now: Resume goes on.
    case "usage":
      return `${stopped}: a plan reached its usage stop`;
    case "refused":
      return run.reasonDetail === null || run.reasonDetail.trim() === ""
        ? stopped
        : `${stopped}: ${run.reasonDetail.trim()}`;
    case "person":
    case null:
      return stopped;
  }
}

/** The mode line's one press, and the line saying what each does. */
export const CREW_MODE_PRESS = {
  letItWork: "Let it work on its own…",
  stop: "Stop",
  resume: "Resume",
  tryAgain: "Try again",
} as const;

export const CREW_MODE_PRESS_LINES = {
  letItWork: "It carries on without asking.",
  stop: "Everyone stops where they are. Their work is kept.",
  /** Stop on a run for a Board task: HQ ends the task at the stop. */
  stopTask: "Everyone stops where they are. Their work is kept; its Board task moves to Stopped.",
  resume: "The crew goes on where it was.",
  tryAgain: "It carries on where it stopped.",
} as const;

/**
 * A crew press's working word, said from the press until it ends (design-system §9); a command
 * with none of its own says `sending`.
 */
export const CREW_PRESS_WORKING = {
  rebuildCopy: "Setting up its copy…",
  planAccept: "Accepting…",
  answer: "Answering…",
  stop: "Stopping…",
  sending: "Sending…",
} as const;

/** The crew run card's presses: each label, and what it does as its tooltip says it. */
export const CREW_RUN_PRESS = {
  start: "Start the crew…",
  startAgain: "Start again",
  startLine: "Opens how the run works; Start there begins it.",
  stop: "Stop",
  stopLine: "Ends the run. What the crew built is kept.",
  /** On a run that stopped or ended with pieces left: a new run on them, how it works picked first. */
  finish: "Start again on what's left…",
  finishLine: "Starts the crew again on what is left; work in the builders' copies carries on.",
  /** A built piece waits for the person: its sheet, to accept or send back. */
  review: "Review it",
  reviewLine: "Opens the piece to accept it or send it back; each answer moves to the next.",
  /** A built piece of a stopped run: let it go. */
  drop: "Drop it",
  dropLine: "Takes the piece off the plan; its work is not added.",
  /** The lead's plan, or a builder's piece, told to change: its crewmate's conversation. */
  askToChange: (who: string) => `Ask ${who} to change it`,
  askToChangeLine: (who: string) => `Opens ${who}'s conversation, where you say what to change.`,
  copyLine: "Asks for its copy of the code once more.",
  /** A builder's copy whose setup failed: it is set up again where it stands. */
  copyAgainLine: "Sets its copy of the code up again where it stands.",
  changes: "See the changes",
  changesLine: "Opens the change the run made.",
  retry: (who: string) => `Ask ${who} to try again`,
  retryLine: (who: string, piece: string) => `Queues ${piece} again for ${who}.`,
  /**
   * A piece its crewmate's agent refused (`agentRefused`): what it runs on, on its page. Once it
   * runs on another model, the piece's press is `retry`.
   */
  changeModel: (who: string) => `Change ${crewPossessive(who)} model`,
  changeModelLine: (who: string) =>
    `Opens ${crewPossessive(who)} page, where you pick what it runs on. Then ask it to try again.`,
} as const;

/* ------------------------------------------------------------ the run dialog */

export const CREW_RUN_TITLE = "Let the crew work on its own";

export const CREW_RUN_LINE =
  "It keeps going without asking you at each step, and stops by itself when its plan nears its limit.";

export const CREW_RUN_WORDS = {
  whenDone: "When a piece is done",
  /** Where a card's run builds, offered where the card chose the conversation's own Draft. */
  where: "Where it builds",
  inDraftLine: "Each builder starts from the Draft, and its work goes into it.",
  onMain: "Builds on the merged code",
  onMainLine: "New work, apart from the Draft.",
  waitForMe: "Wait for my review",
  start: "Start",
  cancel: "Cancel",
  /** Why Start can't start yet, beside it (`crewStartBlocker`). */
  reading: "Reading the crew…",
} as const;

const NEUTRAL_PLAN = "your AI subscription";

/**
 * The plan whose limit the usage stop watches, by the drivers of the crewmates' logins it reads: the
 * one plan they all run on — Claude's, ChatGPT's for Codex — else, across agents or for an agent
 * that names no plan, "your AI subscription". `undefined`: a crewmate whose agent is not read yet.
 */
export function crewPlanWords(drivers: ReadonlyArray<string | undefined>): string {
  const [first, ...rest] = drivers;
  if (first === undefined || rest.some((driver) => driver !== first)) return NEUTRAL_PLAN;
  return PLAN_OF_DRIVER[first] ?? NEUTRAL_PLAN;
}

const PLAN_OF_DRIVER: Readonly<Record<string, string>> = {
  claudeAgent: "your Claude plan",
  codex: "your ChatGPT plan",
};

/** "When a piece is done": each choice, and the line under it. */
export function crewLandingWords(
  mode: CrewRunOptions["landing"],
  mateName: string,
): { readonly label: string; readonly line: string } {
  switch (mode) {
    case "person":
      return {
        label: CREW_RUN_WORDS.waitForMe,
        line: `It waits in the Crew tab: Review it, try it, add it to ${crewPossessive(mateName)} code.`,
      };
    case "lead":
      return {
        label: `Add it to ${crewPossessive(mateName)} code once the lead approves it`,
        line: "The lead checks each piece and sends back what isn't right.",
      };
    case "check":
      return {
        label: `Add it to ${crewPossessive(mateName)} code once its checks pass`,
        line: "Nothing goes in while its checks fail.",
      };
  }
}

/** The dev grant, in the Mate's name. */
export const crewDevGrantWord = (mateName: string): string =>
  `Crewmates may show their work at ${crewPossessive(mateName)} dev address without asking`;

/** The tab's ···, a crewmate's ··· and its ⌄ on the conversation's line: each press. */
/** Why Give it a task gave nothing, where no source answered in words of its own. */
export const CREW_GIVE_REFUSED = {
  taskGone: "That task is no longer on the Board for this Mate.",
  boardUnwritable: "The Board can't be reached yet. Try again in a moment.",
  /** HQ never answered a Take onto the crew; if it took the task, the Mate starts the crew on it. */
  takeUnanswered:
    "No answer yet. If the Board shows the task taken, the crew starts on it by itself.",
} as const;

/** A crew's steps: its set-up's, its run's, and what their presses do on click. */
export const CREW_PROCESS_WORDS = {
  created: "Crew created",
  setUp: "Set up",
  /** A builder's copy that failed, as its set-up's step says it. */
  copyFailed: (builder: string, reason: string | undefined) =>
    reason === undefined || reason.trim() === ""
      ? `${builder}'s set-up failed.`
      : `${builder}'s set-up failed. ${reason.trim().replace(/\.$/u, "")}.`,
  giveTask: "Give it a task",
  acceptPlanTip: "The crew starts building from this plan.",
  acceptPieceTip: (builder: string) =>
    `Adds this piece to the task's work. ${builder} moves to the next piece.`,
  changePieceTip: (builder: string) => `Write what to change. ${builder} keeps working on it.`,
  /** A piece its reviewer sent back, back with its builder: added as it stands, against the verdict. */
  acceptAnyway: (builder: string) => `Accept what ${builder} has so far`,
  /** What Ask <builder> to change it leaves in that crewmate's composer, for the person to finish. */
  changeAbout: (piece: string) => `In "${piece}", change: `,
  /** A question the crew's lead asks the person. */
  leadAsks: (lead: string) => `${lead} asks`,
  /** The field a written answer goes in. */
  answerField: "Your answer",
  /** A handed piece's line in its builder's conversation, by where it stands. */
  pieceBuilding: (builder: string) => `${builder} is building it`,
  /**
   * Its builder waits for an answer: its Mate's, for what its copy lacks of the platform, or the
   * person's (`who` null) for a question of theirs. Never said as building.
   */
  pieceWaits: (who: string | null) => (who === null ? "Waits for an answer" : `Waits for ${who}`),
  /**
   * Its builder's next turn waits for its Mate's update, which holds the crew's own turns while
   * only the crew's work keeps the Mate busy (`Crewmate.heldForUpdate`). Never said as building.
   */
  pieceHeld: (mate: string) => `Waits for ${mate}'s update`,
  /**
   * Under way on paper, its builder in no turn and nothing named holding it: its crew's pulse says
   * nobody builds it this moment. Never said as building.
   */
  pieceNextTurn: "Waits for its next turn",
  /** Handed and not started: it waits its turn, or goes again after a turn that broke off. */
  pieceQueued: (builder: string) => `Waits for ${builder} to start it`,
  /**
   * Not started, its builder's pool full: it starts by itself once a copy is given back. Never
   * broken; who has the copies is the run's line, said once.
   */
  pieceCopyWaits: "Waits for a free copy",
  /**
   * Handed and broken, as its row on the crew's card says it: where it stands ("Stopped"), then
   * why, where a reason is known.
   */
  pieceBroke: (place: string, why: string | null) => (why === null ? place : `${place}. ${why}`),
  /** Built: it waits for its owner's Accept, the reader's ("you") or another's by name. */
  pieceBuilt: (owner: string) =>
    `Built, waits for ${owner === "you" ? "your" : `${owner}'s`} Accept`,
  /** A piece in the task's work, said on its line before when it went in, and one on its way in. */
  pieceWentIn: (mate: string) => `Went into ${crewPossessive(mate)} code`,
  pieceGoesIn: (mate: string) => `Goes into ${crewPossessive(mate)} code`,
  /** Ends a run whose pieces are all in: its lead's own act, the person's where it has none. */
  finishRun: "Finish",
  finishRunTip: "Ends the crew's run with every piece in.",
  /** Ends a run whose work in its Mate's code moved, so no finish verifies it: its work is kept. */
  stopKeepWork: "Stop and keep its work",
  stopKeepWorkTip: (mate: string) =>
    `Ends the crew's run. Its work in ${mate}'s code is kept, and ${mate} is told so it can open a Draft.`,
  /** A run whose work in its Mate's code moved since it went in: no finish verifies it. */
  codeMoved: (mate: string) =>
    `${mate}'s code moved on since the crew's work went in, so the run can't finish: stop it to keep its work.`,
} as const;

/* ------------------------------------------------------------ a crew closed to you (D6) */

/**
 * What stands in the composer's place for a viewer who may not run the crew:
 * the conversation's own words (`agentOwnershipComposerNotice`, pinned to
 * these by the phrases' test), the crew named where the conversation names
 * its agent — in the Crew tab the crew is what they may not run — its dash
 * held to the word before it, so no line starts with it. Why nobody runs it
 * reads as the conversation says it; a colleague reading along is told it as
 * the server's door tells them.
 */
export function crewLockWords(ownership: "someone-else" | "unrecorded" | "reads-along"): string {
  switch (ownership) {
    case "reads-along":
      return "Only this Mate's owner can run its crew\u00a0— you can read along.";
    case "someone-else":
      return "Signed in by another project member\u00a0— only they can run this crew.";
    case "unrecorded":
      return "This agent's sign-in was not recorded by Zerops Mate, so nobody can run it.";
  }
}

/**
 * Over the pieces the lead planned with no run on: who starts them, where this viewer cannot now:
 * whoever may, for a viewer who may not run the crew; `held`, what keeps the crew from starting, in
 * its words. `owner` is the colleague whose
 * Mate it is, where the viewer reads along; `upNext`, a task that waits its turn brings them along.
 */
export function crewPlannedWords({
  lock,
  owner,
  upNext,
  held,
}: {
  readonly lock: Parameters<typeof crewLockWords>[0] | null;
  readonly owner: string | null;
  readonly upNext: boolean;
  readonly held: string | null;
}): string | null {
  if (upNext) return "Starts with the task up next";
  switch (lock) {
    case null:
      return held;
    case "reads-along":
      return `Starts when ${owner ?? "this Mate's owner"} presses Start`;
    case "someone-else":
      return "Starts when the member who signed in presses Start";
    case "unrecorded":
      return "Starts once someone signs in and presses Start";
  }
}

/** The notice's one way out, the conversation's (`AGENT_OWNERSHIP_RECOVERY_LABEL`): the viewer's own sign-in — none while they read along. */
export const CREW_LOCK_ACTION = AGENT_OWNERSHIP_RECOVERY_LABEL;

/* ------------------------------------------------------------ the rows */

/** Finished work, not in the Mate's code yet: it waits for your review. */
export const crewReadyWords = (mateName: string): string =>
  `Done · not in ${crewPossessive(mateName)} code yet`;

/** Its work is being checked on the tree it would go into. */
export const CREW_CHECKING_ITS_WORK = "Checking its work";

/** Reported done, and someone checks it. */
export const crewDoneCheckedWord = (hasLead: boolean): string =>
  hasLead ? "Done · the lead is checking it" : "Done · waiting for its review";

/** Its work goes into the Mate's code right now. */
export const crewGoingInWord = (mateName: string): string =>
  `Going into ${crewPossessive(mateName)} code`;

/** A question the lead takes first. */
export const crewAskedLeadWord = (question: string | null): string =>
  question === null || question.trim() === ""
    ? "Asked the lead a question"
    : `Asked the lead: ${question.trim()}`;

/** Stopped, and its run's lead has it first (`withLead`): why it stopped. */
export const crewStoppedWithLeadWord = (reason: string | null): string =>
  reason === null || reason.trim() === "" ? "With the lead" : `With the lead: ${reason.trim()}`;

/** Sent back, while a run sends it on at once. */
export const crewSentBackWord = (reason: string | null): string =>
  reason === null || reason.trim() === "" ? "Sent back" : `Sent back: ${reason.trim()}`;

/** A piece standing under its work on the Board. */
export function crewPieceWords(
  stage: CrewTask["state"],
  waitsForYou: boolean,
  mateName: string,
  hasLead: boolean,
): string {
  switch (stage) {
    case "working":
      return "working";
    case "rework":
      return crewSentBackWord(null);
    case "blocked":
      return waitsForYou ? "asks you a question" : crewAskedLeadWord(null);
    case "checking":
    case "merging":
      return CREW_CHECKING_ITS_WORK;
    case "review":
      return crewDoneCheckedWord(hasLead);
    case "ready":
      return waitsForYou ? "waits for your review" : "waiting for review";
    case "landing":
      return crewGoingInWord(mateName);
    case "waiting-on-you":
      return waitsForYou ? "waits for you" : "waiting to go in";
    case "landed":
      return "in the work";
    case "answered":
      return "answered";
    case "reviewed":
      return "reviewed";
    case "parked":
    case "discarded":
      return "set aside";
    case "queued":
    case "proposed":
      return "in line";
  }
}

/** Apply's word for a crewmate while its copy is made. */
export const CREW_COPY_READYING = "Getting its copy ready…";

/** A broken copy, in red; `null` for a copy that is fine or on its way. */
export function crewBrokenCopyWord(
  lane: Pick<CrewLaneSummary, "state" | "detail">,
  mateName: string,
): string | null {
  const copy = `Its copy of ${crewPossessive(mateName)} code`;
  switch (lane.state) {
    case "missing":
      return `${copy} is missing`;
    case "failed":
      return lane.detail === null || lane.detail.trim() === ""
        ? `${copy} failed`
        : `${copy} failed: ${lane.detail.trim()}`;
    case "unheld":
    case "waiting":
    case "creating":
    case "setting-up":
    case "ready":
    case "conflicts":
    case "frozen":
      return null;
  }
}

/** The first piece `task` depends on that will not land: one taken off the plan. */
export const crewGoneDependency = (
  task: Pick<CrewTask, "dependsOn">,
  tasks: ReadonlyArray<CrewTask>,
): CrewTask | undefined =>
  task.dependsOn
    .map((id) => tasks.find((entry) => entry.id === id))
    .find((entry) => entry !== undefined && crewPieceRead(entry).discarded);

/**
 * A stopped piece as its row says it once: the word for what happened (`CREW_BROKE_WORDS`), and
 * what explains it, without that word, for the box its row opens; `null` where the word says it
 * all. A piece the crew set aside with no row of its own stopped, for the reason it kept.
 */
export function crewBrokeWords(
  row: CrewAttention | undefined,
  task: Pick<CrewTask, "reason">,
  crew: Parameters<typeof crewNeedSentence>[1],
  mateName: string,
  clock: HourClock,
): { readonly word: string; readonly detail: string | null } {
  const said = (words: string | null | undefined) =>
    words == null || words.trim() === "" ? null : sentence(words);
  if (row === undefined || !(row.kind in CREW_BROKE_WORDS))
    return { word: CREW_BROKE_WORDS.parked, detail: said(task.reason) };
  const kind = row.kind as CrewBrokeKind;
  switch (kind) {
    case "interrupted":
      return {
        word:
          row.operation?.status === "failed"
            ? CREW_BROKE_WORDS.parked
            : CREW_BROKE_WORDS.interrupted,
        detail: said(row.text) ?? "Its work stays in its copy.",
      };
    case "conflict":
      return {
        word: CREW_BROKE_WORDS.conflict,
        detail:
          row.paths.length === 0
            ? `With what's now in ${crewPossessive(mateName)} code.`
            : `With what's now in ${crewPossessive(mateName)} code, in ${filesWord(row.paths, true)}.`,
      };
    case "dependency-gone":
    case "dependency-elsewhere":
      return { word: CREW_BROKE_WORDS[kind], detail: crewNeedSentence(row, crew, mateName, clock) };
    default:
      return { word: CREW_BROKE_WORDS[kind], detail: said(row.text) };
  }
}

/**
 * A reviewer's verdict as the reviewed piece's sheet heads its box with it: what the reviewer did,
 * "Wren checked it." or "Wren sent it back.", then its note as a sentence of its own.
 */
export function crewReviewVerdict(
  review: { readonly verdict: "accept" | "reject"; readonly note: string },
  reviewer: string | null,
): { readonly head: string; readonly note: string | null; readonly sentBack: boolean } {
  const who = reviewer ?? "You";
  const sentBack = review.verdict === "reject";
  const note = review.note.trim();
  return {
    head: sentBack ? `${who} sent it back.` : `${who} checked it.`,
    note: note === "" ? null : sentence(note),
    sentBack,
  };
}

/** Who judges a built piece and what they are at (`crewPieceReview`), by the names it says. */
export const CREW_REVIEW_WORDS = {
  reviews: (names: ReadonlyArray<string>) =>
    `${listWords(names)} ${oneOrMany(names.length, "reviews", "review")}`,
  reviewing: (names: ReadonlyArray<string>) =>
    `${listWords(names)} ${oneOrMany(names.length, "is", "are")} reviewing it`,
  waits: (names: ReadonlyArray<string>, on: string | null) =>
    `${listWords(names)} ${oneOrMany(names.length, "waits", "wait")} for ${on ?? "an answer"}`,
  held: (names: ReadonlyArray<string>, mate: string) =>
    `${listWords(names)} ${oneOrMany(names.length, "waits", "wait")} for ${crewPossessive(mate)} update`,
  broke: (names: ReadonlyArray<string>) => `${crewPossessive(listWords(names))} review stopped`,
  nextTurn: (names: ReadonlyArray<string>) => `Waits for ${listWords(names)}`,
  notStarted: (names: ReadonlyArray<string>) =>
    `${listWords(names)} ${oneOrMany(names.length, "hasn't", "haven't")} started reviewing it yet`,
} as const;

/** Why a built piece's Accept waits while its builder's turn runs. */
export const crewWorkingOnWords = (name: string): string => `${name} is working on it`;

/**
 * A builder's ask to show its work on the shared dev site that lapsed unanswered, and what it goes
 * on with: "Theo's ask to show on the shared dev site lapsed: it carries on with Pot size."
 */
export const crewClaimLapsedWords = (name: string, next: string | null): string =>
  `${crewPossessive(name)} ask to show on the shared dev site lapsed${
    next === null ? "." : `: it carries on with ${crewTaskName(next)}.`
  }`;

/** A crewmate's ask to show its work on the shared dev site, as every list of what waits says it. */
export const crewShowOnDevAsk = (name: string): string =>
  `${name} wants to show its work on the dev site`;

/**
 * The agent a usage limit names, as the person knows it: its crewmate's login while the limit is
 * that login's, by its agent's name ("Claude Code"), else by the login's own label; the login's id
 * where no crewmate runs on it any more.
 */
export function crewLimitAgent(
  limit: { readonly login: string },
  login: Pick<CrewLogin, "id" | "label" | "agent"> | undefined,
): string {
  if (login === undefined || login.id !== limit.login) return limit.login;
  return login.agent === undefined ? login.label : ZEROPS_AGENT_NAMES[login.agent];
}

/**
 * Whose plan holds a usage-limit row's crewmates, how much of it is left, and until when: used up
 * at its own limit, "Claude Code's plan is used up until Dec 16, 3:00 AM"; at the run's usage stop,
 * "15% of Codex's plan is left; the crew stops at 20%. It renews Dec 16, 3:00 AM". What is left, as
 * the agents' own pages and the model picker say it, never what is used. The row's faces name the
 * crewmates.
 */
export function crewLimitWords(
  limit: {
    readonly resetsAt: string | null;
    readonly percent?: number | undefined;
    readonly stop?: number | undefined;
  },
  agent: string,
  clock: HourClock,
): string {
  const held =
    limit.stop === undefined
      ? `${agent}'s plan is used up`
      : `${crewPlanLeft(limit.percent ?? limit.stop)} of ${agent}'s plan is left; the crew stops at ${crewPlanLeft(limit.stop)}`;
  if (limit.resetsAt === null) return held;
  const when = clockWords(limit.resetsAt, "dayTime", clock);
  return limit.stop === undefined ? `${held} until ${when}` : `${held}. It renews ${when}`;
}

/** Who a held login's plan holds: "Edda waits on Codex's plan", "4 wait on Codex's plan". */
export const crewHeldPhrase = (names: ReadonlyArray<string>, agent: string): string =>
  `${oneOrMany(names.length, `${names[0]} waits`, `${names.length} wait`)} on ${agent}'s plan`;

/**
 * The presses of a usage-limit row: its crewmates' work on another agent, which each runs on from
 * then on; on the same agent once its plan has room again; or, at the run's usage stop, on past it.
 */
export const CREW_LIMIT_PRESS = {
  on: (agent: string) => `Continue on ${agent}`,
  /** Its crewmates move to more than one agent (a lead's must host the crew tools). */
  onOthers: "Continue on other agents",
  onLine: (moves: ReadonlyArray<{ readonly name: string; readonly agent: string }>) => {
    const agents = new Set(moves.map((move) => move.agent));
    const [first] = moves;
    if (first !== undefined && agents.size === 1) {
      const names = listWords(moves.map((move) => move.name));
      return `${names} ${oneOrMany(moves.length, "runs", "run")} on ${first.agent} from now on and ${oneOrMany(moves.length, "goes", "go")} on with ${oneOrMany(moves.length, "its", "their")} work, in a new conversation.`;
    }
    return `${listWords(moves.map((move) => `${move.name} on ${move.agent}`))} from now on, each going on with its work in a new conversation.`;
  },
  again: "Continue",
  againLine: (names: ReadonlyArray<string>, agent: string) =>
    `${agent} has room again: ${listWords(names)} ${oneOrMany(names.length, "goes", "go")} on with ${oneOrMany(names.length, "its", "their")} work.`,
  keepGoing: "Keep going",
  keepGoingLine: (agent: string) =>
    `Everyone on ${agent} goes on past the crew's stop, up to the plan's own limit.`,
} as const;

/**
 * What a crewmate's need asks of the reader, by its kind: the phrase every list of what waits says
 * it in ("Review Theo's work", "Theo wants the shared dev site") and the one word its row ends in.
 * The Crew tab's line, the menu's Needs you and its rows all read this one answer.
 */
export function crewNeedAct(
  name: string,
  need:
    | { readonly kind: "row"; readonly row: string }
    | { readonly kind: "chat" }
    | { readonly kind: "ready" },
): { readonly phrase: string; readonly word: string } {
  // The word is its press's, which opens where the need is answered: named for what it opens,
  // never for the act its card then offers (a plan's Accept read Accept and only scrolled there).
  if (need.kind === "ready")
    return { phrase: `Review ${crewPossessive(name)} work`, word: CREW_RUN_PRESS.review };
  if (need.kind === "chat" || need.row === "question")
    return { phrase: `Answer ${name}`, word: "Answer" };
  switch (need.row) {
    case "plan":
      return { phrase: `Accept ${crewPossessive(name)} plan`, word: "See plan" };
    case "ready-to-land":
      return { phrase: `Review ${crewPossessive(name)} work`, word: CREW_RUN_PRESS.review };
    case "show-on-dev":
      return { phrase: crewShowOnDevAsk(name), word: CREW_ROW_VERBS.letIt };
    case "landing-wait":
    case "review-wait":
      return { phrase: `Help ${name}`, word: "Accept" };
    case "nothing-planned":
      return { phrase: `Tell ${name} what to do next`, word: "Reply" };
    // Nothing in the run can move and its lead left it so.
    case "stands-still":
      return { phrase: `Tell ${name} how to go on`, word: "Reply" };
    // Everything landed and the lead could not finish: the person finishes it, or tells the lead.
    case "finish-left":
      return { phrase: `Finish ${crewPossessive(name)} run`, word: "Reply" };
    // A login holds it: where it is answered, its work goes on with another agent or past the stop.
    case "usage-limit":
      return { phrase: crewHeldPhrase([name], "its agent"), word: "Continue" };
    // A stopped piece: in the words of the press that queues it again.
    case "parked":
      return { phrase: CREW_RUN_PRESS.retry(name), word: CREW_ROW_VERBS.tryAgain };
    // Its agent refused it on the model it runs on: the same again is refused, another is its way.
    case "agent-refused":
      return { phrase: CREW_RUN_PRESS.changeModel(name), word: "Change model" };
    default:
      return { phrase: `Help ${name}`, word: "Fix" };
  }
}

/**
 * The reader's move on a crew's built pieces, the first by its builder's name: "Review Pax's
 * work", "Review Pax's work and 3 more pieces".
 */
export function crewReviewAct(name: string, pieces: number): string {
  const { phrase } = crewNeedAct(name, { kind: "ready" });
  return pieces > 1
    ? `${phrase} and ${pieces - 1} more ${pieces === 2 ? "piece" : "pieces"}`
    : phrase;
}

/**
 * What a crewmate needs from you, as its row's line says it — the row names
 * the crewmate and the piece, so the line says only what happened. Every line
 * is a sentence; a ready piece's is the finished work's line
 * (`crewReadyWords`), and a plan is the lead's plan block, so neither is here.
 */
export function crewNeedSentence(
  row: CrewAttention,
  crew: Pick<CrewSnapshot, "board" | "hosts"> & {
    /** A crewmate's login names the agent of its usage-limit row, where the row has its login. */
    readonly crewmates: ReadonlyArray<
      Pick<Crewmate, "handle" | "displayName" | "kind"> & Partial<Pick<Crewmate, "login">>
    >;
  },
  mateName: string,
  clock: HourClock,
): string {
  const mate = crewPossessive(mateName);
  const task = crew.board.tasks.find((candidate) => candidate.id === row.taskId);
  switch (row.kind) {
    case "interrupted":
      // One that is tried again says itself what stands; no work of it was cut.
      if (row.retry === true && row.text !== null) return row.text;
      return (
        (row.operation?.status === "failed" ? "Stopped · " : "Interrupted · ") +
        (row.text ?? "Its work stays in its copy.")
      );
    case "draft-refused":
    case "draft-follow-refused":
    case "draft-copy-behind":
      return row.text ?? "";
    case "usage-limit":
      return row.limit === undefined
        ? "Its agent's plan is used up."
        : `${crewLimitWords(
            row.limit,
            crewLimitAgent(
              row.limit,
              crew.crewmates.find((crewmate) => crewmate.handle === row.handle)?.login,
            ),
            clock,
          )}.`;
    case "delivery-failed":
      return row.text ?? "Something the crew sent didn't arrive.";
    case "copy-missing":
      return `Its copy of ${mate} code is missing`;
    case "conversation-copy":
      return "Conversation points elsewhere";
    case "deploy-unreadable":
      return `The redeploy of ${row.host ?? "its service"} can't be read. Thaw it if it ended.`;
    case "question":
      return row.text === null || row.text.trim() === ""
        ? "It asks you something."
        : sentence(row.text);
    case "landing-wait":
      return `Can't go into ${mate} code yet: ${mateName} has uncommitted edits to ${filesWord(row.paths)}.`;
    case "ready-to-land":
      return crewReadyWords(mateName);
    case "plan":
      return "The lead has a plan.";
    case "nothing-planned":
      // The lead's own last words say why it planned nothing.
      return row.text === null || row.text.trim() === ""
        ? "Planned nothing, and nothing else is happening."
        : `Planned nothing: ${clause(row.text)}`;
    case "stands-still":
      // The lead's own last words say why it left it so.
      return row.text === null || row.text.trim() === ""
        ? "Nobody is working, and nothing starts by itself."
        : `Nobody is working: ${clause(row.text)}`;
    case "finish-left":
      // The lead's own last words say why it did not finish.
      return row.text === null || row.text.trim() === ""
        ? row.unverified === true
          ? CREW_PROCESS_WORDS.codeMoved(mateName)
          : "Everything is in, and the run waits for its finish."
        : `Couldn't finish: ${clause(row.text)}`;
    case "show-on-dev": {
      const claim = crew.hosts.find((host) => host.host === row.host)?.claim;
      if (claim?.refusal === "missing-server")
        return `The dev server on ${row.host} needs to be set up before this preview can open.`;
      if (claim?.refusal === "unreadable") return `Couldn't read the dev server on ${row.host}.`;
      return claim?.grantWaiting === true
        ? `Shows its work at ${mate} dev address once its current step ends.`
        : `Wants to show its work at ${mate} dev address.`;
    }
    // Its agent's own words say why, and what it would take.
    case "parked":
      if (row.agentRefused === true && row.text !== null) return sentence(row.text);
      return row.text === null ? "Stopped." : `Stopped: ${clause(row.text)}`;
    case "cant-start":
      return row.text === null ? "Couldn't start." : `Couldn't start: ${clause(row.text)}`;
    case "conflict":
      return row.paths.length === 0
        ? `Clashes with what's now in ${mate} code.`
        : `Clashes with what's now in ${mate} code, in ${filesWord(row.paths, true)}.`;
    case "check-failed":
      return row.text === null ? "Its checks fail." : `Its checks fail: ${clause(row.text)}`;
    case "stalled":
      // The crew stopping says when ("when the $20 ran out"); anything else says why.
      if (row.text === null) return "Stopped mid-way.";
      return row.text.startsWith("when ")
        ? `Stopped mid-way ${clause(row.text)}`
        : `Stopped mid-way: ${clause(row.text)}`;
    case "review-wait":
      return crew.crewmates.some((candidate) => candidate.kind === "lead")
        ? "Waits for the lead's review."
        : "Waits for its review.";
    case "dependency-gone": {
      const gone = task === undefined ? undefined : crewGoneDependency(task, crew.board.tasks);
      return gone === undefined
        ? "Waits for work that won't go in."
        : `Waits for ${gone.title}, which was dropped.`;
    }
    case "dependency-elsewhere":
      return `Waits for ${row.text ?? "a piece"}, built on another crewmate's copy. It starts in a run in the Draft that holds it.`;
    case "sent-back": {
      const by = task?.review?.by;
      const reviewer =
        by === null
          ? "You"
          : by === undefined ||
              crew.crewmates.find((candidate) => candidate.handle === by)?.kind === "lead"
            ? "The lead"
            : (crew.crewmates.find((candidate) => candidate.handle === by)?.displayName ??
              "Its review");
      return row.text === null || row.text.trim() === ""
        ? `${reviewer} sent it back.`
        : `${reviewer} sent it back: ${clause(row.text)}`;
    }
  }
}

/** What a row lets you press about what it needs. */
export const CREW_ROW_VERBS = {
  rebuildCopy: "Rebuild its copy",
  useCrewCopy: "Use crew copy",
  thawHost: "Thaw it",
  answer: "Answer",
  reply: "Reply",
  finishRun: "Finish",
  stopRun: "Stop",
  review: "Accept",
  reviewWhatItHas: "Review what it has",
  reviewItYourself: "Review it yourself",
  tryIt: "Open its site",
  letIt: "Show it",
  notNow: "Not now",
  leaveRow: "Not now",
  tryAgain: "Try again",
  sendAgain: "Try again",
  readAgain: "Try again",
  carryOn: "Continue",
  dropIt: "Drop it",
  startAfresh: "Start afresh",
  startAnyway: "Start it anyway",
  askTheLead: "Ask the lead",
  askToRework: "Ask it to rework",
  askToFix: "Ask it to fix them",
  askToSortOut: "Ask it to sort it out",
  send: "Send",
} as const;

/** The press that asks the Mate to commit its own edits, so the crew's work can go in. */
export const crewAskToCommitWord = (mateName: string): string => `Ask ${mateName} to commit them`;

/** The line under — the tooltip of — each of a row's presses. */
export function crewRowVerbLine(
  verb: keyof typeof CREW_ROW_VERBS | "askToCommit" | "backToMate",
  mateName: string,
): string {
  const mate = crewPossessive(mateName);
  switch (verb) {
    case "rebuildCopy":
      return "Rebuilds this copy from its saved work. It leaves other copies alone.";
    case "useCrewCopy":
      return "This conversation uses its crew copy.";
    case "thawHost":
      return "Its crew copies thaw and carry on. Only if the redeploy ended.";
    case "answer":
      return "Write your answer right here.";
    case "reply":
      return "Write to the lead right here. It plans again from your words.";
    case "finishRun":
      return "Ends the run as done.";
    case "stopRun":
      return "Ends the run without finishing it.";
    case "review":
      return `See what changed, then add it to ${mate} code.`;
    case "reviewWhatItHas":
      return `See what it has so far, and add it to ${mate} code as it is.`;
    case "reviewItYourself":
      return `See what changed, and add it to ${mate} code yourself.`;
    case "tryIt":
      return `Opens its copy of the app. Nothing is in ${mate} code yet.`;
    case "letIt":
      return `It shows its work at ${mate} dev address.`;
    case "notNow":
      return `${mate} dev address keeps showing ${mate} code.`;
    case "leaveRow":
      return "Takes this row away. Nothing else changes.";
    case "tryAgain":
      return "It starts again.";
    case "sendAgain":
      return "Sends it once more.";
    case "readAgain":
      return "Reads its copy of the code again.";
    case "carryOn":
      return "Carries on where it stopped.";
    case "dropIt":
      return `This piece never goes into ${mate} code.`;
    case "startAfresh":
      return `Its work so far is put aside, and it starts this piece again on ${mate} code as it is now.`;
    case "startAnyway":
      return "It stops waiting for work that was dropped.";
    case "askTheLead":
      return "A message from you asking the lead to check it.";
    case "askToRework":
      return "Sends it the lead's note, and it works on it again.";
    case "askToFix":
      return "One message from you, carrying what failed. It fixes it in its own copy.";
    case "askToSortOut":
      return "One message from you, carrying the clash. It sorts it out in its own copy.";
    case "send":
      return "Sends your answer.";
    case "askToCommit":
      return `${mateName} commits its own edits, so the crew's work can go in.`;
    case "backToMate":
      return `${mate} dev address shows ${mate} code again.`;
  }
}

export function crewPreviewRecovery(host: string, mateName: string) {
  return {
    label: `Ask ${mateName} to set up the dev server`,
    line: `Starts the dev server on ${host} so the crewmate can show its work there.`,
    ask: `Use zerops_dev_server to prepare the development server on ${host}'s main dev port for Crew's Show on dev. Read the project's configuration for the command and port. Tell me whether the server is ready so I can retry the preview.`,
  };
}

/* ------------------------------------------------------------ the lead's plan */

/**
 * The lead's plan block's presses. Its main press is the plan's Accept, the word every other place
 * says it with (the menu's need, the task's card); it also starts or resumes the run the plan needs.
 */
export const CREW_PLAN_VERBS = {
  accept: "Accept",
  change: "Change",
  drop: "Drop the plan",
  leaveOut: "Leave this one out",
} as const;

export const CREW_PLAN_LINES = {
  drop: "Nobody starts on it.",
  change: "When a piece is done, and whether the crew shows work on dev.",
} as const;

/** A planned piece that waits for another: "after Season clock on the server". */
export const crewAfterWord = (title: string): string => `after ${title}`;

/**
 * What Accept lets the crew do, said before the button: where it stops — the run's usage stop, or
 * the last run's, where a plan limits the crew — or, with no run yet, that Accept asks first.
 */
export function crewPlanStartLine(
  options: Pick<CrewRunOptions, "stopAtUsagePercent"> | null,
  meter: CrewMeter,
  plan: string = NEUTRAL_PLAN,
): string {
  if (options === null) return "Accept asks how the crew works before it starts.";
  return crewShowsPlan(meter) && options.stopAtUsagePercent !== null
    ? `Accepting lets the crew work on its own until ${crewPlanLeft(options.stopAtUsagePercent)} of ${plan} is left.`
    : "Accepting lets the crew work on its own.";
}

/* ------------------------------------------------------------ in the Mate's code */

/** A fold that opens: every piece that went in. */
/** _Show all N_; _Show all_ where how many is not known yet (past the engine's bounded board). */
export const crewShowAllWord = (count: number | null): string =>
  count === null ? "Show all" : `Show all ${count}`;

export const CREW_WHAT_CHANGED = "What changed";

/** What became of a piece that went in, after its title, in a list of a crewmate's work. */
export const crewWentInOutcome = (mateName: string): string =>
  `went into ${crewPossessive(mateName)} code`;

/** What became of a piece that closed with nothing of its own to add, after its title. */
export const crewClosedOutcome = (mateName: string): string =>
  `closed with nothing to add to ${crewPossessive(mateName)} code`;

/* ------------------------------------------------------------ a crew: its seats and its slot */

/**
 * A crew as the Crew tab and the Mate's proposal draw it: its name, its seats in the order the work
 * flows, the three values each task holds, and the one main press under them. Every press carries
 * one sentence of what it does, in its tooltip.
 */
export const CREW_WORDS = {
  /** A crew not named yet. */
  unnamed: "New crew",
  /** A change pressed before the crew's files were read, which would write a blank crew. */
  homeReading: "The crew's files are still being read: try again in a moment.",
  seats: { lead: "Leads", writer: "Builds", reader: "Reviews" },
  addSeat: { lead: "Add a lead", writer: "Add a builder", reader: "Add a reviewer" },
  /** A seat nobody holds, where it is not a press: what whoever sits there does. */
  seatDoes: {
    lead: "A lead plans each task and hands out its parts",
    writer: "A builder builds its part in its own copy of the code",
    reader: "A reviewer reads each finished part",
  },
  /** The person's seat in Reviews while no crewmate sits there. */
  you: "You",
  create: "Create crew",
  createTip: "Makes a working copy for each builder. About a minute.",
  /** Create crew's working word, from the press until the crew stands and sets up. */
  creating: "Creating…",
  /** Lead asks before building, off: nobody leads to ask. */
  asksFirstOff: "Add a lead first",
  /** A new crew's Cancel: nothing of it was written. */
  cancel: "Cancel",
  /** A free crew's one press, where its task will stand: it opens the Board's tasks. */
  give: CREW_PROCESS_WORDS.giveTask,
  /** Give it a task, off: a crew nobody leads cannot plan a task. */
  giveOff: "Add a lead first",
  /** Under Give it a task's tasks: the Board's New task, written for this crew and given it. */
  newTask: "New task…",
  /** Its menu where the Board has no task to give and none may be written here. */
  noTask: "No tasks in Backlog",
  /** Starts the crew on the pieces its lead planned. */
  startPlanned: "Start",
  /** A standing crew's builders' copies are being made. */
  settingUp: "Setting up",
  /** The crew's name, edited in place. */
  nameField: "Its name",
  namePlaceholder: "Crew's name",
  edit: "Edit",
  removeCrew: "Remove crew",
  removeCrewOff: "Stop or put back its task first",
  remove: "Remove",
  keepIt: "Keep it",
  /** The press at the Crew tab's head that adds a crew. */
  newCrew: "New crew",
  /** The Crew tab of a Mate with no crew. */
  noCrew: "No crew yet",
  /** Under it: what a crew is for. */
  noCrewLine:
    "For a task too big for one Mate: a lead plans it, builders build its parts, a reviewer reads each one.",
  /** A ghost seat's menu: someone the Mate has no crewmate for yet. */
  newCrewmate: "New crewmate…",
  /** Under a crewmate the Mate proposes that it does not have yet. */
  /**
   * The crew's opt-in setting, on its switch where the crew is edited or made: the lead's plan
   * waits for the person's Accept (`crew.yaml`'s `leadAsksFirst`); off, it starts as planned.
   */
  asksFirst: "Lead asks before building",
  asksFirstTip: "The lead shows you its plan and builds once you accept it",
  /** Beside a crew Take cannot give the task to now, why in a word or two. */
  takeOff: {
    atWork: "At work",
    upNext: "Has a task up next",
    copyFailed: "A copy failed",
    reading: "Reading…",
  },
} as const;

/**
 * A task's card while a crew does it (`crewOnCard`): the presses that start it, what it says while
 * the press is on its way, and the words no face, ring or meter can draw.
 */
export const CREW_TASK_WORDS = {
  /** A crew the Mate proposes for the task: one press makes it and starts the task on it. */
  createAndStart: "Create crew and start",
  /** The same press while another of the Mate's crews works: its crews take turns. */
  createAndStartNext: "Create crew and start next",
  createAndStartTip: "Makes the crew, a working copy for each builder, and starts this task on it",
  createAndStartNextTip: (other: string) =>
    `Makes the crew and a working copy for each builder; this task starts once ${other} is done`,
  /** A crew that stands, offered for the task. */
  startWith: (crew: string) => `Start with ${crew}`,
  startWithTip: (crew: string) => `${crew} takes this task now`,
  /** The same press while it or another of the Mate's crews works: the task waits its turn. */
  startNextWith: (crew: string) => `Start next with ${crew}`,
  startWithNextTip: (crew: string) => `${crew} takes this task after the one it works on`,
  startWithBehindTip: (crew: string, other: string) =>
    `${crew} takes this task once ${other} is done`,
  /** A start on main the crew's last work held back, in a word on its folded row. */
  heldBackWord: "Waits for its last work to ship",
  /** Opens the proposed crew in the Crew tab, where its seats and jobs are changed. */
  editCrew: "Edit crew",
  /** The press taken, before the crew answers. */
  creating: (crew: string) => `Creating ${crew}`,
  starting: (crew: string) => `Starting ${crew}`,
  /** Takes its start off while it waits its turn. */
  dontStart: "Don't start it",
  dontStartTip: "It no longer waits its turn. You can start it again from here.",
  /** Its start waited up next and could not begin when its turn came, for what still holds it. */
  turnCame: (why: string) =>
    `Its turn came, but it couldn't start: ${why.charAt(0).toLowerCase()}${why.slice(1)}`,
  turnCameWord: "Couldn't start at its turn",
  /** A card nobody started, its crew proposed again in a later answer: it settles to its row. */
  proposedAgain: "Proposed again below",
  /** A card nobody started, its Board task put back and taken again since. */
  takenAgain: "Taken again since",
  /** Its start waits up next for another crew's turn, which the Mate names where it can. */
  waitsBehindSeat: (other: string | null) =>
    other === null ? "Waits its turn" : `Waits its turn behind ${other}`,
  /** Edit crew pressed: the proposed crew is changed in the Crew tab, in the presses' place. */
  inCrewTab: "Being edited in the Crew tab",
  /** A crew proposed on a colleague's Mate, to a reader who can't start it. */
  notStarted: "Not started yet",
  /** Edit crew's working word, while the proposed crew is written for the Crew tab. */
  openingTab: "Opening…",
  /** The Mate was asked to clear what holds the start back, and is at it: on the press that asked. */
  mateAtIt: (mateName: string) => `${mateName} is on it`,
  /** Its builders' copies of the code, while they are made: the card's progress. */
  settingUp: "Setting up",
  /** All of them are made at once, so the line names a builder only where there is no other. */
  copyStep: (builder: string, ready: number, total: number) =>
    oneOrMany(
      total,
      `Setting up ${builder}`,
      `Setting up builders · ${String(ready)} of ${String(total)} ready`,
    ),
  planning: "Planning",
  /** A crew nobody builds in: its lead plans and builds nothing, so it is offered no task. */
  noBuilder: "Nobody builds in this crew. Add a builder before it takes a task.",
  /** A crew nobody leads: nobody plans the task or hands out its pieces. */
  noLead: "Nobody leads this crew. Add a lead before it takes a task.",
  /** A Draft no crew starts in: its trees are one repository's. The crew's refusal says it too. */
  draftAcrossRepos: "That Draft has code in several repositories. A crew works in a Draft of one.",
  /** A Mate with neither a dev service nor a dev pool: no builder has a place for its copy. */
  nowhereToBuild: "This Mate has no dev service yet, so a crew has nowhere to build.",
  /** The run stands with nobody at work and nothing asked: its lead's last words, quoted. */
  stoppedShort: (lead: string, words: string) => `${lead}: “${words}”`,
  stoppedShortBare: (lead: string) => `${lead} stopped without finishing the task.`,
  tellField: (lead: string) => `Tell ${lead} what to do`,
  tell: "Send",
  /** A task its crew was removed from, on its ended row. */
  crewRemoved: "Crew removed",
  /** A run that ended with nothing to add, on its ended row. */
  nothingToAdd: "Finished, nothing to add",
  /** The task on its crew's card in the Crew tab: the press that brings the task's card into view. */
  showCard: "Show its card",
  /** Folds the pieces open and closed from the meter. */
  showPieces: "Show the pieces",
  hidePieces: "Hide the pieces",
  /** The groups of a crew's pieces. What goes on now heads them, named only where it is read aloud. */
  piecesNow: "At work",
  piecesNext: "Next",
  piecesIn: "Done",
  /** What a run its person stopped left begun, on the crew's card, and in its line in the bar's list. */
  piecesLeft: "Unfinished",
  leftUnfinished: (count: number) => `${countWords(count, "piece")} unfinished`,
  /** The same on a piece's own row, where the pieces stand in the plan's order. */
  pieceNotAdded: "Not added",
  /** What a crewmate at none of the plan's pieces is at, by their seat: a row of the crew is titled by it. */
  atPlan: "Leading",
  atReview: "Reviewing",
  atChecks: "Checking",
  offPlan: "Outside the plan",
  /** What is folded under a crew's rows, in one line. */
  foldedLater: (count: number) => `Later ${String(count)}`,
  foldedDone: (count: number) => `Done ${String(count)}`,
  foldedNotAdded: (count: number) => `Not added ${String(count)}`,
  /** The panel's folds. */
  used: "Used",
} as const;

/** What a crew made without a name is called: "Crew", and the Mate's next ones "Crew 2", "Crew 3". */
export const crewDefaultName = (count: number): string => oneOrMany(count, "Crew", `Crew ${count}`);

/** Create crew, off: "Add a lead first", "Add a lead and a builder first". */
export const crewCreateOff = (missing: ReadonlyArray<"lead" | "writer">): string =>
  `Add ${listWords(missing.map((kind) => (kind === "lead" ? "a lead" : "a builder")))} first`;

/** Why a crewmate's copy of the code is not there: its red dot says so on hover. */
export const crewSetUpFailed = (reason?: string): string =>
  reason === undefined ? "Set-up failed" : `Set-up failed: ${reason}`;

/**
 * A face in a crew's line-up: its name and its seat, then what its corner says where it says
 * anything: "Theo · Builds", "Ines · Leads · Needs you". The corner's mark is never the only
 * place its state is told.
 */
export const crewSeatTip = (
  name: string,
  seat: string,
  corner: "working" | "asks" | "failed" | null,
  /** A failed copy's cause: the red dot says why on hover. */
  reason?: string,
): string => {
  if (corner === null) return `${name} · ${seat}`;
  const words = {
    working: statusLabel("working"),
    asks: CREW_MINI_NEEDS_WORD,
    failed: crewSetUpFailed(reason),
  };
  return `${name} · ${seat} · ${words[corner]}`;
};

/**
 * A crew that holds a Board task, as the task's row, sheet and folded Up next row say it: "Check at
 * work", "Check · Review Theo's work", "Up next for Docs, after Check", "Up next for Docs".
 */
export function crewOnTaskWords(
  on:
    | { readonly kind: "works"; readonly crew: string; readonly need: string | null }
    | { readonly kind: "up-next"; readonly crew: string; readonly after: string | null },
): string {
  if (on.kind === "works")
    return on.need === null ? `${on.crew} at work` : `${on.crew} · ${on.need}`;
  return on.after === null
    ? `${CREW_WORDS_UP_NEXT} for ${on.crew}`
    : `${CREW_WORDS_UP_NEXT} for ${on.crew}, after ${on.after}`;
}

const CREW_WORDS_UP_NEXT = "Up next";

/** Names as a sentence lists them: "Ines", "Ines and Theo", "Ines, Theo and 2 others". */
export const crewNamesWords = listSome;

/**
 * Remove crew's question, asked on the crew's line beside Remove and Keep it: with the crewmates
 * no other crew seats, who go from the Mate with it (`crewmatesOnlyHere`).
 */
export function crewRemoveAsk(
  leaving: ReadonlyArray<string>,
  /** The work not landed that goes with it (`crewWorkDroppedWithCrew`). */
  drops: ReadonlyArray<{
    readonly kind: "piece" | "copy";
    readonly name: string;
    readonly unread?: true;
  }> = [],
): string {
  const who =
    leaving.length === 0
      ? ""
      : ` ${crewNamesWords(leaving)} ${oneOrMany(leaving.length, "goes", "go")} with it.`;
  const words = (some: typeof drops) =>
    some.map((drop) =>
      drop.kind === "piece" ? crewTaskName(drop.name) : `${crewPossessive(drop.name)} copy`,
    );
  const work = words(drops.filter((drop) => drop.unread !== true));
  const unread = words(drops.filter((drop) => drop.unread === true));
  const lost =
    work.length === 0
      ? ""
      : ` ${listWords(work)}, not landed, ${oneOrMany(work.length, "is", "are")} dropped too.`;
  const unknown =
    unread.length === 0
      ? ""
      : ` ${listWords(unread)} can't be read and ${oneOrMany(unread.length, "is", "are")} dropped too.`;
  return `Remove this crew?${who}${lost}${unknown}`;
}

/** The remove mark on a face while its crew is edited: "Remove Theo from the crew". */
export const crewSeatRemoveTip = (name: string): string => `Remove ${name} from the crew`;

/** A standing crew offered for a task, its quiet other answer: the Mate alone, "Opal alone". */
export const crewAloneWord = (mateName: string): string => `${mateName} alone`;

/** What the Mate is asked when a builder's copy could not be made. */
export const crewFixCopyAsk = (name: string, reason: string | null): string =>
  `${crewPossessive(name)} copy of the code could not be set up${reason === null ? "." : `: ${reason}`} Fix the crew's set-up so it can be made, then make it again.`;

/**
 * The ask to the Mate where a start is refused because a builder's dev service is not on main: the
 * Mate's own refusal words, which name the dev service and where it stands, and what to do.
 */
export const crewLandingAsk = (refusal: string): string =>
  `The crew can't start: ${clause(refusal)} Put it back on main so the crew can work there.`;

/**
 * The Mate's refusal of a start while a builder's dev service is not on main, as a sentence: it
 * leads with the dev service's own name, never capitalised.
 */
export const crewLandingRefusal = (refusal: string): string => clause(refusal);

/** The same under *Give it a task*, where nothing else says yet what the refusal is of. */
export const crewGiveHeld = (refusal: string): string =>
  `The crew can't start yet: ${clause(refusal)}`;

/** Its press, beside the refusal under Give it a task. */
export const crewLandingAskPress = (mateName: string): string => `Ask ${mateName} to move it`;

/**
 * The ask to the Mate where a start on main is refused because a builder's copy holds the crew's
 * last work, which no Draft has yet: the Mate ships it from the conversation, and nothing is lost.
 */
export const crewShipAsk = (refusal: string): string =>
  `The crew can't start on main: ${clause(refusal)} Ship the crew's last work into a Draft from this conversation, then tell me so I can start the crew again.`;

/** That ask's press, and what it does. */
export const crewShipAskPress = (mateName: string) => ({
  label: `Ask ${mateName} to ship it`,
  line: `${mateName} puts the crew's last work into a Draft, so the crew can start on the merged code.`,
});

/** A crew as a crewmate's page names it: by its name, or "the crew" while a new one has none. */
const crewNamed = (crewName: string | null): string => crewName ?? "the crew";

/**
 * The crewmate's page: its head, its two pickers, its job and seat, and a new one's foot. Its
 * crew's name is `null` while a new crew has none yet.
 */
export const CREWMATE_WORDS = {
  back: (crewName: string | null): string => crewName ?? CREW_WORDS.unnamed,
  backTip: "Back to the crew",
  menu: "The crewmate's menu",
  /** The face's press, and the name's. */
  changeFace: "Change face",
  rename: "Rename",
  openConversation: "Open conversation",
  /** In Open conversation's place until it has one. */
  noConversation: "No conversation yet",
  clear: "Clear its conversation",
  removeFrom: (crewName: string | null): string => `Remove from ${crewNamed(crewName)}`,
  seat: "Seat",
  /** Leads' own label while another crewmate leads. */
  seatTaken: "Lead taken",
  /** Who took it, sooner on its label: "Ines leads this crew". */
  leadTaken: (name: string): string => `${name} leads this crew`,
  /** "Job in Guestbook crew"; in a crew with no name yet, "Job". */
  jobIn: (crewName: string | null): string => (crewName === null ? "Job" : `Job in ${crewName}`),
  /** The job's placeholder: "What Theo does in Guestbook crew."; nameless yet, "What it does …". */
  jobPlaceholder: (name: string | null, crewName: string | null): string =>
    `What ${name ?? "it"} does in ${crewNamed(crewName)}.`,
  /** Someone new before its name is typed, where a name must stand. */
  unnamed: "New crewmate",
  worksIn: "Works in",
  worksInTip: "Where in the project it may work",
  anywhere: "Anywhere",
  name: "Its name",
  persona: "Persona",
  noPersona: "No persona",
  personaNone: "None",
  personaNoneLine: "It works its own way.",
  writeOwn: "Write your own…",
  add: (crewName: string | null): string => `Add to ${crewNamed(crewName)}`,
} as const;

/**
 * Each kind of crewmate's role, as every surface a person reads names it: the lead, and what the
 * others do. The kinds' own names (`writer`, `reader`) are the code's, never said.
 */
export const CREW_KIND_WORDS = {
  lead: "Lead",
  writer: "Builds",
  reader: "Reviews",
} as const;

/**
 * What a roster row says beside a crewmate's name: *Lead* for the lead not named so, and what
 * another does where its job's sentence doesn't open with it — said once (run 2: the roster said
 * nobody was the lead).
 */
export function crewRoleTag(
  kind: keyof typeof CREW_KIND_WORDS,
  name: string,
  jobSentence: string,
): string | null {
  if (kind === "lead") return name.trim().toLowerCase() === "lead" ? null : CREW_KIND_WORDS.lead;
  const word = CREW_KIND_WORDS[kind];
  return jobSentence.trimStart().startsWith(word) ? null : word;
}

/* ------------------------------------------------------------ the goal, a job */

export const CREW_VIEW_WORDS = {
  save: "Save",
  cancel: "Cancel",
} as const;

export const CREW_JOB_WORDS = {
  job: "Its job",
  jobLine: "What it's responsible for. It reads this before every piece.",
  saveLine:
    "It picks up its new job with its next message, in a fresh conversation. Its work stays.",
} as const;

/**
 * Who a crewmate is, by its role, under its name in its job and its empty conversation: "Fen's
 * lead", "Builds in Fen's crew", "Reviews in Fen's crew".
 */
export const crewRoleWord = (mateName: string, kind: Crewmate["kind"]): string =>
  kind === "lead"
    ? `${crewPossessive(mateName)} lead`
    : `${CREW_KIND_WORDS[kind]} in ${crewPossessive(mateName)} crew`;

/* ------------------------------------------------------------ confirms, asks */

/**
 * A crewmate's removal from its crew, asked first; `last` where no other crew seats it, so it goes
 * from the Mate.
 */
const crewRemoveConfirm = (name: string, last: boolean): string =>
  last ? `Remove ${name} for good? ${name} is in no other crew.` : `Remove ${name} from the crew?`;

/** Work of a crewmate's copy that no landing took in, as a removal's question names it. */
const crewWorkNotIn = (mateName: string): string =>
  `work that isn't in ${crewPossessive(mateName)} code`;

/**
 * What taking a crewmate off asks first, from its page or from the mark on its crew's card; `null`
 * where the mark takes it off at once: nothing of it goes, since another crew still seats it.
 */
export const crewRemoveQuestion = (input: {
  readonly name: string;
  /** Its work not finished, which goes with it. */
  readonly work: ReadonlyArray<string>;
  /** Its copy holds commits not landed, which go too: named beside its pieces, never as theirs. */
  readonly unlanded: boolean;
  readonly mateName: string;
  /** No other crew seats it, so its name, face and persona go from the Mate. */
  readonly last: boolean;
  readonly from: "page" | "card";
}): string | null => {
  const goes = [
    ...input.work.map(crewTaskName),
    ...(input.unlanded ? [crewWorkNotIn(input.mateName)] : []),
  ];
  if (goes.length > 0)
    return `${sentence(`${listWords(goes)} ${oneOrMany(goes.length, "goes", "go")} with ${input.name}`)} ${crewRemoveConfirm(input.name, input.last)}`;
  return input.last || input.from === "page" ? crewRemoveConfirm(input.name, input.last) : null;
};

/**
 * What a removal deletes with the copies of the code that hold it, asked before anything goes: the
 * files saved nowhere else, or that nobody could read them (`null`). Where the question itself is too
 * short for every name of every copy, its description lists them all: a yes covers each. `leaves`: who
 * is removed.
 */
export function crewRemoveHeldConfirm(
  copies: ReadonlyArray<{
    readonly name: string;
    readonly files: ReadonlyArray<string> | null;
    readonly unlanded?: true;
  }>,
  leaves: string,
  mateName: string,
): { readonly title: string; readonly description?: string } {
  const theirs = crewWorkNotIn(mateName);
  const named = copies.flatMap(({ name, files, unlanded }) =>
    files === null ? [] : [{ whose: crewPossessive(name), files, unlanded }],
  );
  const many = named.reduce((sum, { files }) => sum + files.length, 0) > 3;
  // Several copies' names together would fill the screen: the question says whose, the list what.
  const together = many && named.length > 1;
  const held = [
    ...(together
      ? [`${listWords(named.map(({ whose }) => whose))} copies hold work saved nowhere else.`]
      : named.map(
          ({ whose, files, unlanded }) =>
            `${whose} copy holds ${listSome(files)}, saved nowhere else${
              unlanded === true ? `, and ${theirs}` : ""
            }.`,
        )),
    ...copies
      .filter(({ files }) => files === null)
      .map(
        ({ name, unlanded }) =>
          `${crewPossessive(name)} copy of the code can't be read, so what it holds isn't known${
            unlanded === true ? `, and it has ${theirs}` : ""
          }.`,
      ),
  ];
  const lists = named.map(({ whose, files, unlanded }) =>
    [
      ...(together ? [`${whose} copy:`] : []),
      ...files,
      ...(together && unlanded === true ? [theirs] : []),
    ].join("\n"),
  );
  const things = copies.reduce(
    (sum, { files, unlanded }) => sum + (files?.length ?? 1) + (unlanded === true ? 1 : 0),
    0,
  );
  return {
    title: `${held.join(" ")} Drop ${oneOrMany(things, "it", "them")} and remove ${leaves}?`,
    ...(many ? { description: lists.join("\n\n") } : {}),
  };
}

export const crewRemoveUnlandedConfirm = (name: string, mateName: string): string =>
  `Some of ${crewPossessive(name)} work isn't in ${crewPossessive(mateName)} code. Drop it and remove ${name}?`;

/** The ask dialog's "what" line for shipping the crew's work. */

/* ------------------------------------------------------------ refusals */

const REFUSALS: Readonly<Record<CrewRefusalReason, string>> = {
  unavailable: "Crew mode is off in this Mate",
  "no-crew": "No crew is set up yet",
  "invalid-definition": "The crew's setup has a mistake",
  "copy-refused": "A crewmate who builds could not get its copy",
  "handle-taken": "That name is taken",
  "no-free-disk": "The service has no free disk for another copy of the code",
  "database-undeclared":
    "A crewmate who builds works on a service with a database and doesn't say whether it shares it",
  "no-mention": "Pick who it's for, or add a lead to split the work",
  "unknown-crewmate": "There is no such crewmate on the crew",
  "unknown-task": "That piece is gone",
  "wrong-state": "That can't be done right now",
  "off-main": "A dev service the crew builds on isn't on main",
  "not-allowed": "You can't start this crewmate's turn",
  "unlanded-commits": "Some of its work isn't in your Mate's code yet",
  "login-needs-fresh": "A different login needs a fresh conversation",
  io: "The crew's setup could not be read or saved",
};

/** The engine's words name "your Mate" and "your tree"; a surface that knows the Mate says its name. */
/** A builder whose copy holds work no Draft has, which its Mate lands or discards before the start. */
export const crewCopyWithMate = (mateName: string): string => `Its copy waits on ${mateName}`;

/** A start held back by work an earlier task left on a builder's copy, which the Mate clears first. */
export const crewStartWithMate = (mateName: string): string =>
  `${mateName} is clearing earlier work first`;

export const crewNamingTheMate = (words: string, mateName: string): string =>
  words
    .replace(/\byour tree\b/gu, `${crewPossessive(mateName)} code`)
    .replace(/\byour Mate\b/gu, mateName);

/**
 * A refused command or files request as one sentence: the engine's detail,
 * which names the specifics ("no dev server runs on appdev; start it first"),
 * said as a sentence of its own — capitalised, ended — and the reason's own
 * sentence when there is none. A mistake in the crew's setup says so first.
 * Never the reason's code.
 */
export function crewRefusalSentence(reason: CrewRefusalReason, detail: string | null): string {
  const said = detail?.trim() ?? "";
  // An unknown crewmate's detail is only its handle: plumbing, never the person's words.
  if (said === "" || reason === "unknown-crewmate") return `${REFUSALS[reason]}.`;
  if (reason === "copy-refused") return said;
  if (reason === "invalid-definition") return `${REFUSALS[reason]}: ${sentence(said)}`;
  return sentence(said);
}

/** What one crewmate's saved setup changed, or what its start was not ready in. */
const NOT_TAKEN_ABOUT: Readonly<
  Record<CrewRefusalAbout["what"], ((crewmate: string) => string) | null>
> = {
  login: (crewmate) => `${crewPossessive(crewmate)} login changed since the crew was set up`,
  kind: (crewmate) => `${crewPossessive(crewmate)} role changed since the crew was set up`,
  service: (crewmate) => `${crewPossessive(crewmate)} service changed since the crew was set up`,
  "at-work": () => "it was already on other work",
  copies: () => "its builders' copies of the code weren't ready",
  "draft-closed": () => "the Draft it was given is no longer open",
  "draft-repositories": () => "the Draft it was given spans several repositories",
  "drafts-unread": () => "its open Drafts couldn't be read",
  unknown: null,
};

const NOT_TAKEN: Readonly<Record<CrewTakeRefused["reason"], string>> = {
  unavailable: "crews are off in this Mate",
  "no-crew": "it is no longer set up",
  "invalid-definition": "its setup has a mistake",
  "copy-refused": "a builder couldn't get a copy of the code",
  "handle-taken": "two of its crewmates share a name",
  "no-free-disk": "its service has no free disk for another copy of the code",
  "database-undeclared": "its setup doesn't say whether a builder may share the service's database",
  "no-mention": "it has no lead to split the work",
  "unknown-crewmate": "a crewmate it needs is gone",
  "unknown-task": "the piece it was given is gone",
  "wrong-state": "it couldn't start",
  "off-main": "a dev service it builds on isn't on main",
  "not-allowed": "a login it runs on isn't shared with who gave it this task",
  "unlanded-commits": "earlier work of its builders isn't in your Mate's code yet",
  "login-needs-fresh": "a crewmate's setup changed since the crew was set up",
  io: "its setup couldn't be read or saved",
  unknown: "it couldn't start",
};

/**
 * A task's card where the crew its Take named did not take it: which crew, the one thing that
 * stopped it, and who does it instead.
 */
export function crewNotTakenLine(
  { crew, reason, about }: CrewTakeRefused,
  mateName: string,
): string {
  const why =
    NOT_TAKEN_ABOUT[about?.what ?? "unknown"]?.(about?.crewmate ?? "A crewmate") ??
    NOT_TAKEN[reason];
  return `${crew ?? "The crew"} didn't take this: ${crewNamingTheMate(why, mateName)}. ${mateName} does it alone.`;
}

/* ------------------------------------------------------------ drafts for the Mate */

/** *Continue* on a piece that stopped mid-way: one turn as you, in its crewmate's chat. */
export const CREW_CARRY_ON_MESSAGE = "Carry on with your piece.";

/** *Ask the lead*: one turn of the lead's, as you. */
export const crewAskLeadToReviewMessage = (taskNumber: number): string =>
  `Review piece ${taskNumber} and answer with crew_review.`;

/** *Ask it to rework*: one turn as you, carrying the review's note. */
export const crewReworkMessage = (taskNumber: number, note: string | null): string =>
  note === null || note.trim() === ""
    ? `Rework piece ${taskNumber} after its review.`
    : `Rework piece ${taskNumber} after its review: ${note}`;

/** *Ask Fen to commit them*: a local commit that pushes nothing, so the crew's work can go in. */
export function crewCommitEditAsk(paths: ReadonlyArray<string>): string {
  return oneOrMany(
    paths.length,
    `Commit my edit to ${listWords(paths)} locally, without pushing: the crew's work waits to go into your code.`,
    `Commit my edits to ${listWords(paths)} locally, without pushing: the crew's work waits to go into your code.`,
  );
}

export const crewAskUnavailable = (mateName: string): string =>
  `${mateName} has no conversation ready to take this request.`;

export const crewAskRefused = (mateName: string): string =>
  `${mateName} could not start this request.`;

/* ------------------------------------------------------------ a crewmate's chat */

/** A crewmate chat's composer. */
export const crewMessagePlaceholder = (name: string): string => `Message ${name}…`;

/**
 * A crewmate's empty conversation: its job under its name, written there in
 * place — _Edit_, or _Write its job_ while it has none, its field asking what
 * the job view's does — and the work it finished, each piece by its title and
 * what became of it, as its chat's seam says it (`crewWentInOutcome`,
 * `crewClosedOutcome`).
 */
export const CREWMATE_EMPTY_WORDS = {
  edit: "Edit",
  editJob: "Edit its job",
  writeJob: "Write its job",
  jobField: CREW_JOB_WORDS.job,
  jobPlaceholder: CREW_JOB_WORDS.jobLine,
  work: "Its work",
} as const;

const FRESH_NEXT = "Your next message starts a fresh conversation.";

/**
 * What a changed job or goal does to a crewmate's conversation the person wrote in (the probe-22
 * fallback: a resumed session keeps the prompt it began with): their next message starts afresh.
 * `null` while nothing changed.
 */
export function crewPendingNotice(pending: {
  readonly brief: number | null;
  readonly job: number | null;
}): string | null {
  const { brief, job } = pending;
  if (job !== null && brief !== null) return `Its job and the crew's goal changed. ${FRESH_NEXT}`;
  if (job !== null) return `Its job changed. ${FRESH_NEXT}`;
  return brief === null ? null : `The crew's goal changed. ${FRESH_NEXT}`;
}

/** An earlier conversation with a crewmate: where it goes on. */
export const crewEarlierStintNotice = (name: string): string =>
  `An earlier conversation with ${name} — it goes on in a newer one.`;

/**
 * A crew seam's line on the engine, where the record gives the seam but no words of its own: work
 * that went in, work that closed, a save by when it applies (`CrewApplyChoice`).
 */
export function crewSeamWords(
  seam:
    | { readonly seam: "landed"; readonly number: number; readonly commit: string }
    | { readonly seam: "closed"; readonly number: number }
    | { readonly seam: "saved"; readonly apply: "nextTurn" | "now" | "fresh" }
    | { readonly seam: "stint" | "swept" },
): string {
  switch (seam.seam) {
    case "landed":
      return `Its piece landed as ${seam.commit.slice(0, 7)}`;
    case "closed":
      return "Its piece closed — nothing to land";
    case "saved":
      return seam.apply === "nextTurn"
        ? "Its setup changed — from its next message"
        : seam.apply === "now"
          ? "Its setup changed — from now on"
          : "Its setup changed — its next message starts afresh";
    case "stint":
      return CREW_NEW_STINT_WORD;
    case "swept":
      return "Its unsaved work was kept";
  }
}

/**
 * A save's seam as a conversation's line says it: what changed. The engine's words go on to when
 * it took hold ("— from its next message"); in the conversation the line's own place says that.
 */
export const crewSavedLine = (words: string): string => words.split(" — ")[0] ?? words;

/**
 * *Start fresh*'s line, naming who pressed it: `"you"` for the person looking, a colleague by
 * name, `null` when the record or the member list does not say.
 */
export const crewClearedWord = (who: "you" | string | null): string =>
  `${who === null ? "Its conversation was cleared" : `${who === "you" ? "You" : who} cleared its conversation`} — it keeps its job and its work`;

/**
 * Why a crewmate's one conversation started a new session, as the line in it says (engine
 * `session-rotated`, `CREW_SESSION_REASONS`): the conversation goes on, so the line says what
 * changed and what it keeps — never a link to another.
 */
export function crewSessionWord(reason: string | undefined): string {
  switch (reason) {
    case "cleared":
      return crewClearedWord(null);
    case "context":
      return "It started afresh: its conversation grew too long — it carries on from memory";
    case "job":
      return "Its job changed — it started afresh";
    case "login":
      return "It runs on a different login now";
    case "budget":
      return "Its budget changed — it carries on";
    case "task":
      return "It started afresh for unrelated work";
    case "chief":
      return "Your organization's Chief changed — it carries on";
    default:
      // A reason this build has no words for (`unknown`), or a restart imported from a crewmate's
      // earlier conversations: what happened, plainly, since a bare "It started afresh" said too
      // little to tell.
      return "It started a new session — the conversation carries on";
  }
}

/** A conversation that began without a reason of its own, and the link to the one before it. */
export const CREW_NEW_STINT_WORD = "New conversation";
export const CREW_PREVIOUS_STINT_LINK = "previous conversation";

/**
 * What the crew told an agent, as whoever reads its conversation is told it. The words the agent
 * got are orders to it ("end your turn", "run exactly this command") and are never shown.
 */
export const CREW_TOLD_WORDS = {
  /** Whose words they are where no crewmate wrote them. */
  crew: "The crew",
  /** A piece the board no longer names. */
  work: "Its work",
  /** Over the crew's new task in its lead's chat: the task the lead plans, not a piece of a plan. */
  goal: "The crew's new task",
  doneWhen: "Done when",
  /** Inside a run, on the words' own line. */
  wrote: "wrote",
  finished: "finished it",
  /** After who sent it, or alone where a person did. */
  sentItBack: "sent it back",
  sentBack: "Sent back",
  /** Over a person's answer to what the crewmate asked. */
  answered: "Answered",
  accepted: (by: string | null) => (by === null ? "Accepted" : `${by} accepted it`),
  took: (mateName: string) => `Took in ${crewPossessive(mateName)} newest code`,
  tookNothing: (mateName: string) => `Nothing new in ${crewPossessive(mateName)} code`,
  goesOn: "Asked to go on",
  /** Over what a person wrote that goes with it. */
  along: "With a message",
  report: "Asked for a report",
  app: (reviewer: string) => `Asked to run the app for ${crewPossessive(reviewer)} review`,
  show: (host: string) => `Asked to show the work on ${host}`,
  giveBack: (host: string) => `Asked to give ${host} back`,
  checkFailed: "The check failed",
  clashes: (mateName: string) => `Clashes with ${crewPossessive(mateName)} newest code`,
  stopped: (name: string) => `${crewPossessive(name)} piece stopped`,
  describe: "Asked to describe the Draft",
  draft: "Asked to open a Draft",
} as const;

/* ------------------------------------------------------------ the left menu's line */

/**
 * The crew's one line under its Mate in the left menu says its most urgent
 * fact. Something of a crewmate broken: "Bo's checks fail", "Bo's copy is
 * missing".
 */
export function crewLineBrokenWord(name: string, kind: string): string {
  return kind === "copy-missing"
    ? `${crewPossessive(name)} copy is missing`
    : `${crewPossessive(name)} checks fail`;
}

/** …or one crewmate's question for you: "Bo asks you something". */
export function crewLineAsksWord(name: string): string {
  return `${name} asks you something`;
}

/**
 * …or who needs you, the lead first — "Bo needs you", "Bo and Cy need
 * you", "Bo and 2 others need you".
 */
export function crewLineNeedsWord(names: ReadonlyArray<string>): string {
  const [first, second, ...rest] = names;
  if (second === undefined) return `${first ?? "The crew"} needs you`;
  if (rest.length === 0) return `${first} and ${second} need you`;
  return `${first} and ${String(names.length - 1)} others need you`;
}

/**
 * …or whose finished pieces wait for your review: "Game systems' piece
 * waits for your review", "4 pieces wait for your review".
 */
export function crewLineReadyWord(names: ReadonlyArray<string>): string {
  const [only, second] = names;
  if (only !== undefined && second === undefined)
    return `${crewPossessive(only)} piece waits for your review`;
  return `${String(names.length)} pieces wait for your review`;
}

/* ------------------------------------------------------------ the crew in the menu */

/** A crewmate the crew's waiting list names, when its chat itself asks nothing. */
export const CREW_MINI_NEEDS_WORD = "Needs you";

/**
 * The whole crew in words, for its Mate's row's accessible name: "Crew: Ada working, Bo needs
 * you, Cy" — every crewmate, the ones folded into "+N" too.
 */
/**
 * A Mate's crews as its one mark says them to a reader who cannot see it, the pill and the menu's
 * row alike: "Opal's crews: Lena needs you, Theo working, Mira".
 */
export function crewsSaid(
  mateName: string,
  crewmates: ReadonlyArray<{ readonly name: string; readonly state: string }>,
): string {
  const word: Readonly<Record<string, string>> = { working: " working", asks: " needs you" };
  return `${mateName}'s crews: ${crewmates.map((mate) => `${mate.name}${word[mate.state] ?? ""}`).join(", ")}`;
}

/** The crewmates that run on a login or an agent's instance, by name, and its lead among them. */
export interface CrewRunsOn {
  /** Who runs on it, by name: the Mate itself first where it does, then its crewmates. */
  readonly names: ReadonlyArray<string>;
  /** The lead's name when the lead is one of them. */
  readonly lead: string | null;
}

/** Who runs on a login, by name, the lead said as the lead. */
export function crewLoginRunsWord(names: ReadonlyArray<string>, lead: string | null): string {
  return `Runs: ${names
    .map((name) => (name === lead && name.toLowerCase() !== "lead" ? `${name} (lead)` : name))
    .join(", ")}`;
}

/** An agent row's line, then who runs on it, the Mate and its crewmates: every agent row alike. */
export function crewRunsLine(
  line: string | undefined,
  runs: CrewRunsOn | undefined,
): string | undefined {
  const runsOn =
    runs === undefined || runs.names.length === 0
      ? undefined
      : crewLoginRunsWord(runs.names, runs.lead);
  return [line, runsOn].filter(Boolean).join(" · ") || undefined;
}

/* ------------------------------------------------------------ the conversation's line */

/**
 * What each kind of crewmate does, as a clause after its role: the lead
 * plans and reviews, one that builds works in its own copy of the Mate's code
 * (the job view's _Builds_), one that reviews changes nothing (its _Reviews_).
 */
export function crewmateDoesWords(kind: Crewmate["kind"], mateName: string): string {
  switch (kind) {
    case "lead":
      return "plans and reviews the crew's work";
    case "writer":
      return `works in its own copy of ${crewPossessive(mateName)} code`;
    case "reader":
      return "changes nothing";
  }
}

/**
 * Whose a crewmate is and what it does, the one line under its name in its
 * empty conversation, after its Mate's small face: "Fen's lead · plans and
 * reviews the crew's work", "Builds in Fen's crew · works in its own copy of
 * Fen's code", and for a builder pinned to one part, "Fen's builder · storefront".
 */
export function crewmateWhoseLine(
  kind: Crewmate["kind"],
  mateName: string,
  part?: string | undefined,
): string {
  // A builder pinned to one part is that part's: "Lark's builder · storefront".
  if (kind === "writer" && part !== undefined)
    return `${crewPossessive(mateName)} builder · ${part}`;
  return `${crewRoleWord(mateName, kind)} · ${crewmateDoesWords(kind, mateName)}`;
}

/** A line's markdown lead-in: a heading's hashes, a list's bullet or number. */
const MARKDOWN_LEAD = /^\s*(?:#{1,6}\s+|[-*+]\s+|\d+[.)]\s+)/u;

/** How a job is written to its crewmate: "You own Game Rules: …". */
const YOU_OWN = "You own ";

/**
 * A job's other second-person openings, as the person's line says them: the
 * crewmate is the one the line is about, so "you" becomes its verb.
 */
const SECOND_PERSON_OPENINGS: ReadonlyArray<readonly [string, string]> = [
  ["You lead ", "Leads "],
  ["You build ", "Builds "],
  ["You review ", "Reviews "],
];

/**
 * A job's words to its crewmate, as the person's line: "You own Game Rules:
 * turns and scoring" or "You own Game Rules — turns and scoring" is "Turns and
 * scoring"; "You own the rules engine: …" is "The rules engine: …"; "You lead
 * the Mossgate crew: …" is "Leads the Mossgate crew: …", and so "You build" and
 * "You review"; anything else, as it is. Its name is matched as written,
 * never as a pattern, and in any case; a line that would be left empty stays
 * whole.
 */
function personsLine(plain: string, name: string): string {
  const opening = SECOND_PERSON_OPENINGS.find(([you]) => plain.startsWith(you));
  if (opening !== undefined) {
    const rest = plain.slice(opening[0].length).trimStart();
    return rest.length === 0 ? plain : `${opening[1]}${rest}`;
  }
  if (!plain.startsWith(YOU_OWN)) return plain;
  const owned = plain.slice(YOU_OWN.length);
  const lead = [`${name}:`, `${name} —`].find((prefix) =>
    owned.toLowerCase().startsWith(prefix.toLowerCase()),
  );
  const rest = (lead === undefined ? owned : owned.slice(lead.length)).trimStart();
  return rest.length === 0 ? plain : `${rest.charAt(0).toUpperCase()}${rest.slice(1)}`;
}

/**
 * A job's first line in plain words and the person's: what its crewmate's
 * empty conversation says under _Its job_. Markdown's marks go — a heading's
 * hashes, a list's bullet, a quote's marker, emphasis, code ticks, a link's
 * address — and the words the job says to its crewmate become the person's
 * line (`personsLine`). Its first sentence always stays; a later one stays
 * only while it speaks about the crewmate, never to it: "You read, plan and
 * review; you never change files." is the crewmate's instruction, not the
 * person's line.
 */
export function crewJobLine(jobFirstLine: string, name: string): string {
  const [first = "", ...rest] = jobSentences(personsLine(plainJobLine(jobFirstLine), name));
  return [first, ...rest.filter((sentence) => !SPEAKS_TO_IT.test(sentence))].join(" ");
}

/** A later sentence that addresses the crewmate rather than describing it. */
const SPEAKS_TO_IT = /\byou(?:r|rs|rself)?\b/iu;

/** A line's sentences: each ends at a full stop, question or exclamation mark a space or the end follows. */
function jobSentences(line: string): ReadonlyArray<string> {
  return line.split(/(?<=[.!?])\s+/u).filter((sentence) => sentence.length > 0);
}

/** A job line without markdown's marks, its quote read as a Mate's message reads one (`quoteWords`). */
function plainJobLine(jobFirstLine: string): string {
  return quoteWords(jobFirstLine)
    .replace(MARKDOWN_LEAD, "")
    .replace(/\[([^\]]*)\]\([^)]*\)/gu, "$1")
    .replace(/`([^`]*)`/gu, "$1")
    .replace(/\*\*([^*]+)\*\*/gu, "$1")
    .replace(/__([^_]+)__/gu, "$1")
    .replace(/(^|[^\w*])\*([^*\s][^*]*)\*(?!\w)/gu, "$1$2")
    .replace(/(^|[^\w])_([^_\s][^_]*)_(?!\w)/gu, "$1$2")
    .trim();
}

/**
 * The first sentence of a job, in plain words and the person's
 * (`crewJobLine`): what a crewmate's row says while it is on nothing, its
 * face says on hover and its menu says at the top. The sentence ends at its
 * first full stop, question or exclamation mark that a space or the line's
 * end follows, so `index.ts` or `v1.2` never ends it; a line with none is
 * whole.
 */
export function crewJobSentence(jobFirstLine: string, name: string): string {
  const line = crewJobLine(jobFirstLine, name);
  const end = /[.!?](?=\s|$)/u.exec(line);
  return end === null ? line : line.slice(0, end.index + 1);
}

/** A finished piece's result row, beside *Review*: its work tried before it goes in. */
export const CREW_TRY_IT_WORD = "Try it";

/** A crewmate's app that could not start, in its start's own words: "Theo's app couldn't start: port 3001 is busy." */
export const crewAppFailedWords = (name: string, failure: string): string =>
  `${crewPossessive(name)} app couldn't start: ${clause(failure)}`;

/**
 * A builder's last Show on dev that did not serve its copy, beside it wherever it stands (its run's
 * card, its piece's sheet, its page) and as *Try it*'s answer: "Theo's copy didn't start on appdev:
 * port 3000 is busy." `null` where none stands; the Mate drops it at the builder's next ask.
 */
export function crewShowFailedWords(crewmate: {
  readonly displayName: string;
  readonly showFailure?: { readonly host: string; readonly reason: string } | undefined;
}): string | null {
  const failure = crewmate.showFailure;
  return failure === undefined
    ? null
    : `${crewPossessive(crewmate.displayName)} copy didn't start on ${failure.host}: ${clause(failure.reason)}`;
}

/** Why *Try it* is off, beside it, in the person's words. */
export function crewTryOffWords(why: "no-address" | "dev-taken" | "working", name: string): string {
  switch (why) {
    case "no-address":
      return `${crewPossessive(name)} work can't be opened now`;
    case "dev-taken":
      return "Dev isn't available now";
    case "working":
      return `${name} is working on it`;
  }
}

/**
 * Why a press waiting on a crewmate's work ended without opening it: dev could not take its copy
 * (`missing-server`, `unreadable`), or its start ended and said nothing.
 */
export function crewTryEndedWords(
  why: "missing-server" | "unreadable" | "ended",
  name: string,
  host = "dev",
): string {
  switch (why) {
    case "missing-server":
      return `The dev server on ${host} needs to be set up before ${name}'s work can open there.`;
    case "unreadable":
      return `Couldn't read the dev server on ${host}.`;
    case "ended":
      return `${crewPossessive(name)} work stopped before it could open. Try it again.`;
  }
}

/** A refused press of a crewmate's menu, as its toast is titled. */
export function crewMenuFailureWord(press: "try" | "stop" | "clear", name: string): string {
  switch (press) {
    case "try":
      return `Couldn't open ${name}'s work`;
    case "stop":
      return `Couldn't stop ${name}'s app`;
    case "clear":
      return `Couldn't clear ${name}'s conversation`;
  }
}

/** What a crewmate runs on (PRD §2.3 *Runs on*), its login's defaults left out. */
export function crewRunsOnWord(runsOn: {
  readonly login: string;
  readonly model: string | null;
  readonly effort: string | null;
}): string {
  return `Runs on ${crewRunsOnLine(runsOn)}`;
}

/** What a crewmate runs on under its job, beside its agent's mark: "Claude Code · Opus 5.5 · High". */
export function crewRunsOnLine(runsOn: {
  readonly login: string;
  readonly model: string | null;
  readonly effort: string | null;
}): string {
  return [runsOn.login, runsOn.model, runsOn.effort].filter((part) => part !== null).join(" · ");
}

/**
 * What a proposed crewmate runs on, under its name in the line-up: its model and effort ("Opus 5.5
 * High"), its login where it keeps the login's default model.
 */
export function crewRunsOnNote(runsOn: {
  readonly login: string;
  readonly model: string | null;
  readonly effort: string | null;
}): string {
  return [runsOn.model ?? runsOn.login, runsOn.effort].filter((part) => part !== null).join(" ");
}

/* ------------------------------------------------------------ the crew on the conversation's line */

/** How far a crew's run is: how many of its pieces are done, "2 of 6 done". */
export const crewFarWords = (far: CrewProgress): string =>
  `${String(far.done)} of ${String(far.total)} done`;

/** What stands beside it where a line has room: "3 in review"; `null` for none. */
export const crewInReviewWords = ({ review = 0 }: CrewProgress): string | null =>
  review === 0 ? null : `${String(review)} in review`;

/** How far the crew's run is, on the Crew tab's head: "3 of 17 in Fen's code". */
export const crewInCodeWord = (inCode: number, total: number, mateName: string): string =>
  `${String(inCode)} of ${String(total)} in ${crewPossessive(mateName)} code`;

/** The title's lead when one was given, otherwise the whole title. */
export function crewTaskName(title: string): string {
  const colon = title.indexOf(":");
  return (colon > 0 ? title.slice(0, colon).trim() : "") || title;
}

/** A crew piece's history in its own sheet, one line per moment (`crewPieceStory`). */
export const CREW_PIECE_HISTORY_WORDS = {
  planned: (lead: string) => `Planned by ${lead}`,
  given: (person: string) => `Given by ${person}`,
  accepted: "Accepted into the plan",
  answered: (builder: string) => `${crewPossessive(builder)} question answered`,
  sentBack: (reviewer: string) => `Sent back by ${reviewer}`,
  checked: (reviewer: string) => `Checked by ${reviewer}`,
  built: (builder: string) => `Built by ${builder}`,
  added: (mate: string) => `Added to ${crewPossessive(mate)} code`,
} as const;

/* ------------------------------------------------------------ a crew's line */

/** The words a crew's line says its pulse in (`crewPulseLine`); what waits on the reader says its own. */
export const CREW_PULSE_WORDS = {
  works: (names: ReadonlyArray<string>) => {
    const [first, second] = names;
    if (first === undefined) return "Working";
    if (second === undefined) return `${first} is working`;
    return names.length === 2
      ? `${first} and ${second} are working`
      : `${String(names.length)} working`;
  },
  starting: "Getting the copies ready",
  checking: "Checking the finished work",
  landing: (mateName: string) => `Adding it to ${crewPossessive(mateName)} code`,
  update: (mateName: string) => CREW_PROCESS_WORDS.pieceHeld(mateName),
  mate: (mateName: string) => CREW_PROCESS_WORDS.pieceWaits(mateName),
  limit: "At its limit",
  /** The crew's own pause: its Mate, whose conversation the line stands in, may be at work. */
  paused: "The crew is paused",
  upNext: (behind: string | undefined) =>
    behind === undefined ? "Up next" : `Up next, after ${behind}`,
  /** It waits on a person: the reader, or by name whose crew it is. */
  person: (owner: string | null) => (owner === null ? "Needs you" : `Waits for ${owner}`),
  waits: "Waiting",
  still: "Nobody is working",
  /** A review under way, as the crews card lists it beside the pieces it is among. */
  review: (piece: string) => `Review: ${piece}`,
} as const;
