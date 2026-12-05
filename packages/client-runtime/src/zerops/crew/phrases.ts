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
import { AGENT_OWNERSHIP_RECOVERY_LABEL } from "../agentSignIn.ts";
import { crewShowsMoney, crewShowsPlan, type CrewMeter } from "./crewMeter.ts";
import type {
  CrewAttention,
  CrewCommandResult,
  CrewHost,
  CrewLaneSummary,
  CrewProposalFailure,
  CrewRefusalReason,
  CrewRun,
  CrewRunOptions,
  CrewSnapshot,
  CrewTask,
  Crewmate,
} from "@t3tools/contracts";
import type { MateThreadKind } from "@t3tools/shared/mateLink";
import { GITHUB_ALERT_WORDS, quoteWords } from "@t3tools/shared/messagePreview";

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

/** `$20`, `$6.40`: whole dollars bare, anything else — and a spend — to the cent. */
const dollars = (amount: number, cents = false): string =>
  cents || !Number.isInteger(amount) ? `$${amount.toFixed(2)}` : `$${amount}`;

/** `8 hours`, `an hour`, `1.5 hours`. */
const hoursWord = (hours: number): string => (hours === 1 ? "an hour" : `${hours} hours`);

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

/** A run is on while it is running or paused; its options govern only then. */
const isRunOn = (run: CrewRun | null): run is CrewRun =>
  run !== null && (run.state === "running" || run.state === "paused");

/** Whether a finished piece waits for your review: always without a run on, else per its option. */
export function crewPersonLands(run: CrewRun | null): boolean {
  return !isRunOn(run) || run.options.landing === "person";
}

/** The mode line while no run is on and nobody works. */
export const CREW_WORKS_WHEN_ASKED = "Works when you give it something to do";

/** The mode line while nobody works and something waits on the person, run or not. */
export const CREW_WAITING_ON_YOU = "Waiting on you";

/** The mode line while no run is on and someone works: finished work waits for your review. */
export const CREW_WORKING_WITH_YOU = "Working with you";

/** The mode line, and the crew card, while a crewmate's copy is still being made. */
export const CREW_COPIES_READYING = "Getting the copies ready";

/** Where the crew builds while no Draft is named and none is known to be open. */
export const CREW_BUILDS_ON_MAIN = "Builds on main";

/** A run's Board task while its Board has not said its title. */
export const CREW_BOARD_TASK_UNREAD = "its Board task";

/** The mode line while a run ends. */
export const CREW_WRAPPING_UP = "Wrapping up";

/**
 * A run as it goes, by what it is at: "Working on its own" while a crewmate works, "Waiting on
 * you" while nobody does and something waits on the person, "On its own" between turns. Where it
 * stands against its limits is its own line (`crewRunLimitsWords`).
 */
export const crewOnItsOwnWord = (at: "working" | "waiting-on-you" | "between"): string =>
  at === "working"
    ? "Working on its own"
    : at === "waiting-on-you"
      ? CREW_WAITING_ON_YOU
      : "On its own";

/** One limit a run stands against, as its words and how far along it is. */
export interface CrewRunLimitPart {
  readonly kind: "money" | "plan" | "time";
  /** "$6.40 of $20", "35 % of your Claude plan", "1 h 12 m of 8 h". */
  readonly words: string;
  /** How far it is, 0 to 1; `null` for a limit it has none of. */
  readonly used: number | null;
  /** Where it stops, 0 to 1, for a limit that stops short of its whole: the plan's. */
  readonly stop: number | null;
  /** It reached where it stops. */
  readonly reached: boolean;
}

/**
 * Where a run stands against its limits, each on its own: what it spent where money means
 * something, how much of the plan it used where a plan limits it, and how long its crew worked.
 */
export function crewRunLimitParts(
  run: Pick<CrewRun, "spentUsd" | "usagePercent" | "options">,
  elapsedMs: number,
  meter: CrewMeter,
  plan: string = NEUTRAL_PLAN,
): ReadonlyArray<CrewRunLimitPart> {
  const { budgetUsd, timeLimitHours, stopAtUsagePercent } = run.options;
  const spent = dollars(run.spentUsd, true);
  const time = formatCrewDuration(elapsedMs);
  const parts: Array<CrewRunLimitPart> = [];
  // A crew whose logins are not known shows money only once there is some to say: a spend, or a
  // dollar limit set. "$0.00 spent" there says nothing; a metered or mixed crew keeps it at zero.
  const saysMoney =
    meter !== "unknown" || budgetUsd !== "unlimited" || Math.round(run.spentUsd * 100) !== 0;
  if (crewShowsMoney(meter) && saysMoney) {
    parts.push(
      budgetUsd === "unlimited"
        ? { kind: "money", words: `${spent} spent`, used: null, stop: null, reached: false }
        : {
            kind: "money",
            words: `${spent} of ${dollars(budgetUsd)}`,
            used: run.spentUsd / budgetUsd,
            stop: null,
            reached: run.spentUsd >= budgetUsd,
          },
    );
  }
  if (crewShowsPlan(meter) && run.usagePercent !== null) {
    parts.push({
      kind: "plan",
      words: `${Math.round(run.usagePercent)} % of ${plan}`,
      used: run.usagePercent / 100,
      stop: stopAtUsagePercent === null ? null : stopAtUsagePercent / 100,
      reached: stopAtUsagePercent !== null && run.usagePercent >= stopAtUsagePercent,
    });
  }
  parts.push(
    timeLimitHours === "unlimited"
      ? { kind: "time", words: time, used: null, stop: null, reached: false }
      : {
          kind: "time",
          words: `${time} of ${timeLimitHours} h`,
          used: elapsedMs / (timeLimitHours * 3_600_000),
          stop: null,
          reached: elapsedMs >= timeLimitHours * 3_600_000,
        },
  );
  return parts;
}

/**
 * Where a run stands against its limits, on one line — "$6.40 of $20 · 1 h 12 m of 8 h",
 * "35 % of your Claude plan · 3 m of 8 h" (`crewRunLimitParts`).
 */
export function crewRunLimitsWords(
  run: Pick<CrewRun, "spentUsd" | "usagePercent" | "options">,
  elapsedMs: number,
  meter: CrewMeter,
  plan: string = NEUTRAL_PLAN,
): string {
  return crewRunLimitParts(run, elapsedMs, meter, plan)
    .map((part) => part.words)
    .join(" · ");
}

/**
 * The limits the crew's next run keeps, said at rest where a run's limits stand while it works —
 * "Stops at 8 h or 80 % of your Claude plan", "Stops at $20 or 8 h": money only where it means
 * something, the plan's stop only where a plan limits the crew (`crewMetered`). A spend not chosen
 * yet (`null`) is the one Start asks for, and says so.
 */
