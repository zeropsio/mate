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
import { AGENT_OWNERSHIP_RECOVERY_LABEL, ZEROPS_AGENT_NAMES } from "../agentSignIn.ts";
import { statusLabel } from "../statusWords.ts";
import { crewShowsMoney, crewShowsPlan, type CrewMeter } from "./crewMeter.ts";
import type {
  CrewAttention,
  CrewCommandResult,
  CrewHost,
  CrewLaneSummary,
  CrewLogin,
  CrewRefusalReason,
  CrewRun,
  CrewRunOptions,
  CrewSnapshot,
  CrewTask,
  Crewmate,
} from "@t3tools/contracts";
import { quoteWords } from "@t3tools/shared/messagePreview";
import { listWords } from "@t3tools/shared/listWords";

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

/**
 * The mode line while nobody works and something waits on the person, run or not: the need word
 * `phaseWords.ts` owns (`NEEDS_YOU_WORD`), which this zone cannot import.
 */
export const CREW_WAITING_ON_YOU = "Needs you";

/** The mode line while no run is on and someone works: finished work waits for your review. */
export const CREW_WORKING_WITH_YOU = "Working with you";

/** The mode line, and the crew card, while a crewmate's copy is still being made. */
export const CREW_COPIES_READYING = "Getting the copies ready";

/** A run's line once every piece is in: its lead finishes it and the Mate opens a Draft. */
export const crewLeadFinishesWords = (lead: string, mate: string): string =>
  `${lead} finishes the run, then ${mate} opens a Draft`;

/** A run with every piece in whose lead stopped short of finishing it: the finish is the reader's. */
export const crewLeadLeftFinishWords = (lead: string, mate: string): string =>
  `Everything is in, and ${lead} left the finish to you: finish the run and ${mate} opens a Draft`;

/** The mode line while a run ends. */
export const CREW_WRAPPING_UP = "Wrapping up";

/**
 * A run as it goes, by what it is at: "Working on its own" while a crewmate works, "Needs you"
 * while nobody does and something waits on the person, "On its own" between turns. Where it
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
  /** What it is of, beside its figure: "Time", "Spent", "Claude plan". */
  readonly label: string;
  /** Its figure after that label: "1 h 12 m of 8 h", "$6.40 of $20", "35 %". */
  readonly figure: string;
  /** Where a plan's use stops, said after its figure: "stops at 80 %"; `null` for none. */
  readonly stops: string | null;
  /** How far it is, 0 to 1; `null` for a limit it has none of. */
  readonly used: number | null;
  /** Where it stops, 0 to 1, for a limit that stops short of its whole: the plan's. */
  readonly stop: number | null;
  /** It reached where it stops. */
  readonly reached: boolean;
}

const LIMIT_LABEL = { money: "Spent", time: "Time" } as const;

/**
 * A plan as a limit's label names it: "your Claude plan" is "Claude plan", "your AI subscription"
 * "AI subscription" — never "Plan" alone, which reads as the crew's plan of pieces beside it.
 */
export const crewPlanLabel = (plan: string = NEUTRAL_PLAN): string => {
  const bare = plan.replace(/^your /u, "");
  return bare.charAt(0).toUpperCase() + bare.slice(1);
};

/**
 * A limit a run under way nears, said once it has used most of it (`CREW_LIMIT_NEAR` of the
 * whole, or of where a plan's use stops) and not yet reached it: "Time is nearly up: 7 h 40 m of
 * 8 h"; `null` while every limit is far, or one was reached (the run's pause says that).
 */
export function crewLimitNearWords(parts: ReadonlyArray<CrewRunLimitPart>): string | null {
  const near = parts.find(
    (part) =>
      !part.reached && part.used !== null && part.used >= CREW_LIMIT_NEAR * (part.stop ?? 1),
  );
  if (near === undefined) return null;
  switch (near.kind) {
    case "time":
      return `Time is nearly up: ${near.figure}`;
    case "money":
      return `The money is nearly spent: ${near.figure}`;
    case "plan":
      return `${near.label} is nearly at its stop: ${near.figure}${near.stops === null ? "" : `, ${near.stops}`}`;
  }
}