export function crewRunKeepsWords(
  options: Pick<CrewRunOptions, "timeLimitHours" | "stopAtUsagePercent"> & {
    readonly budgetUsd: CrewRunOptions["budgetUsd"] | null;
  },
  meter: CrewMeter,
  plan: string = NEUTRAL_PLAN,
): string {
  const { budgetUsd, timeLimitHours, stopAtUsagePercent } = options;
  const money = crewShowsMoney(meter);
  const limits = [
    money && typeof budgetUsd === "number" ? dollars(budgetUsd) : null,
    timeLimitHours === "unlimited" ? null : `${timeLimitHours} h`,
    crewShowsPlan(meter) && stopAtUsagePercent !== null
      ? `${stopAtUsagePercent} % of ${plan}`
      : null,
  ].filter((limit) => limit !== null);
  const last = limits.pop();
  const stops =
    last === undefined
      ? "Stops only when you stop it"
      : limits.length === 0
        ? `Stops at ${last}`
        : `Stops at ${limits.join(", ")} or ${last}`;
  return money && budgetUsd === null ? `${stops} · Start asks what it may spend` : stops;
}

/**
 * The limits a run goes on under, as Start and Keep going say them: money where it means
 * something, the plan's stop where a plan limits the crew, and the hours — or `null` for none.
 */
function crewLimitClauses(
  options: Pick<CrewRunOptions, "budgetUsd" | "timeLimitHours" | "stopAtUsagePercent">,
  meter: CrewMeter,
  plan: string,
): string | null {
  const { budgetUsd, timeLimitHours, stopAtUsagePercent } = options;
  const money = crewShowsMoney(meter);
  const stops = crewShowsPlan(meter) && stopAtUsagePercent !== null;
  if ((!money || budgetUsd === "unlimited") && !stops && timeLimitHours === "unlimited") {
    return null;
  }
  return [
    money
      ? budgetUsd === "unlimited"
        ? "no spending limit"
        : `up to ${dollars(budgetUsd)}`
      : null,
    stops ? `until ${plan} is at ${stopAtUsagePercent} %` : null,
    timeLimitHours === "unlimited"
      ? "with no time limit"
      : `for up to ${hoursWord(timeLimitHours)}`,
  ]
    .filter((clause) => clause !== null)
    .join(", ");
}

const STOPPED = "Stopped working on its own";

/**
 * Why a run stopped working on its own, as its mode line says it. Its time
 * running out says what it spent — and nothing about money when that comes
 * to less than a cent.
 */
export function crewStoppedWords(
  run: Pick<CrewRun, "reason" | "reasonDetail" | "spentUsd" | "usagePercent" | "options">,
  plan: string = NEUTRAL_PLAN,
): string {
  const { budgetUsd, timeLimitHours, stopAtUsagePercent } = run.options;
  switch (run.reason) {
    case "budget":
      return budgetUsd === "unlimited"
        ? `${STOPPED}: it spent ${dollars(run.spentUsd, true)}`
        : `${STOPPED}: it spent its ${dollars(budgetUsd)}`;
    case "time": {
      const why =
        timeLimitHours === "unlimited"
          ? STOPPED
          : timeLimitHours === 1
            ? `${STOPPED}: its hour is up`
            : `${STOPPED}: its ${timeLimitHours} hours are up`;
      return Math.round(run.spentUsd * 100) === 0
        ? why
        : `${why}. It spent ${dollars(run.spentUsd, true)}.`;
    }
    case "usage": {
      const percent = Math.round(run.usagePercent ?? stopAtUsagePercent ?? 0);
      return `${STOPPED}: ${plan} is at ${percent} %`;
    }
    case "refused":
      return run.reasonDetail === null || run.reasonDetail.trim() === ""
        ? STOPPED
        : `${STOPPED}: ${run.reasonDetail.trim()}`;
    case "person":
    case null:
      return STOPPED;
  }
}

/** The mode line's one press, and the line saying what each does. */
export const CREW_MODE_PRESS = {
  letItWork: "Let it work on its own…",
  stop: "Stop",
  keepGoing: "Keep going…",
  tryAgain: "Try again",
} as const;

export const CREW_MODE_PRESS_LINES = {
  letItWork: "It carries on without asking, within your limits.",
  stop: "Everyone stops where they are. Their work is kept.",
  keepGoing: "More money or time, and it carries on.",
  tryAgain: "It carries on where it stopped.",
} as const;

/* ------------------------------------------------------------ the run dialog */

export const CREW_RUN_TITLE = "Let the crew work on its own";

export const CREW_RUN_LINE =
  "It keeps going without asking you at each step, and stops by itself at whichever limit it reaches first.";

/** The run dialog resuming a run that stopped. */
export const CREW_RESUME_TITLE = "Keep going";

export const CREW_RUN_WORDS = {
  spent: "Stop when it has spent",
  after: "Stop after",
  hours: "hours",
  noLimit: "No limit",
  moreMoney: "Give it more money",
  moreTime: "Give it more time",
  more: "more",
  hoursMore: "hours more",
  usageFurther: "Stop before it uses more than",
  whenDone: "When a piece is done",
  /** Where a card's run builds, offered where the card chose the conversation's own Draft. */
  where: "Where it builds",
  inDraftLine: "Each builder starts from the Draft, and its work goes into it.",
  onMain: "Builds on main",
  onMainLine: "New work, apart from the Draft.",
  waitForMe: "Wait for my review",
  leadMayStart: "The lead may start its own pieces without asking",
  start: "Start",
  keepGoing: "Keep going",
  cancel: "Cancel",
  /** Why Start can't start yet, beside it (`crewStartBlocker`). */
  chooseSpend: "Choose how much it may spend, or No limit.",
  noBudget: "This crew can't keep a budget: choose No limit.",
  typeSpend: "Type how much it may spend, or choose No limit.",
  typeHours: "Type how many hours it may work, or choose No limit.",
  reading: "Reading the crew…",
} as const;

const NEUTRAL_PLAN = "your plan";

/**
 * The plan whose limit the usage stop watches, by the crewmates' drivers: the one plan they all
 * run on — Claude's, ChatGPT's for Codex, Cursor's — else, across agents or for an agent that names
 * no plan, "your plan". `undefined`: a crewmate whose agent is not read yet.
 */
export function crewPlanWords(drivers: ReadonlyArray<string | undefined>): string {
  const [first, ...rest] = drivers;
  if (first === undefined || rest.some((driver) => driver !== first)) return NEUTRAL_PLAN;
  return PLAN_OF_DRIVER[first] ?? NEUTRAL_PLAN;
}

const PLAN_OF_DRIVER: Readonly<Record<string, string>> = {
  claudeAgent: "your Claude plan",
  codex: "your ChatGPT plan",
  cursor: "your Cursor plan",
};

const capitalized = (words: string): string => `${words[0]!.toUpperCase()}${words.slice(1)}`;

/** The usage stop, at its percent. */
export const crewUsageStopWord = (percent: number, plan: string = NEUTRAL_PLAN): string =>
  `Stop before it uses more than ${percent} % of ${plan}'s limit`;

/** After the usage stop's percent in Keep going: whose limit it is. */
export const crewUsageOfWord = (plan: string = NEUTRAL_PLAN): string => `% of ${plan}'s limit`;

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

/** Resuming a run its budget stopped. */
export const crewResumeBudgetHint = (spentUsd: number, budgetUsd: number): string =>
  `It spent ${dollars(spentUsd, true)} of ${dollars(budgetUsd)}. Give it more, or no limit.`;

/** Resuming a run its time limit stopped. */
export const crewResumeTimeHint = (hours: number): string =>
  hours === 1
    ? "Its hour is up. Give it more time, or no limit."
    : `Its ${hours} hours are up. Give it more time, or no limit.`;

/** Keeping going after the usage stop: raise it, or turn it off. */
export const crewResumeUsageHint = (percent: number, plan: string = NEUTRAL_PLAN): string =>
  `${capitalized(plan)} is at ${percent} %. Let it go further, or turn the stop off.`;

/** Keeping going after any other stop: within the limits it had. */
export function crewKeepGoingLine(
  options: Pick<CrewRunOptions, "budgetUsd" | "timeLimitHours" | "stopAtUsagePercent">,
  meter: CrewMeter,
  plan: string = NEUTRAL_PLAN,
): string {
  const limits = crewLimitClauses(options, meter, plan);
  return limits === null
    ? "It carries on, with no limits."
    : `It carries on within its limits: ${limits}.`;
}

/* ------------------------------------------------------------ the head */

/** The goal's title while the crew has none of its own yet. */
export const CREW_BRIEF_EMPTY_WORD = "What's the crew for?";

/** A callout's word as `quoteWords` leaves it, alone on the line its marker stood on. */
const CALLOUT_WORD_LINES = new Set(Array.from(GITHUB_ALERT_WORDS.values(), (word) => `${word}:`));

/**
 * The goal's text as its title's tooltip reads it: markdown read as plain
 * text — heading lines dropped, list, quote and emphasis markers stripped, a
 * callout's word run into its first line as a Mate's message reads it
 * (`quoteWords`) — at most two lines.
 */