/** The share of a limit used from which the run's card says it nears it. */
export const CREW_LIMIT_NEAR = 0.8;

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
        ? {
            kind: "money",
            words: `${spent} spent`,
            label: LIMIT_LABEL.money,
            figure: spent,
            stops: null,
            used: null,
            stop: null,
            reached: false,
          }
        : {
            kind: "money",
            words: `${spent} of ${dollars(budgetUsd)}`,
            label: LIMIT_LABEL.money,
            figure: `${spent} of ${dollars(budgetUsd)}`,
            stops: null,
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
      label: crewPlanLabel(plan),
      figure: `${Math.round(run.usagePercent)} %`,
      stops: stopAtUsagePercent === null ? null : `stops at ${stopAtUsagePercent} %`,
      used: run.usagePercent / 100,
      stop: stopAtUsagePercent === null ? null : stopAtUsagePercent / 100,
      reached: stopAtUsagePercent !== null && run.usagePercent >= stopAtUsagePercent,
    });
  }
  parts.push(
    timeLimitHours === "unlimited"
      ? {
          kind: "time",
          words: time,
          label: LIMIT_LABEL.time,
          figure: time,
          stops: null,
          used: null,
          stop: null,
          reached: false,
        }
      : {
          kind: "time",
          words: `${time} of ${timeLimitHours} h`,
          label: LIMIT_LABEL.time,
          figure: `${time} of ${timeLimitHours} h`,
          stops: null,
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

/** When a paused run stopped, as its line says it: today its time, earlier its day. */
function stoppedAt(at: string | undefined, nowMs: number): string | null {
  const atMs = at === undefined ? Number.NaN : Date.parse(at);
  if (Number.isNaN(atMs)) return null;
  return STOPPED_DATE.format(atMs) === STOPPED_DATE.format(nowMs)
    ? STOPPED_TIME.format(atMs)
    : STOPPED_DAY.format(atMs);
}

const STOPPED_TIME = new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit" });
const STOPPED_DAY = new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric" });
const STOPPED_DATE = new Intl.DateTimeFormat(undefined, { dateStyle: "short" });

/**
 * Why a run stopped working on its own, as the crew card and its mode line say it: the state with
 * its time ("Stopped 1:47 PM"), then the limit it reached. A plan is named as its meter names it
 * ("Claude plan"), never "your plan"; its time running out says what it spent — and nothing about
 * money when that comes to less than a cent.
 */
export function crewStoppedWords(
  run: Pick<
    CrewRun,
    "reason" | "reasonDetail" | "spentUsd" | "usagePercent" | "options" | "pausedAt"
  >,
  nowMs: number,
  plan: string = NEUTRAL_PLAN,
): string {
  const { budgetUsd, timeLimitHours, stopAtUsagePercent } = run.options;
  const when = stoppedAt(run.pausedAt, nowMs);
  const stopped = when === null ? "Stopped" : `Stopped ${when}`;
  switch (run.reason) {
    case "budget":
      return budgetUsd === "unlimited"
        ? `${stopped}: it spent ${dollars(run.spentUsd, true)}`
        : `${stopped}: it spent its ${dollars(budgetUsd)}`;
    case "time": {
      const why =
        timeLimitHours === "unlimited"
          ? stopped
          : timeLimitHours === 1
            ? `${stopped}: its hour is up`
            : `${stopped}: its ${timeLimitHours} hours are up`;
      return Math.round(run.spentUsd * 100) === 0
        ? why
        : `${why}. It spent ${dollars(run.spentUsd, true)}.`;
    }
    case "usage": {
      const percent = Math.round(run.usagePercent ?? stopAtUsagePercent ?? 0);
      return `${stopped}: ${crewPlanLabel(plan)} at ${percent} %`;
    }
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
  keepGoing: "Keep going…",
  tryAgain: "Try again",
} as const;

export const CREW_MODE_PRESS_LINES = {
  letItWork: "It carries on without asking, within your limits.",
  stop: "Everyone stops where they are. Their work is kept.",
  /** Stop on a run for a Board task: HQ ends the task at the stop. */
  stopTask: "Everyone stops where they are. Their work is kept; its Board task moves to Stopped.",
  keepGoing: "More money or time, and it carries on.",
  tryAgain: "It carries on where it stopped.",
} as const;

/** The crew run card's presses: each label, and what it does as its tooltip says it. */
export const CREW_RUN_PRESS = {
  /** A builder with no crew port: its service gets more, which the Mate declares. */
  addPorts: "Add crew ports",
  addPortsLine: (host: string) =>
    `Reserves a crew port on ${host} and asks your Mate to add it to run.ports in zerops.yaml; ${host} needs a redeploy before a builder can use it.`,
  start: "Start the crew…",
  startAgain: "Start again",
  startLine: "Opens the run's limits; Start there begins it.",
  stop: "Stop",
  stopLine: "Ends the run; what the builders made stays in their copies.",
  /** Stop on a run for a Board task: HQ ends the task at the stop. */
  stopTaskLine: "Ends the run and moves its Board task to Stopped; what the builders made stays.",
  stopStartLine: "Ends the start; nothing was built yet.",
  /** On a run that stopped or ended with pieces left: a new run on them, its limits picked first. */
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
  resume: "Resume",
  resumeLine: "The crew goes on where it was.",
  goOn: "Keep going…",
  goOnLine: "Opens the run's limits to raise them; the crew goes on.",
  changes: "See the changes",
  changesLine: "Opens the change the run made.",
  retry: (who: string) => `Ask ${who} to try again`,
  retryLine: (who: string, piece: string) => `Queues ${piece} again for ${who}.`,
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

const NEUTRAL_PLAN = "your AI subscription";

/**
 * The plan whose limit the usage stop watches, by the crewmates' drivers: the one plan they all
 * run on — Claude's, ChatGPT's for Codex, Cursor's — else, across agents or for an agent that names
 * no plan, "your AI subscription". `undefined`: a crewmate whose agent is not read yet.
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

/** The tab's ···, a crewmate's ··· and its ⌄ on the conversation's line: each press. */
/** Why Give it a task gave nothing, where no source answered in words of its own. */
export const CREW_GIVE_REFUSED = {
  taskGone: "That task is no longer on the Board for this Mate.",
  boardUnwritable: "The Board can't be reached yet. Try again in a moment.",
  noMain: (mate: string) =>
    `${crewPossessive(mate)} main conversation hasn't loaded yet. Try again in a moment.`,
  /** HQ never answered the take, so the crew let the task go. */
  unanswered: "HQ didn't answer, so the crew let the task go. Take it again.",
} as const;

/** A crew's steps: its set-up's, its run's, and what their presses do on click. */
export const CREW_PROCESS_WORDS = {
  created: "Crew created",
  setUp: "Set up",
  /** A builder's copy that failed, as its set-up's step says it. */
  copyFailed: (builder: string, reason: string | undefined) =>
    reason === undefined || reason.trim() === ""
      ? `${builder}'s copy failed.`
      : `${builder}'s copy: ${reason.trim()}`,
  giveTask: "Give it a task",
  acceptPlanTip: "The crew starts building from this plan.",
  acceptPieceTip: (builder: string) =>
    `Adds this piece to the task's work. ${builder} moves to the next piece.`,
  changePieceTip: (builder: string) => `Write what to change. ${builder} keeps working on it.`,
  /** A piece its reviewer sent back, back with its builder: added as it stands, against the verdict. */
  acceptAnyway: "Accept it anyway",
  /** What Ask <builder> to change it leaves in that crewmate's composer, for the person to finish. */
  changeAbout: (piece: string) => `In "${piece}", change: `,
  /** A question the crew's lead asks the person. */
  leadAsks: (lead: string) => `${lead} asks`,
  /** The field a written answer goes in. */
  answerField: "Your answer",
  /** A handed piece's line in its builder's conversation, by where it stands. */
  pieceBuilding: (builder: string) => `${builder} is building it`,
  /** Built: it waits for its owner's Accept, the reader's ("you") or another's by name. */
  pieceBuilt: (owner: string) =>
    `Built, waits for ${owner === "you" ? "your" : `${owner}'s`} Accept`,
  /** A reviewer of the crew has a built piece: its Accept waits on them. */
  pieceReviewing: (reviewer: string) => `${reviewer} is reviewing it`,
  /** A piece in the task's work, said on its row before when it went in. */
  pieceDone: "Done",
  /** Ends a run whose pieces are all in: its lead's own act, the person's where it has none. */
  finishRun: "Finish",
  finishRunTip: (mate: string) => `Ends the crew's run with every piece in. ${mate} opens a Draft.`,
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
 * What stopped a piece, by the crew's row that says so: the one word its row ends in. A check
 * failed only where a check ran; a builder whose turn ended without a report stopped mid-way. Its
 * keys are every standing that stops a piece (`crewRunStanding` places a piece with one as broke).
 */
export const CREW_BROKE_WORDS = {
  "check-failed": "Check failed",
  stalled: "Stopped mid-way",
  interrupted: "Interrupted",
  parked: "Stopped",
  "cant-start": "Couldn't start",
  conflict: "Clashes",
  "dependency-gone": "Held up",
  "dependency-elsewhere": "Held up",
} as const satisfies Partial<Record<CrewAttention["kind"], string>>;

/** A standing that stops a piece. */
export type CrewBrokeKind = keyof typeof CREW_BROKE_WORDS;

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
      return { word: CREW_BROKE_WORDS[kind], detail: crewNeedSentence(row, crew, mateName) };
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

/** A reviewer's verdict on a piece, as its run's line says it: "Theo accepts it: tidy.", "You sent it back." */
export function crewReviewVerdictWords(
  review: { readonly verdict: "accept" | "reject"; readonly note: string },
  reviewer: string | null,
): string {
  const who = reviewer ?? "You";
  const act = review.verdict === "accept" ? "accepts it" : "sent it back";
  const note = review.note.trim();
  return note === "" ? `${who} ${act}.` : `${who} ${act}: ${clause(note)}`;
}

/** Why a built piece's Accept waits, beside it: "Theo is reviewing it", "Pax is working on it". */
export function crewAcceptWaitsWords(
  waits:
    | { readonly kind: "reviewing"; readonly names: ReadonlyArray<string> }
    | { readonly kind: "working"; readonly name: string },
): string {
  return waits.kind === "reviewing"
    ? `${listWords(waits.names)} ${waits.names.length === 1 ? "is" : "are"} reviewing it`
    : `${waits.name} is working on it`;
}

/**
 * A builder's ask to show its work on the shared dev site that lapsed unanswered, and what it goes
 * on with: "Theo's ask to show on the shared dev site lapsed: it carries on with Pot size."
 */
export const crewClaimLapsedWords = (name: string, next: string | null): string =>
  `${crewPossessive(name)} ask to show on the shared dev site lapsed${
    next === null ? "." : `: it carries on with ${crewTaskName(next)}.`
  }`;

/** A builder at work with no crew port: "No port for Theo: appdev has 2 crew ports". */
export const crewNoPortWords = (name: string, host: string, ports: number): string =>
  `No port for ${name}: ${host} has ${ports} crew ${ports === 1 ? "port" : "ports"}`;

/**
 * The ask to the Mate that declares the crew ports *Add crew ports* reserved: each in run.ports of
 * the service's zerops.yaml setup, then a redeploy, which a builder's app needs before it can use one.
 */
export const crewPortsAsk = (host: string, ports: ReadonlyArray<number>): string =>
  `Add crew ${ports.length === 1 ? "port" : "ports"} ${listWords(ports.map(String))} to run.ports of ${host}'s setup in zerops.yaml, then redeploy ${host}, so each of the crew's builders gets a port of its own.`;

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

const LIMIT_LIFTS = new Intl.DateTimeFormat(undefined, {
  month: "short",
  day: "numeric",
  hour: "numeric",
  minute: "2-digit",
});

/**
 * Whose plan a usage-limit row says is used up, and until when: "Claude Code's plan is used up
 * until Dec 16, 3:00 AM". The row's face names the crewmate.
 */
export function crewLimitWords(limit: { readonly resetsAt: string | null }, agent: string): string {
  const used = `${agent}'s plan is used up`;
  return limit.resetsAt === null
    ? used
    : `${used} until ${LIMIT_LIFTS.format(Date.parse(limit.resetsAt))}`;
}

/**
 * The presses of a crewmate's usage-limit row: its work on another agent, which it runs on from
 * then on; or, once its own plan has room again, on the same agent.
 */
export const CREW_LIMIT_PRESS = {
  on: (agent: string) => `Continue on ${agent}`,
  onLine: (name: string, agent: string) =>
    `${name} runs on ${agent} from now on and goes on with its work, in a new conversation.`,
  again: "Continue",
  againLine: (name: string, agent: string) =>
    `${agent} has room again: ${name} goes on with its work.`,
} as const;

/**
 * What a crewmate's need asks of the reader, by its kind: the phrase every list of what waits says
 * it in ("Accept Theo's work", "Theo wants the shared dev site") and the one word its row ends in.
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
    return { phrase: `Accept ${crewPossessive(name)} work`, word: CREW_RUN_PRESS.review };
  if (need.kind === "chat" || need.row === "question")
    return { phrase: `Answer ${name}`, word: "Answer" };
  switch (need.row) {
    case "plan":
      return { phrase: `Accept ${crewPossessive(name)} plan`, word: "See plan" };
    case "ready-to-land":
      return { phrase: `Accept ${crewPossessive(name)} work`, word: CREW_RUN_PRESS.review };
    case "show-on-dev":
      return { phrase: crewShowOnDevAsk(name), word: CREW_ROW_VERBS.letIt };
    case "landing-wait":
    case "review-wait":
      return { phrase: `Help ${name}`, word: "Accept" };
    case "nothing-planned":
      return { phrase: `Tell ${name} what to do next`, word: "Reply" };
    // Its agent's plan is used up: where it is answered, its work goes on with another agent.
    case "usage-limit":
      return { phrase: `Continue ${crewPossessive(name)} work`, word: "Continue" };
    default:
      return { phrase: `Help ${name}`, word: "Fix" };
  }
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
    case "usage-limit":
      return row.limit === undefined
        ? "Its agent's plan is used up."
        : `${crewLimitWords(
            row.limit,
            crewLimitAgent(
              row.limit,
              crew.crewmates.find((crewmate) => crewmate.handle === row.handle)?.login,
            ),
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
      // A review whose piece is done with: the row names the piece.
      if (gone === undefined && row.text !== null)
        return `${row.text.trim()} is done, so there's nothing left to review.`;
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
  change: "How much it may spend, and for how long.",
} as const;

/** A planned piece that waits for another: "after Season clock on the server". */
export const crewAfterWord = (title: string): string => `after ${title}`;

/**
 * What Accept lets the crew do, said before the button: the limits it runs
 * under — the run's, or the last run's — or, with no run yet, that Accept asks.
 */
export function crewPlanStartLine(
  options: Pick<CrewRunOptions, "budgetUsd" | "timeLimitHours" | "stopAtUsagePercent"> | null,
  meter: CrewMeter,
  plan: string = NEUTRAL_PLAN,
): string {
  if (options === null) {
    return crewShowsMoney(meter)
      ? "Accept asks how much it may spend and for how long."
      : "Accept asks for how long it may work.";
  }
  const limits = crewLimitClauses(options, meter, plan);
  return limits === null
    ? "Accepting lets the crew work on its own, with no limits."
    : `Accepting lets the crew work on its own: ${limits}.`;
}

/* ------------------------------------------------------------ in the Mate's code */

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
  youTip: "With nobody in Reviews, a finished piece comes to you",
  create: "Create crew",
  createTip: "Makes a working copy for each builder. About a minute.",
  /** A new crew's Cancel: nothing of it was written. */
  cancel: "Cancel",
  /** A free crew's one press, where its task will stand: it opens the Board's tasks. */
  give: CREW_PROCESS_WORDS.giveTask,
  /** Give it a task, off: a crew nobody leads cannot plan a task. */
  giveOff: "Add a lead first",
  /** The Board has nothing untaken this crew could be given. */
  giveNone: "Nothing on the Board to give",
  openBoard: "Open the Board",
  /** A standing crew's builders' copies are being made. */
  settingUp: "Setting up",
  /** The crew's name, edited in place. */
  nameField: "Its name",
  namePlaceholder: "Crew's name",
  edit: "Edit",
  removeCrew: "Remove crew",
  removeCrewOff: "A crew with a task cannot be removed",
  remove: "Remove",
  keepIt: "Keep it",
  /** The press after the last crew that adds another. */
  newCrew: "New crew",
  /** The Crew tab of a Mate with no crew. */
  noCrew: "No crew yet",
  /** A ghost seat's menu: someone the Mate has no crewmate for yet. */
  newCrewmate: "New crewmate…",
  /** Under a crewmate the Mate proposes that it does not have yet. */
  proposedNew: "New",
  /**
   * Over the values one task holds, wherever a task is given: on its card as a crew is proposed for
   * it, on Give it a task, and on the Board's Take. A crew takes many tasks and each one stops at
   * its own spend and hours, so a crew's own surfaces say none.
   */
  mayUse: "This task may use",
  /** What each task holds, as the values row says it. */
  noLimit: "No limit",
  /** What it asks first, said on its switch: the lead's plan waits for the person's Accept. */
  asksFirst: "Lead asks before building",
  asksFirstTip: "The lead shows you its plan and builds once you accept it",
  /** *Lead asks before building* off, where the values are said rather than set (the Board's Take). */
  startsWithoutAsking: "Builds without asking",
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
  createAndStartTip: "Makes the crew, a working copy for each builder, and starts this task on it",
  /** A crew that stands, offered for the task. */
  startWith: (crew: string) => `Start with ${crew}`,
  startWithTip: (crew: string) => `${crew} takes this task now`,
  /** The same press on a crew that works: the task waits its turn. */
  startWithNextTip: (crew: string) => `${crew} takes this task after the one it works on`,
  /** Under the limits of a task offered to a crew at work. */
  waitsTurn: (crew: string) => `${crew} starts it once the task it works on is done.`,
  /** Opens the proposed crew in the Crew tab, where its seats and jobs are changed. */
  editCrew: "Edit crew",
  /** The press taken, before the crew answers. */
  creating: (crew: string) => `Creating ${crew}`,
  starting: (crew: string) => `Starting ${crew}`,
  /** Its builders' copies of the code, while they are made: the card's progress. */
  settingUp: "Setting up",
  copyStep: (builder: string, index: number, total: number) =>
    total === 1
      ? `Making ${crewPossessive(builder)} copy of the code`
      : `Making ${crewPossessive(builder)} copy of the code · ${String(index + 1)} of ${String(total)}`,
  planning: "Planning",
  /** A crew nobody builds in: its lead plans and builds nothing, so it is offered no task. */
  noBuilder: "Nobody builds in this crew. Add a builder before it takes a task.",
  /** A crew nobody leads: nobody plans the task or hands out its pieces. */
  noLead: "Nobody leads this crew. Add a lead before it takes a task.",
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
  /** The panel's folds. */
  pieces: "Pieces",
  used: "Used",
} as const;

/** A Mate too old to name a new crew, in New crew's place: "Update Opal to make a new crew". */
export const crewUpdateToMake = (mateName: string): string =>
  `Update ${mateName} to make a new crew`;
/** Its press, which opens where the Mate is updated. */
export const crewUpdateMatePress = (mateName: string): string => `Update ${mateName}`;

/** What a crew made without a name is called: "Crew", and the Mate's next ones "Crew 2", "Crew 3". */
export const crewDefaultName = (count: number): string => (count === 1 ? "Crew" : `Crew ${count}`);

/** Create crew, off: "Add a lead first", "Add a lead and a builder first". */
export const crewCreateOff = (missing: ReadonlyArray<"lead" | "writer">): string =>
  `Add ${missing.map((kind) => (kind === "lead" ? "a lead" : "a builder")).join(" and ")} first`;

/** "Up to $20 on each task"; "No spend limit on each task". */
export const crewBudgetTip = (budget: number | "unlimited"): string =>
  budget === "unlimited" ? "No spend limit on each task" : `Up to $${budget} on each task`;

/** "Up to 4 hours on each task"; "No time limit on each task". */
export const crewHoursTip = (hours: number | "unlimited"): string =>
  hours === "unlimited"
    ? "No time limit on each task"
    : `Up to ${hours} ${hours === 1 ? "hour" : "hours"} on each task`;

/** "$20", "4 h", or "No limit": a value as its picker shows it. */
export const crewBudgetWord = (budget: number | "unlimited"): string =>
  budget === "unlimited" ? CREW_WORDS.noLimit : `$${budget}`;
export const crewHoursWord = (hours: number | "unlimited"): string =>
  hours === "unlimited" ? CREW_WORDS.noLimit : `${hours} h`;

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
    failed: reason === undefined ? "Set-up failed" : `Set-up failed: ${reason}`,
  };
  return `${name} · ${seat} · ${words[corner]}`;
};

/**
 * A crew that holds a Board task, as the task's row, sheet and folded Up next row say it: "Check at
 * work", "Check · Accept Theo's work", "Up next for Docs, after Check", "Up next for Docs".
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
export function crewNamesWords(names: ReadonlyArray<string>): string {
  if (names.length <= 3) return listWords(names);
  return `${names.slice(0, 2).join(", ")} and ${names.length - 2} others`;
}

/**
 * Remove crew's question, asked on the crew's line beside Remove and Keep it: with the crewmates
 * no other crew seats, who go from the Mate with it (`crewmatesOnlyHere`).
 */
export function crewRemoveAsk(
  leaving: ReadonlyArray<string>,
  /** The work not landed that goes with it (`crewWorkDroppedWithCrew`). */
  drops: ReadonlyArray<{ readonly kind: "piece" | "copy"; readonly name: string }> = [],
): string {
  const who =
    leaving.length === 0
      ? ""
      : ` ${crewNamesWords(leaving)} ${leaving.length === 1 ? "goes" : "go"} with it.`;
  const work = drops.map((drop) =>
    drop.kind === "piece" ? crewTaskName(drop.name) : `${crewPossessive(drop.name)} copy`,
  );
  const lost =
    work.length === 0
      ? ""
      : ` ${listWords(work)}, not landed, ${work.length === 1 ? "is" : "are"} dropped too.`;
  return `Remove this crew?${who}${lost}`;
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
  line: `${mateName} puts the crew's last work into a Draft, so the crew can start on main.`,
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
  /** Why Open conversation is off: "Pax hasn't worked in Guestbook crew yet". */
  noConversation: (name: string, crewName: string | null): string =>
    `${name} hasn't worked in ${crewNamed(crewName)} yet`,
  clear: "Clear its conversation",
  removeFrom: (crewName: string | null): string => `Remove from ${crewNamed(crewName)}`,
  seat: "Seat",
  /** Why Leads is off: "Ines leads this crew". */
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
export const crewRemoveConfirm = (name: string, last: boolean): string =>
  last ? `Remove ${name} for good? ${name} is in no other crew.` : `Remove ${name} from the crew?`;

/** Removing a crewmate whose work not finished goes with it: "Pot size goes with Kip. Remove Kip from the crew?" */
export const crewRemoveDropsWorkConfirm = (
  name: string,
  work: ReadonlyArray<string>,
  last: boolean,
): string =>
  `${listWords(work.map(crewTaskName))} ${work.length === 1 ? "goes" : "go"} with ${name}. ${crewRemoveConfirm(name, last)}`;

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
  // An unknown crewmate's detail is only its handle: plumbing, never the person's words.
  if (said === "" || reason === "unknown-crewmate") return `${REFUSALS[reason]}.`;
  if (reason === "copy-refused") return said;
  if (reason === "invalid-definition") return `${REFUSALS[reason]}: ${sentence(said)}`;
  return sentence(said);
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

/** *Ask Fen to commit them*: a local commit that pushes nothing, so the crew's work can go in. */
export function crewCommitEditAsk(paths: ReadonlyArray<string>): string {
  return paths.length > 1
    ? `Commit my edits to ${listWords(paths)} locally, without pushing: the crew's work waits to go into your code.`
    : `Commit my edit to ${listWords(paths)} locally, without pushing: the crew's work waits to go into your code.`;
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
      : `Include my confirmed edits in ${listWords(delivery.dirtyPaths)}. Leave other local edits alone.`;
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

/** Under the crew's new task in its lead's chat: the task the lead plans, not a piece of a plan. */
export const CREW_GOAL_WORD = "The crew's new task";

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

/** Why *Try it* is off, beside it, in the person's words: what stands in the way and what frees it. */
export function crewTryOffWords(why: "no-address" | "dev-taken" | "working", name: string): string {
  switch (why) {
    case "no-address":
      return `${name}'s work has no address to open yet: it opens here once its app answers.`;
    case "dev-taken":
      return "Dev shows another crewmate's work now: try this once that's done.";
    case "working":
      return `${name} is working: try it once ${name}'s turn ends.`;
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

/** How many of a run's pieces its card counts: "1 of 3 pieces", "0 of 1 piece". */
export const crewPiecesCount = (inCode: number, total: number): string =>
  `${String(inCode)} of ${String(total)} ${total === 1 ? "piece" : "pieces"}`;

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