export function crewBriefPlainText(excerpt: string): string {
  const lines = quoteWords(excerpt)
    .split(/\r?\n/u)
    .filter((line) => !/^\s*#/u.test(line))
    .map((line) =>
      line
        .replace(/^\s*(?:[-*+]|\d+[.)])\s+/u, "")
        .replace(/\*\*|__|`/gu, "")
        .trim(),
    )
    .filter((line) => line !== "");
  const read: Array<string> = [];
  for (const line of lines) {
    const word = read.at(-1);
    if (word !== undefined && CALLOUT_WORD_LINES.has(word))
      read[read.length - 1] = `${word} ${line}`;
    else read.push(line);
  }
  return read.slice(0, 2).join("\n");
}

/** The tab's ···, a crewmate's ··· and its ⌄ on the conversation's line: each press. */
export const CREW_MENU = {
  tryWork: "Try its work",
  stopApp: "Stop its app",
  changeJob: "Change its job",
  changeGoal: "Change the goal",
  clearConversation: "Clear its conversation",
  removeFromCrew: "Remove from the crew",
  removeCrew: "Remove the crew",
  addCrewmate: "Add a crewmate",
  letItWork: CREW_MODE_PRESS.letItWork,
} as const;

/** The line under a press in a crew menu, saying what it does. */
export const CREW_MENU_LINES = {
  changeJob: "What it's responsible for.",
  changeGoal: "What the whole crew works toward.",
  clearConversation: "It keeps its job and its work.",
  addCrewmate: "Someone new, with a job of its own.",
  letItWork: CREW_MODE_PRESS_LINES.letItWork,
  removeCrew: "Everyone leaves. The goal is kept for a new crew.",
} as const;

/** *Remove from the crew*'s line. */
export const crewRemoveLine = (mateName: string): string =>
  `It leaves the crew. You decide about work not in ${crewPossessive(mateName)} code yet.`;

/** The tab's ··· as a button names it. */
export const CREW_MENU_LABEL = "The crew's menu";

/* ------------------------------------------------------------ the composer */

export const CREW_COMPOSER_PLACEHOLDER = "Give the crew something to do…";

/** While a plan waits for Start, a message changes it. */
export const CREW_COMPOSER_PLAN_PLACEHOLDER = "Tell the lead what to change…";

/** Who a message to the crew goes to: "To Lead", or "To" and faces without a lead. */
export const crewToWord = (name: string): string => `To ${name}`;
export const CREW_TO_WORD = "To";

export const CREW_TO_LEAD_LINE =
  "The lead splits it into pieces and shows you the plan before anyone starts.";

/** Without a lead, the faces a message goes to. */
export const CREW_TO_PICK_LINE = "Each one you pick gets it as a piece of its own.";

/** The send button, named for whom it sends to. */
export const crewSendToWord = (name: string | null): string =>
  name === null ? "Send to the crew" : `Send to ${name}`;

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

/** The notice's one way out, the conversation's (`AGENT_OWNERSHIP_RECOVERY_LABEL`): the viewer's own sign-in — none while they read along. */
export const CREW_LOCK_ACTION = AGENT_OWNERSHIP_RECOVERY_LABEL;

/* ------------------------------------------------------------ the rows */

/** A row opens its crewmate's conversation. */
export const crewOpenConversationWord = (name: string): string =>
  `Open ${crewPossessive(name)} conversation`;

/** A crewmate's menu, named for it. */
export const crewMenuOfWord = (name: string): string => `${crewPossessive(name)} menu`;

/** What a crewmate will do after what it is on now. */
export const CREW_NEXT_WORD = "Next";
/** Before each queued piece after the next one. */
export const CREW_THEN_WORD = "Then";

/** Finished work, not in the Mate's code yet: it waits for your review. */
export const crewReadyWords = (mateName: string): string =>
  `Done · not in ${crewPossessive(mateName)} code yet`;

/** Its work is being checked on the tree it would go into. */
export const CREW_CHECKING_ITS_WORK = "Checking its work";

/** Reported done, and someone checks it. */
export const crewDoneCheckedWord = (hasLead: boolean): string =>
  hasLead ? "Done · the lead is checking it" : "Done · waiting for its review";

/** Finished, and a run puts it in by itself. */
export const crewDoneGoingInWord = (mateName: string): string =>
  `Done · going into ${crewPossessive(mateName)} code`;

/** Its work goes into the Mate's code right now. */
export const crewGoingInWord = (mateName: string): string =>
  `Going into ${crewPossessive(mateName)} code`;

/** A question the lead takes first. */
export const crewAskedLeadWord = (question: string | null): string =>
  question === null || question.trim() === ""
    ? "Asked the lead a question"
    : `Asked the lead: ${question.trim()}`;

/** Sent back, while a run sends it on at once. */
export const crewSentBackWord = (reason: string | null): string =>
  reason === null || reason.trim() === "" ? "Sent back" : `Sent back: ${reason.trim()}`;

/** A piece standing under its work on the Board. */
export function crewPieceWords(
  state: CrewTask["state"],
  waitsForYou: boolean,
  mateName: string,
  hasLead: boolean,
): string {
  switch (state) {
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

/** The lead's second line while it works: what it is on. */
export const crewLeadCheckingWord = (title: string): string => `Checking ${title}`;
export const crewLeadAnsweringWord = (name: string): string =>
  `Answering ${crewPossessive(name)} question`;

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
    case "creating":
    case "setting-up":
    case "ready":
    case "conflicts":
    case "frozen":
      return null;
  }
}

/** The first piece `task` depends on that will not land: dropped or stopped. */
export const crewGoneDependency = (
  task: Pick<CrewTask, "dependsOn">,
  tasks: ReadonlyArray<CrewTask>,
): CrewTask | undefined =>
  task.dependsOn
    .map((id) => tasks.find((entry) => entry.id === id))
    .find((entry) => entry?.state === "discarded" || entry?.state === "parked");

/**
 * What a crewmate needs from you, as its row's line says it — the row names
 * the crewmate and the piece, so the line says only what happened. Every line
 * is a sentence; a ready piece's is the finished work's line
 * (`crewReadyWords`), and a plan is the lead's plan block, so neither is here.
 */
export function crewNeedSentence(
  row: CrewAttention,
  crew: Pick<CrewSnapshot, "board" | "hosts"> & {
    readonly crewmates: ReadonlyArray<Pick<Crewmate, "handle" | "displayName" | "kind">>;
  },
  mateName: string,
): string {
  const mate = crewPossessive(mateName);
  const task = crew.board.tasks.find((candidate) => candidate.id === row.taskId);
  switch (row.kind) {
    case "interrupted":
      return (
        (row.operation?.status === "failed" ? "Stopped · " : "Interrupted · ") +
        (row.text ?? "Its work stays in its copy.")
      );
    case "draft-refused":
    case "draft-follow-refused":
    case "draft-copy-behind":
      return row.text ?? "";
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
    case "show-on-dev": {
      const claim = crew.hosts.find((host) => host.host === row.host)?.claim;
      if (claim?.refusal === "missing-server")
        return `The dev server on ${row.host} needs to be set up before this preview can open.`;
      if (claim?.refusal === "unreadable") return `Couldn't read the dev server on ${row.host}.`;
      return claim?.grantWaiting === true
        ? `Shows its work at ${mate} dev address once its current step ends.`
        : `Wants to show its work at ${mate} dev address.`;
    }
    case "parked":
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
      if (gone === undefined) return "Waits for work that won't go in.";
      return gone.state === "discarded"
        ? `Waits for ${gone.title}, which was dropped.`
        : `Waits for ${gone.title}, which stopped.`;
    }
    case "dependency-elsewhere":
      return `Waits for ${row.text ?? "a piece another crewmate built"}. It starts when the crew runs.`;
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
  review: "Review",
  reviewWhatItHas: "Review what it has",
  reviewItYourself: "Review it yourself",
  tryIt: "Try it",
  letIt: "Let it",
  notNow: "Not now",
  leaveRow: "Not now",
  tryAgain: "Try again",
  sendAgain: "Try again",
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

/** *Back to Fen's*: the Mate's dev address shows its own code again. */
export const crewBackToMateWord = (mateName: string): string =>
  `Back to ${crewPossessive(mateName)}`;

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

/** What the Mate's dev address shows, while a crewmate's work is shown there; `null` otherwise. */
export function crewServedWord(
  host: CrewHost,
  crewmates: ReadonlyArray<Pick<Crewmate, "handle" | "displayName">>,
  mateName: string,
): string | null {
  if (host.served.by !== "crewmate") return null;
  const handle = host.served.handle;
  const name = crewmates.find((mate) => mate.handle === handle)?.displayName;
  return name === undefined
    ? `${crewPossessive(mateName)} dev address shows a crewmate's work`
    : `${crewPossessive(mateName)} dev address shows ${crewPossessive(name)} work`;
}

export function crewPreviewRecovery(host: string, mateName: string) {
  return {
    label: `Ask ${mateName} to set up the dev server`,
    line: `Starts the dev server on ${host} so the crewmate can show its work there.`,
    ask: `Use zerops_dev_server to prepare the development server on ${host}'s main dev port for Crew's Show on dev. Read the project's configuration for the command and port. Tell me whether the server is ready so I can retry the preview.`,
  };
}

/* ------------------------------------------------------------ the lead's plan */

export const CREW_PLAN_VERBS = {
  start: "Start",
  change: "Change",
  drop: "Drop the plan",
  leaveOut: "Leave this one out",
} as const;

export const CREW_PLAN_LINES = {
  drop: "Nobody starts on it.",
  change: "How much it may spend, and for how long.",
} as const;

/** A planned piece that waits for another: "after Season clock on the server". */
export const crewAfterWord = (title: string): string => `after ${title}`;

/**
 * What Start lets the crew do, said before the button: the limits it runs
 * under — the run's, or the last run's — or, with no run yet, that Start asks.
 */
export function crewPlanStartLine(
  options: Pick<CrewRunOptions, "budgetUsd" | "timeLimitHours" | "stopAtUsagePercent"> | null,
  meter: CrewMeter,
  plan: string = NEUTRAL_PLAN,
): string {
  if (options === null) {
    return crewShowsMoney(meter)
      ? "Start asks how much it may spend and for how long."
      : "Start asks for how long it may work.";
  }
  const limits = crewLimitClauses(options, meter, plan);
  return limits === null
    ? "Start lets the crew work on its own, with no limits."
    : `Start lets the crew work on its own: ${limits}.`;
}

/* ------------------------------------------------------------ in the Mate's code */

export const crewInCodeHeading = (mateName: string): string =>
  `In ${crewPossessive(mateName)} code`;

/**
 * The list's footer while some of it is not shipped: "these" ("this") only when that is all of it,
 * else how many of them.
 */
export const crewNotShippedWords = (mateName: string, count: number, all: boolean): string => {
  const which = all
    ? count === 1
      ? "this"
      : "these"
    : count === 1
      ? "one of these"
      : `${count} of these`;
  return `${mateName} hasn't shipped ${which} yet`;
};

/** The same at a phone's width, where the section's heading has said whose code. */
export const crewNotShippedShort = (count: number, all: boolean): string =>
  all ? "Not shipped yet" : `${count} not shipped yet`;

/** A piece of the list that went in and was read as not shipped. */
export const CREW_NOT_SHIPPED_MARK = "Not shipped";

/** *Ask Fen to ship them*, and what it does; *ship it* where it asks for one piece. */
export const crewShipWord = (mateName: string, count: number): string =>
  `Ask ${mateName} to ship ${count === 1 ? "it" : "them"}`;
export const crewShipLine = (mateName: string): string =>
  `${mateName} ships what the crew added, like its own work.`;

/** A fold that opens: every piece that went in. */
/** _Show all N_; _Show all_ where how many is not known yet (past the engine's bounded board). */
export const crewShowAllWord = (count: number | null): string =>
  count === null ? "Show all" : `Show all ${count}`;

export const CREW_WHAT_CHANGED = "What changed";

/** What became of a piece that went in, after its title. */
export const crewWentInOutcome = (mateName: string): string =>
  `went into ${crewPossessive(mateName)} code`;

/** What became of a piece that closed with nothing of its own to add, after its title. */
export const crewClosedOutcome = (mateName: string): string =>
  `closed with nothing to add to ${crewPossessive(mateName)} code`;

/** A piece that went in, as a crewmate's chat marks it. */
export const crewWentInWord = (title: string | null, mateName: string): string =>
  `${title ?? "Its work"} ${crewWentInOutcome(mateName)}`;

/** A piece that closed with nothing of its own to add, as a crewmate's chat marks it. */
export const crewClosedWord = (title: string | null, mateName: string): string =>
  `${title ?? "Its work"} ${crewClosedOutcome(mateName)}`;

/* ------------------------------------------------------------ no crew yet, setup */

/**
 * *Set up a crew*, one press wherever it stands: the Crew tab's for a Mate
 * without a crew, and the Mate's own menu in the left menu.
 */
export const CREW_SET_UP_WORD = "Set up a crew";
export const CREW_SET_UP_LINE = "Pick who's on it and what each is responsible for.";
/** The empty Crew page's press while a setup draft is kept: it opens the draft as it was left. */
export const CREW_SETUP_CONTINUE_WORD = "Continue the setup";

/** Over *Continue the setup*: the draft waits; only *Drop the draft* throws it away. */
export const crewDraftKeptLine = (mateName: string): string =>
  `Your draft of ${crewPossessive(mateName)} crew is kept.`;

export const crewGiveCrewTitle = (mateName: string): string => `Give ${mateName} a crew`;

export const crewGiveCrewLine = (mateName: string): string =>
  `For a job too big for one conversation. A lead plans it, and crewmates build its parts side by side, each in its own copy of ${crewPossessive(mateName)} code. Nothing goes into ${crewPossessive(mateName)} code until you review it.`;

export const crewSetUpTitle = (mateName: string): string =>
  `Set up ${crewPossessive(mateName)} crew`;

export const CREW_SETUP_WORDS = {
  /** Under the setup's title; where the crewmates work is the footer's to say, once. */
  line: "A lead plans the work, and crewmates build its parts side by side.",
  /** Closes the setup; its draft is kept. */
  close: "Close the setup",
  goal: "The goal",
  goalLine: "What the whole crew works toward. Every crewmate reads it.",
  goalPlaceholder: "What should the crew build, and why?",
  whosOnIt: "Who's on it",
  leadAndTwo: "Start with a lead and two who build",
  leadAndTwoLine: "You name them and write what each is responsible for.",
  addYourself: "Add someone yourself",
  start: "Start the crew",
  pickFirst: "Pick who's on it first.",
  /** Why *Start the crew* waits while a builder has nowhere for its copy among several places. */
  placeFirst: "Choose where each builder works first.",
  /** A builder's row while it has nowhere for its copy among several places; its job picks one. */
  choosePlace: "Choose where it works",
  /** Why *Start the crew* and *Let Fen suggest a crew* wait. */
  goalFirst: "Write the goal first.",
  /** Throws the setup's goal and picks away; the crew home goes back to nobody. */
  drop: "Drop the draft",
  /** Stops a proposal on its way. */
  stopProposing: "Cancel",
  /** Asks again after a proposal failed. */
  proposeAgain: "Try again",
  /** Opens the job of the first builder with no check (`crewNoCheckWords`), where it gets one. */
  addCheck: "Add a check",
} as const;

/**
 * The setup's line under who's on it while builders have no check: "Sol has no check, so nothing
 * tells it when its work breaks the build", "Sol and Theo have…", "Sol and 2 others have…".
 */
export function crewNoCheckWords(names: ReadonlyArray<string>): string {
  const [first, second, ...rest] = names;
  if (second === undefined)
    return `${first ?? "A builder"} has no check, so nothing tells it when its work breaks the build`;
  const who =
    rest.length === 0 ? `${first} and ${second}` : `${first} and ${names.length - 1} others`;
  return `${who} have no check, so nothing tells them when their work breaks the build`;
}

export const crewSuggestWord = (mateName: string): string => `Let ${mateName} suggest a crew`;

/** Over the drafted rows: whether the Mate suggested them, and that each opens its job. */
export const crewSuggestedLine = (mateName: string, suggested: boolean): string =>
  `${suggested ? `${mateName} suggested these from the goal. ` : ""}Click anyone to change them.`;

export const crewSuggestLine = (mateName: string): string =>
  `${mateName} reads the goal and proposes who does what. You can change anyone.`;

/**
 * The setup's footer — the one place it says where the crewmates work: their own copies, and,
 * where those who build share their service's database (`sharedDatabases`, how many), that they do —
 * never by a service's hostname (run 2: "on appdev").
 */
export function crewSetUpFooter(mateName: string, sharedDatabases = 0): string {
  const code = `${crewPossessive(mateName)} code`;
  const database =
    sharedDatabases === 0
      ? ""
      : sharedDatabases === 1
        ? " Those who build share one database."
        : ` Those who build share ${crewPossessive(mateName)} databases.`;
  return `Each crewmate who builds works in its own copy of ${code}; nothing reaches ${code} until you review it.${database} Getting the copies ready takes a minute or two; each row shows how it's going.`;
}

/**
 * Why *Let Fen suggest a crew* waits for this viewer: the Mate's agent is
 * somebody else's sign-in, or nobody's on record (D6) — or the Mate has no
 * conversation whose agent could propose.
 */
export function crewSuggestUnavailableWords(
  mateName: string,
  lock: "someone-else" | "unrecorded" | "reads-along" | "no-chat",
): string {
  switch (lock) {
    case "reads-along":
      return `Only ${mateName}'s owner can ask it\u00a0— you can read along.`;
    case "someone-else":
      return `${mateName}'s agent was signed in by another project member\u00a0— only they can ask it.`;
    case "unrecorded":
      return `${mateName}'s agent sign-in was not recorded by Zerops Mate, so nobody can ask it.`;
    case "no-chat":
      return `${mateName} has no conversation to propose from yet.`;
  }
}

/** The row that stands for *Let Fen suggest a crew* while the Mate proposes one. */
export const crewProposingWord = (mateName: string): string => `${mateName} is proposing a crew…`;

/**
 * Why no crew was proposed, in the row that asked: the gate's or the agent's
 * own words where it gave them; else what went wrong, plainly.
 */
export function crewProposalFailedWords(
  mateName: string,
  reason: CrewProposalFailure,
  detail: string | null,
): string {
  switch (reason) {
    case "refused":
      return detail ?? `${mateName} can't propose a crew here.`;
    case "signed-out":
      return `${mateName}'s agent needs signing in again.`;
    case "failed":
      return `${mateName} couldn't propose a crew this time.`;
    case "malformed":
      return `${mateName} answered with something that isn't a crew.`;
  }
}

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

/** A dev service without crew ports: the setup's offer, and its press. */
export const crewPortsOfferWords = (mateName: string): string =>
  `To try the work of each crewmate who builds at its own address, ${mateName} can give each one`;
export const crewAskMateWord = (mateName: string): string => `Ask ${mateName}`;

export const crewPoolOptionWord = (pool: string): string => `${pool} — a copy of its own`;

export const crewNoDevHostWord = (mateName: string): string =>
  `No dev service or dev pool yet — ask ${mateName} to start development first.`;

/* ------------------------------------------------------------ the goal, a job */

export const CREW_VIEW_WORDS = {
  back: "Crew",
  save: "Save",
  cancel: "Cancel",
  optional: "optional",
} as const;

export const CREW_GOAL_WORDS = {
  title: "The crew's goal",
  line: "What the whole crew works toward. Every crewmate reads it before each piece.",
  titleField: "Title",
  body: "What it's for",
  rules: "Rules every crewmate follows",
  doneWhen: "Done when",
  saveLine:
    "Each crewmate picks up the new goal with its next message, in a fresh conversation. Nobody loses any work.",
} as const;

export const CREW_JOB_WORDS = {
  job: "Its job",
  jobLine: "What it's responsible for. It reads this before every piece.",
  does: "What it does",
  builds: CREW_KIND_WORDS.writer,
  reviews: CREW_KIND_WORDS.reader,
  reviewsLine: "Reviews the others' work. Changes nothing.",
  more: "More",
  /** The job past its first line: what the crewmate is told, which its row never says. */
  howItWorks: "How it works",
  howItWorksLine: "How it goes about its job. It reads this with its job.",
  name: "Its name",
  face: "Its face",
  runsOn: "Runs on",
  login: "Login",
  model: "Model",
  effort: "Effort",
  loginDefault: "The login's default",
  modelDefault: "The model's default",
  service: "Service",
  setup: "Sets up its copy with",
  check: "Checks its work with",
  run: "Starts its app with",
  saveLine:
    "It picks up its new job with its next message, in a fresh conversation. Its work stays.",
  freshLine: "It starts a fresh conversation now.",
  /** A crewmate of a crew not started yet: nothing of it runs. */
  draftLine: "It starts with this job when you start the crew.",
  /** A crewmate added to a running crew. */
  joinLine: "It joins the crew now, with this job.",
  newTitle: "A new crewmate",
  newLeadTitle: "A lead",
  add: "Add to the crew",
  nameTaken: "That name is taken.",
} as const;

/** A crewmate the crew home lists that the crew doesn't have yet, and its two presses. */
export const crewWaitingWords = (name: string): string => `${name} isn't in the crew yet`;
export const CREW_WAITING_REMOVE = "Remove";

/**
 * Who a crewmate is, by its role, under its name in its job and its empty conversation: "Fen's
 * lead", "Builds in Fen's crew", "Reviews in Fen's crew".
 */
export const crewRoleWord = (mateName: string, kind: Crewmate["kind"]): string =>
  kind === "lead"
    ? `${crewPossessive(mateName)} lead`
    : `${CREW_KIND_WORDS[kind]} in ${crewPossessive(mateName)} crew`;

/** *Builds*' line. */
export const crewBuildsLine = (mateName: string): string =>
  `Changes code, in its own copy of ${crewPossessive(mateName)} code.`;

/** Where a builder works: its dev service, or its dev pool (a copy of its own from it). */
export const crewPlaceWord = (place: string): string => `works on ${place}`;

/** More's summary line while it is folded. */
export function crewMoreSummary(input: {
  readonly runsOn: string;
  /** A builder's dev service or pool; `null` for a crewmate that reads, or one not chosen yet. */
  readonly place: string | null;
  readonly check: string | null;
  readonly run: string | null;
}): string {
  return [
    "Its name and face",
    `runs on ${input.runsOn}`,
    input.place === null ? null : crewPlaceWord(input.place),
    input.check === null ? null : `checks its work with ${input.check}`,
    input.run === null ? null : `starts its app with ${input.run}`,
  ]
    .filter((part) => part !== null)
    .join(" · ");
}

/* ------------------------------------------------------------ confirms, asks */

export const crewClearConfirm = (name: string): string =>
  `Clear ${crewPossessive(name)} conversation? It keeps its job and its work.`;

export const crewRemoveConfirm = (name: string): string => `Remove ${name} from the crew?`;

export const crewRemoveCrewConfirm = (mateName: string): string =>
  `Remove ${crewPossessive(mateName)} crew? Every crewmate leaves and their conversations are archived.`;

export const crewRemoveUnlandedConfirm = (name: string, mateName: string): string =>
  `Some of ${crewPossessive(name)} work isn't in ${crewPossessive(mateName)} code. Drop it and remove ${name}?`;

/** The ask dialog's "what" line for shipping the crew's work. */
/**
 * What *Ask Fen to ship them* says it asks for: the work read as not shipped, and, said as
 * maybe, work not read yet (`landedUnread`).
 */
export const crewShipWhat = (notShipped: number, unread = 0): string => {
  const count = notShipped + unread;
  if (unread === 0) {
    return count === 1
      ? "One of the crew's pieces isn't shipped yet."
      : `${count} of the crew's pieces aren't shipped yet.`;
  }
  return count === 1
    ? "One of the crew's pieces may not be shipped yet."
    : `${count} of the crew's pieces may not be shipped yet.`;
};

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
  "not-allowed": "You can't start this crewmate's turn",
  "unlanded-commits": "Some of its work isn't in your Mate's code yet",
  "login-needs-fresh": "A different login needs a fresh conversation",
  io: "The crew's setup could not be read or saved",
};

/** The engine's words name "your Mate" and "your tree"; a surface that knows the Mate says its name. */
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
  if (said === "") return `${REFUSALS[reason]}.`;
  if (reason === "copy-refused") return said;
  if (reason === "invalid-definition") return `${REFUSALS[reason]}: ${sentence(said)}`;
  return sentence(said);
}

/**
 * *Start the crew* refused, beside the press: the reason's own words (the engine's detail goes
 * under Details); with no reason of the engine's, just that it didn't start. Pressing it again
 * is the fix.
 */
export function crewStartFailedWords(reason: CrewRefusalReason | null): string {
  if (reason === null) return "The crew didn't start.";
  const words = REFUSALS[reason];
  return `The crew didn't start: ${words.charAt(0).toLowerCase()}${words.slice(1)}.`;
}

/* ------------------------------------------------------------ drafts for the Mate */

/** *Continue* on a piece that stopped mid-way: one turn as you, in its crewmate's chat. */
export const CREW_CARRY_ON_MESSAGE = "Carry on with your piece.";

/** *Ask the lead*: one turn of the lead's, as you. */
export const crewAskLeadToReviewMessage = (taskNumber: number): string =>
  `Review #${taskNumber} and answer with crew_review.`;

/** *Ask it to rework*: one turn as you, carrying the review's note. */
export const crewReworkMessage = (taskNumber: number, note: string | null): string =>
  note === null || note.trim() === ""
    ? `Rework #${taskNumber} after its review.`
    : `Rework #${taskNumber} after its review: ${note}`;

/** `a.ts`, `a.ts and b.ts`, `a.ts, b.ts and c.ts`. */
function pathList(paths: ReadonlyArray<string>): string {
  if (paths.length <= 1) return paths[0] ?? "";
  return `${paths.slice(0, -1).join(", ")} and ${paths.at(-1)}`;
}

/** *Ask Fen to commit them*: a local commit that pushes nothing, so the crew's work can go in. */
export function crewCommitEditAsk(paths: ReadonlyArray<string>): string {
  return paths.length > 1
    ? `Commit my edits to ${pathList(paths)} locally, without pushing: the crew's work waits to go into your code.`
    : `Commit my edit to ${pathList(paths)} locally, without pushing: the crew's work waits to go into your code.`;
}

/** *Ask Fen to ship them*, from the accepted landings and the branch the Crew engine verified. */
export function crewDeliverAsk(
  delivery: Extract<CrewCommandResult, { readonly _tag: "deliverDraft" }>,
): { readonly ask: string; readonly count: number } | null {
  if (delivery.targets === undefined) return null;
  const targets = delivery.targets.map(({ host, branch, head, pieces }) =>
    [
      `${host}, branch ${branch} at ${head}`,
      ...pieces.map(({ title, commit }) => `- ${commit} ${JSON.stringify(title)}`),
    ].join("\n"),
  );
  const edits =
    delivery.dirtyPaths.length === 0
      ? "Leave local edits alone."
      : `Include my confirmed edits in ${pathList(delivery.dirtyPaths)}. Leave other local edits alone.`;
  return {
    ask: [
      "Ship the Crew work below as a Draft for me to review.",
      ...targets,
      "Verify that each named branch is still at the recorded head. Use the existing Draft branch or, for main, create a named Draft branch at that head.",
      edits,
      'Push the Draft branch to origin. Use zerops_workflow with action="open-change" and then action="describe-change" for the same branch and service. Report the resulting Draft link or the reason you could not open or describe it.',
    ].join("\n\n"),
    count: delivery.targets.reduce((count, target) => count + target.pieces.length, 0),
  };
}

export const CREW_DELIVERY_NEEDS_UPDATE =
  "Update this Mate to read which Crew work is ready to ship.";

export const crewAskUnavailable = (mateName: string): string =>
  `${mateName} has no conversation ready to take this request.`;

export const crewAskRefused = (mateName: string): string =>
  `${mateName} could not start this request.`;

/** Crew ports (PRD §5.7), for the ports the engine reserved. */
export function crewPortsAsk(host: string, ports: ReadonlyArray<number>): string {
  const first = ports[0];
  if (ports.length === 1 && first !== undefined) {
    return `Add crew port ${first} (httpSupport) to ${host}'s dev setup in zerops.yaml, self-deploy ${host}, then make sure the new port is routed on the subdomain.`;
  }
  return `Add crew ports ${first}–${ports.at(-1)} (httpSupport) to ${host}'s dev setup in zerops.yaml, self-deploy ${host}, then make sure each new port is routed on the subdomain.`;
}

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

const FRESH_NEXT = "Its next message starts a fresh conversation.";

/**
 * What a changed job or goal does to a crewmate's conversation (the probe-22
 * fallback: a resumed session keeps the prompt it began with); `null` while
 * nothing changed.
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

/** Where a piece in a crewmate's chat came from, under its heading. */
export const CREW_TASK_WORD = "From the crew's plan";

/** Whether a dev service reaches a database (a job's *Service*); `null` is unknown, never "no". */
export function crewDevHostDatabaseWord(database: boolean | null): string {
  if (database === null) return "Database unknown";
  return database ? "Has a database" : "No database";
}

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

/** A crewmate's face on that line, as its tooltip and accessible name say it. */
export function crewFaceWord(name: string, lead: boolean): string {
  return lead ? `${name}, the lead` : name;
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

/* ------------------------------------------------------------ the crew as mini faces */

/**
 * What a crewmate's mini face after its Mate's name says it is doing, in its tooltip: its chat's
 * kind. Under a colleague's Mate (`mine` false) an ask waits on that Mate's owner, so it never
 * says "you". Nothing at rest.
 */
export function crewMiniDoingWord(kind: MateThreadKind | null, mine: boolean): string | undefined {
  switch (kind) {
    case "working":
    case "monitoring":
      return "Working";
    case "connecting":
      return "Starting";
    case "approval":
      return mine ? "Asks for your approval" : "Asks for an approval";
    case "input":
      return mine ? "Asks you something" : "Asks a question";
    case "planReady":
      return mine ? "Has a plan for you" : "Has a plan";
    case "failed":
      return "Stopped on an error";
    case "idle":
    case null:
      return undefined;
  }
}

/** A crewmate the crew's waiting list names, when its chat itself asks nothing. */
export const CREW_MINI_NEEDS_WORD = "Needs you";

/**
 * The whole crew in words, for its Mate's row's accessible name: "Crew: Ada working, Bo needs
 * you, Cy" — every crewmate, the ones folded into "+N" too.
 */
export function crewRowWords(
  minis: ReadonlyArray<{ readonly name: string; readonly state: "working" | "needs" | "idle" }>,
): string {
  const word = { working: " working", needs: " needs you", idle: "" } as const;
  return `Crew: ${minis.map((mini) => `${mini.name}${word[mini.state]}`).join(", ")}`;
}

/** Which crewmates run on a login, by name, the lead said as the lead. */
export function crewLoginRunsWord(names: ReadonlyArray<string>, lead: string | null): string {
  return `Runs: ${names
    .map((name) => (name === lead && name.toLowerCase() !== "lead" ? `${name} (lead)` : name))
    .join(", ")}`;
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
 * Who a crewmate is on the conversation's line, after its name: its role in
 * its Mate's crew, and for the lead what the lead does. A face's tooltip and
 * its accessible name say it; the name stands before it.
 */
export function crewmateRoleWords(mateName: string, kind: Crewmate["kind"] | null): string {
  if (kind === "lead") return `, ${mateName}'s lead — ${crewmateDoesWords("lead", mateName)}`;
  // Read from memory, a crewmate's role is not said: only whose crew it is in.
  return kind === null
    ? `, in ${crewPossessive(mateName)} crew`
    : `, ${CREW_KIND_WORDS[kind].toLowerCase()} in ${crewPossessive(mateName)} crew`;
}

/**
 * Whose a crewmate is and what it does, the one line under its name in its
 * empty conversation, after its Mate's small face: "Fen's lead · plans and
 * reviews the crew's work", "Builds in Fen's crew · works in its own copy of
 * Fen's code".
 */
export function crewmateWhoseLine(kind: Crewmate["kind"], mateName: string): string {
  return `${crewRoleWord(mateName, kind)} · ${crewmateDoesWords(kind, mateName)}`;
}

/** The Mate's own chat, as its face on the line says it while another chat is open. */
export const mateOwnChatWord = (mateName: string): string => `${mateName}'s own chat`;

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

/**
 * What *Try its work* opens: the crewmate's own copy of the app on its crew
 * port, or — for a writer whose app cannot run on its own — its work shown
 * at the Mate's dev address. Either way nothing of it is in the Mate's code.
 */
export function crewTryWorkLine(mateName: string, where: "own" | "dev"): string {
  return where === "own"
    ? `Opens its copy of the app. Nothing is in ${mateName}'s code yet.`
    : `Opens it at ${mateName}'s dev address. Nothing is in ${mateName}'s code yet.`;
}

/** A finished piece's result row, beside *Review*: its work tried before it goes in. */
export const CREW_TRY_IT_WORD = "Try it";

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
  return ["Runs on " + runsOn.login, runsOn.model, runsOn.effort]
    .filter((part) => part !== null)
    .join(" · ");
}

/** Durable stages, in the same words on every client. */
export function crewOperationStageWord(stage: string): string {
  switch (stage) {
    case "prepared":
      return "ready to start";
    case "legacy-state-recorded":
      return "its piece's last state recorded; the outcome is unknown";
    case "copy-rebuilt":
      return "its copy rebuilt";
    case "snapshotting-refs":
      return "its saved work recorded";
    case "inspecting-refs":
      return "its saved work checked";
    case "opening-conversation":
      return "its conversation opened";
    case "preparing-copy":
      return "its copy preparation ended";
    case "attempt-recorded":
      return "its work recorded";
    case "admitting":
    case "admitted":
      return "allowed to start";
    case "dispatching":
      return "starting its turn";
    case "dispatched":
    case "working":
      return "its turn started";
    case "committing":
      return "its preservation step ended";
    case "merging":
      return "its merge ended";
    case "setting-up":
      return "its setup ended";
    case "checking":
      return "its check ended";
    case "landing":
      return "its landing ended";
    default:
      return "its last recorded step";
  }
}

export const crewCopyAssignmentDetail = (
  copy: NonNullable<CrewAttention["copyAssignment"]>,
): string =>
  `Current copy: ${copy.currentPath ?? "none"} · Crew copy: ${copy.crewPath} · Crew copy set when the conversation opened`;
export const crewOperationDetail = (stage: string): string =>
  `Last confirmed: ${crewOperationStageWord(stage)} · Its work stays in its copy`;

/** Work the server still owns after the agent's live step ended. */
export function crewPendingOperationWord(
  operation: NonNullable<CrewAttention["operation"]>,
  mateName: string,
): string | null {
  switch (operation.stage) {
    case "dispatched":
      return null;
    case "committing":
      return "Preserving its work";
    case "inspecting-refs":
      return "Checking its saved work";
    case "checking":
      return CREW_CHECKING_ITS_WORK;
    case "merging":
      return "Preparing its work for checking";
    case "setting-up":
      return "Setting up its copy";
    case "rebuilding-copy":
      return "Rebuilding its crew copy";
    case "landing":
      return `Adding its work to ${crewPossessive(mateName)} code`;
    case "reading-landing":
      return "Checking whether its work is in the code";
    case "opening-conversation":
      return "Opening its conversation";
    case "preparing-copy":
      return CREW_COPY_READYING;
    default:
      return "Getting ready to start";
  }
}

/* ------------------------------------------------------------ the crew on the conversation's line */

/** How far the crew's run is, on the Crew tab's head: "3 of 17 in Fen's code". */
export const crewInCodeWord = (inCode: number, total: number, mateName: string): string =>
  `${String(inCode)} of ${String(total)} in ${crewPossessive(mateName)} code`;

/** Where every press on the crew stands: the Crew tab. */
export const CREW_STRIP_OPEN_TAB = "Open the Crew tab";

/** The title's lead when one was given, otherwise the whole title. */
export function crewTaskName(title: string): string {
  const colon = title.indexOf(":");
  return (colon > 0 ? title.slice(0, colon).trim() : "") || title;
}
