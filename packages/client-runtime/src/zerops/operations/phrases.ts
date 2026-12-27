/**
 * The phrase producer — English, short, second person absent (Mate speaks
 * about the project, never to it). Used for every operation kind's `voice`
 * except `bootstrap`, where the session's own `intent` wins when present —
 * zcp ships no per-call `intent` on any other tool. Always used for
 * `statusWord` / `closing`, since those are result-driven rather than
 * agent-authored.
 *
 * Never render a raw enum in a label: every raw status a card shows goes
 * through `statusWord` first.
 */
import { unknownSaying, type ProcessStatus } from "../platformStatus.ts";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";
import { isDraftHandoverCall, isSetupHandoverCall } from "@t3tools/shared/changeHandover";
import { listWords, oneOrMany, countWords } from "@t3tools/shared/listWords";

import type {
  ZeropsEnvChange,
  ZeropsOperation,
  ZeropsOperationKind,
  ZeropsOperationPhase,
  ZeropsOperationStepState,
} from "../model/types.ts";
import { standupStepRole } from "./standupStep.ts";

export function sentenceCase(raw: string): string {
  const words = raw.trim().toLowerCase().replace(/[_-]+/g, " ").split(/\s+/).filter(Boolean);
  if (words.length === 0) {
    return raw;
  }
  return [words[0]![0]!.toUpperCase() + words[0]!.slice(1), ...words.slice(1)].join(" ");
}

const DONE_RAWS: ReadonlySet<string> = new Set([
  "ACTIVE",
  "DEPLOYED",
  "FINISHED",
  "complete",
  "pass",
  "healthy",
  "mounted",
]);
const RUNNING_RAWS: ReadonlySet<string> = new Set([
  "BUILDING",
  "DEPLOYING",
  "RUNNING",
  "in_progress",
  "running",
]);
const FAILED_RAWS: ReadonlySet<string> = new Set(["FAILED", "BUILD_FAILED", "fail", "error"]);

/** A word for people, for a raw platform/tool status. Never render `raw` verbatim. */
export function statusWord(raw: string): string {
  if (DONE_RAWS.has(raw)) {
    return "Done";
  }
  if (RUNNING_RAWS.has(raw)) {
    return "Running";
  }
  if (FAILED_RAWS.has(raw)) {
    return "Failed";
  }
  if (raw === "pending" || raw.startsWith("WAITING_")) {
    return "Waiting";
  }
  if (raw === "skipped" || raw === "skip") {
    return "Skipped";
  }
  return sentenceCase(raw);
}

const UPPERCASE_TOKENS: ReadonlySet<string> = new Set(["http", "https", "url", "ssh", "db"]);

/** `service_running` → `"Service running"`, `http_root` → `"HTTP root"`. */
export function humanizeCheckName(name: string): string {
  return sentenceCase(name)
    .split(" ")
    .map((word) => (UPPERCASE_TOKENS.has(word.toLowerCase()) ? word.toUpperCase() : word))
    .join(" ");
}

/** `zerops_discover` → `"Discover"`. */
export function humanizeToolName(toolName: string): string {
  return sentenceCase(toolName.replace(/^zerops_/, ""));
}

/** A `zerops_workflow` action in the person's words: its row running, done and refused. */
export interface WorkflowActionWords {
  readonly running: string;
  readonly done: string;
  readonly refused: string;
}

/** An act in its three words: as it runs, once done, and refused. */
const act = (running: string, done: string, refused: string): WorkflowActionWords => ({
  running,
  done,
  refused,
});

/**
 * A `zerops_workflow` call by what it does, in the person's words: running, done, and refused,
 * for every action zcp's tool takes. zcp's action names are the agent's (`describe-change`), and
 * the tool's own title ("Workflow orchestration") is its MCP annotation: neither is a person's
 * word. An action not named here keeps the tool's own words.
 */
const WORKFLOW_ACTION_WORDS: Readonly<Record<string, WorkflowActionWords>> = {
  "open-change": act("Opening the Draft", "Opened the Draft", "Couldn't open the Draft"),
  "describe-change": act(
    "Describing the Draft",
    "Described the Draft",
    "Couldn't describe the Draft",
  ),
  "close-change": act("Closing the Draft", "Closed the Draft", "Couldn't close the Draft"),
  status: act(
    "Checking where the work stands",
    "Checked where the work stands",
    "Couldn't check where the work stands",
  ),
  release: act(
    "Handing over the release",
    "Handed over the release",
    "Couldn't hand over the release",
  ),
  "group-recipe": act(
    "Proposing a setup change",
    "Proposed a setup change",
    "Couldn't propose a setup change",
  ),
  complete: act("Finishing a step", "Finished a step", "Couldn't finish a step"),
  skip: act("Skipping a step", "Skipped a step", "Couldn't skip a step"),
  reset: act("Starting over", "Started over", "Couldn't start over"),
  iterate: act("Starting another round", "Started another round", "Couldn't start another round"),
  close: act("Wrapping up the work", "Wrapped up the work", "Couldn't wrap up the work"),
  resume: act(
    "Picking the work up again",
    "Picked the work up again",
    "Couldn't pick the work up again",
  ),
  list: act(
    "Looking at the work under way",
    "Looked at the work under way",
    "Couldn't look at the work under way",
  ),
  route: act(
    "Looking at ways to start",
    "Looked at ways to start",
    "Couldn't look at ways to start",
  ),
  "close-mode": act(
    "Choosing how deploys finish",
    "Chose how deploys finish",
    "Couldn't choose how deploys finish",
  ),
  "git-push-setup": act(
    "Setting up pushes to Git",
    "Set up pushes to Git",
    "Couldn't set up pushes to Git",
  ),
  "build-integration": act(
    "Setting up builds on push",
    "Set up builds on push",
    "Couldn't set up builds on push",
  ),
  "prod-ops": act("Checking production", "Checked production", "Couldn't check production"),
  "confirm-production": act(
    "Confirming production",
    "Confirmed production",
    "Couldn't confirm production",
  ),
  "adopt-local": act(
    "Taking over the local project",
    "Took over the local project",
    "Couldn't take over the local project",
  ),
  "set-default-setup": act(
    "Choosing the default setup",
    "Chose the default setup",
    "Couldn't choose the default setup",
  ),
  "record-deploy": act("Recording a deploy", "Recorded a deploy", "Couldn't record a deploy"),
  "connect-computer": act(
    "Checking your computers",
    "Checked your computers",
    "Couldn't check your computers",
  ),
};

/** Moving a part's dev service onto a dev pool: each of its steps (pool-env, retire) says it. */
const POOL_MOVE_WORDS = act(
  "Moving a part to a dev pool",
  "Moved a part to a dev pool",
  "Couldn't move a part to a dev pool",
);

/** A workflow's `start`, or a call naming its workflow alone, by the workflow it runs. */
const WORKFLOW_START_WORDS: Readonly<Record<string, WorkflowActionWords>> = {
  bootstrap: act(
    "Starting the project's setup",
    "Started the project's setup",
    "Couldn't start the project's setup",
  ),
  develop: act("Getting ready to work", "Got ready to work", "Couldn't get ready to work"),
  export: act("Exporting a service", "Exported a service", "Couldn't export a service"),
  "launch-production": act(
    "Preparing production",
    "Prepared production",
    "Couldn't prepare production",
  ),
  "pool-migrate": POOL_MOVE_WORDS,
};

/** describe-change with `handover`: the Mate hands its Draft to the person to accept. */
const HANDOVER_WORDS = act(
  "Handing over the Draft",
  "Handed over the Draft",
  "Couldn't hand over the Draft",
);

/** A hand-over aimed at the setup repository: a setup change takes none, so nothing is a Draft's. */
const SETUP_HANDOVER_WORDS: WorkflowActionWords = {
  running: "Checking the setup change",
  done: "Checked the setup change",
  refused: "Couldn't check the setup change",
};

/**
 * What a `zerops_workflow` call says by its input's action, or undefined for an action with no
 * words here. An open or describe aimed at the setup repository names the setup change, never a
 * Draft; a describe that hands the Draft over says so; a start says the workflow it starts.
 */
export function workflowActionWords(
  input: Readonly<Record<string, unknown>> | undefined,
): WorkflowActionWords | undefined {
  if (isSetupHandoverCall("zerops_workflow", input)) return SETUP_HANDOVER_WORDS;
  const action = input?.action;
  const workflow = typeof input?.workflow === "string" ? input.workflow : undefined;
  // Its hand-over, as every reader of a handover asks it: a describe that only notes is no hand-over.
  if (action === "describe-change" && isDraftHandoverCall("zerops_workflow", input))
    return HANDOVER_WORDS;
  if (action === "pool-env" || action === "retire") return POOL_MOVE_WORDS;
  // A start, or a call naming its workflow alone (export, pool-migrate), says the workflow.
  if (action === "start" || (action === undefined && workflow !== undefined))
    return workflow === undefined ? undefined : WORKFLOW_START_WORDS[workflow];
  return typeof action === "string" ? WORKFLOW_ACTION_WORDS[action] : undefined;
}

/** A literal in a sentence: a hostname with a number, a kebab name, a quote, code. */
const LITERAL = /["`=_{}<>[\]\\/]|\b[a-z][a-z0-9]*-\d|\b[a-z0-9]+(?:-[a-z0-9]+){2,}\b/u;

/**
 * A refusal's first sentence a person reads as theirs: one that names none of the call's own
 * literals (`literals`: its service, branch, action) and no other name or code of the agent's —
 * "The Draft on apppool-7 needs a picture." is the agent's, "This Mate is not linked yet." is the
 * person's. Undefined where no sentence is: the row then says nothing under its words.
 */
export function plainSentenceOf(text: string, literals: ReadonlyArray<string>): string | undefined {
  const names = literals.filter((literal) => literal.length > 1 && !/\s/u.test(literal));
  return text
    .split(/(?<=[.!?])\s+/u)
    .map((sentence) => sentence.trim())
    .find(
      (sentence) =>
        sentence.length > 0 &&
        !LITERAL.test(sentence) &&
        !names.some((name) => sentence.includes(name)),
    );
}

/** `stack.enableSubdomainAccess` → `"Enable subdomain access"` — a platform process's action, never its raw name. */
export function processActionWord(actionName: string): string {
  const action = actionName.slice(actionName.lastIndexOf(".") + 1);
  return sentenceCase(action.replace(/([a-z0-9])([A-Z])/g, "$1 $2"));
}

/**
 * A platform process (`ProcessStatusEnum`) or app-version status as every
 * card shows it — a deploy's secondary row, a process card's step, an events
 * row: the row's state, its dot's tone (the state's own, as `ProcessSteps`
 * draws it) and its word.
 */
interface PlatformStatus {
  readonly state: ZeropsOperationStepState;
  readonly tone: ServiceStatusToneId;
  readonly word: string;
}

const STATE_TONE: Readonly<Record<ZeropsOperationStepState, ServiceStatusToneId>> = {
  queued: "off",
  running: "busy",
  done: "ok",
  failed: "failed",
  skipped: "off",
};

/** `ProcessStatusEnum` in words; a cancelled process was stopped, not failed. */
const PROCESS_STATUS: Readonly<
  Record<string, { readonly state: ZeropsOperationStepState; readonly word: string }>
> = {
  PENDING: { state: "queued", word: "Queued" },
  RUNNING: { state: "running", word: "Running" },
  ROLLBACKING: { state: "running", word: "Rolling back" },
  CANCELING: { state: "running", word: "Cancelling" },
  FINISHED: { state: "done", word: "Done" },
  FAILED: { state: "failed", word: "Failed" },
  CANCELED: { state: "queued", word: "Cancelled" },
};

/** App-version states still in flight whose `statusWord` is not already "Running". */
const IN_FLIGHT_APP_VERSION_STATUSES: ReadonlySet<string> = new Set([
  "UPLOADING",
  "PREPARING_RUNTIME",
]);

export function platformStatus(raw: string): PlatformStatus {
  const known = PROCESS_STATUS[raw];
  const word = known?.word ?? statusWord(raw);
  const state: ZeropsOperationStepState =
    known?.state ??
    (word === "Failed" || /FAIL/u.test(raw)
      ? "failed"
      : word === "Done"
        ? "done"
        : word === "Running" || IN_FLIGHT_APP_VERSION_STATUSES.has(raw)
          ? "running"
          : "queued");
  return { state, tone: STATE_TONE[state], word };
}

/** A decoded process status as a step: an unknown word is neither running nor ended, so it waits. */
export function processStep(status: ProcessStatus): PlatformStatus {
  return typeof status === "string"
    ? platformStatus(status)
    : { state: "queued", tone: STATE_TONE.queued, word: unknownSaying("process", status) };
}

/**
 * An operation's tone — its card's dot and edge, and every summary of it
 * (the turn tally): running → busy, failed → failed; uncertain, or a
 * settled operation with a failed step → attention; else ok.
 */
export function operationTone(operation: {
  readonly phase: ZeropsOperationPhase;
  readonly steps: ReadonlyArray<{ readonly state: ZeropsOperationStepState }>;
}): ServiceStatusToneId {
  if (operation.phase === "running") {
    return "busy";
  }
  if (operation.phase === "failed") {
    return "failed";
  }
  if (operation.phase === "uncertain") {
    return "attention";
  }
  return operation.steps.some((step) => step.state === "failed") ? "attention" : "ok";
}

export interface OperationStatusWordContext {
  readonly resultStatus?: string | undefined;
  readonly action?: string | undefined;
  /** `devServer` only: the decoded card's own `running` field. */
  readonly running?: boolean | undefined;
  /** `process` only: what the processes it read came to, when not simply done. */
  readonly processOutcome?: "failed" | "timedOut" | "canceled" | undefined;
  /** `deploy` only: the call pushes to a git remote (`strategy: "git-push"`) — see `GIT_PUSH_LABEL`. */
  readonly gitPush?: boolean | undefined;
  /** `deploy` only: its call ended and its build runs on. */
  readonly building?: boolean | undefined;
  /** `deploy` only: somebody cancelled its build. */
  readonly cancelled?: boolean | undefined;
}

/** The status word of a deploy whose build somebody cancelled. */
export const DEPLOY_CANCELLED = "Cancelled";

/**
 * A git push that settled without a build of its own says what it did; one
 * whose build went up is "Deployed".
 */
const GIT_PUSH_DONE_WORD: Readonly<Record<string, string>> = {
  PUSHED: "Pushed",
  NOTHING_TO_PUSH: "Up to date",
};

const PROCESS_OUTCOME_WORD: Readonly<Record<"failed" | "timedOut" | "canceled", string>> = {
  failed: "Process failed",
  timedOut: "Still running",
  canceled: "Cancelled",
};

const PAST_PARTICIPLE: Readonly<Record<string, string>> = {
  delete: "Deleted",
  scale: "Scaled",
  manage: "Managed",
  env: "Updated",
};

/** A dev server call in flight, by its action — an unknown or unnamed one is only "Working". */
const DEV_SERVER_RUNNING_WORD: Readonly<Record<string, string>> = {
  start: "Starting",
  restart: "Restarting",
  stop: "Stopping",
  status: "Checking",
  logs: "Reading",
};

/** The label of a link to the project on the Zerops dashboard. */
export const OPEN_IN_ZEROPS = "Open in Platform";

/**
 * The status word for a kind × phase — the free-text word next to the status
 * dot. Never a raw platform enum.
 */
/** Kind-independent words for the outcomes no per-kind claim ever applies to. */
function settledPhaseWord(
  phase: Extract<
    ZeropsOperationPhase,
    "declined" | "stopped" | "interrupted" | "reset" | "uncertain"
  >,
): string {
  switch (phase) {
    case "declined":
      return "Declined";
    case "stopped":
      return "Stopped";
    case "interrupted":
      return "Interrupted";
    case "reset":
      return "Reset";
    case "uncertain":
      return "Unconfirmed";
  }
}

export function operationStatusWord(
  kind: ZeropsOperationKind,
  phase: ZeropsOperationPhase,
  context: OperationStatusWordContext = {},
): string {
  if (
    phase === "declined" ||
    phase === "stopped" ||
    phase === "interrupted" ||
    phase === "reset" ||
    phase === "uncertain"
  ) {
    return settledPhaseWord(phase);
  }
  if (phase === "running") {
    if (kind === "deploy" && context.building === true) {
      return "Build triggered";
    }
    if (kind === "deploy" && context.gitPush === true) {
      return "Pushing";
    }
    switch (kind) {
      case "deploy":
        return "Deploying";
      case "verify":
        return "Checking";
      case "import":
        return "Importing";
      case "mount":
        return "Mounting";
      case "subdomain":
        return context.action === "disable" ? "Disabling" : "Enabling";
      case "delete":
        return "Deleting";
      case "scale":
        return "Scaling";
      case "manage":
        return "Managing";
      case "env":
        return "Updating";
      case "devServer":
        return DEV_SERVER_RUNNING_WORD[context.action ?? ""] ?? "Working";
      case "browser":
        return "Checking";
      case "logs":
      case "events":
      case "discover":
        return "Reading";
      case "process":
        return context.action === "wait"
          ? "Waiting"
          : context.action === "cancel"
            ? "Cancelling"
            : "Checking";
      case "bootstrap":
        return "In progress";
      case "standup":
        return "Standing up";
      case "proposal":
        return "Proposing";
      case "error":
        return "Failed";
    }
  }
  if (phase === "failed") {
    switch (kind) {
      case "verify":
        return "Checks failed";
      case "import":
        return "Import failed";
      case "mount":
        return "Mount failed";
      default:
        return context.cancelled === true ? DEPLOY_CANCELLED : "Failed";
    }
  }
  // phase === "done"
  switch (kind) {
    case "deploy":
      return (
        (context.gitPush === true ? GIT_PUSH_DONE_WORD[context.resultStatus ?? ""] : undefined) ??
        "Deployed"
      );
    case "verify":
      return "Healthy";
    case "import":
      return "Imported";
    case "mount":
      return "Mounted";
    case "subdomain":
      return context.action === "disable" ? "Disabled" : "Enabled";
    case "delete":
    case "scale":
    case "manage":
    case "env":
      return PAST_PARTICIPLE[kind]!;
    case "devServer":
      if (context.action === "logs") return "Read";
      if (context.action === "stop" && context.running === false) return "Stopped";
      return context.running === false ? "Not running" : "Running";
    case "browser":
      return "Checked";
    case "logs":
    case "events":
      return "Read";
    case "discover":
      return "Listed";
    case "process":
      return context.processOutcome === undefined
        ? "Done"
        : PROCESS_OUTCOME_WORD[context.processOutcome];
    case "bootstrap":
      return "Complete";
    case "standup":
      return "Stood up";
    case "proposal":
      return "Proposed";
    case "error":
      return "Failed";
  }
}

/**
 * The status word for a phase when the result did not decode — a kind's own
 * word ("Healthy", "Deployed", "Complete", …) is a claim about what the
 * result said, and an undecoded result never said it. Same three words the
 * closing already falls back to in spirit ("Finished." / "Failed."), just as
 * a status-dot word.
 */
export function neutralStatusWord(phase: ZeropsOperationPhase): string {
  switch (phase) {
    case "running":
      return "Working";
    case "done":
      return "Done";
    case "failed":
      return "Failed";
    case "declined":
    case "stopped":
    case "interrupted":
    case "reset":
    case "uncertain":
      return settledPhaseWord(phase);
  }
}

/** An env call's verb by its action, as asked, while it runs, and done. */
const ENV_VERB: Readonly<
  Record<ZeropsEnvChange["action"], { asked: string; running: string; done: string }>
> = {
  set: { asked: "Set", running: "Setting", done: "Set" },
  delete: { asked: "Remove", running: "Removing", done: "Removed" },
  get: { asked: "Read", running: "Reading", done: "Read" },
  dotenv: { asked: "Write", running: "Writing", done: "Wrote" },
  dotenvPreview: { asked: "Read", running: "Reading", done: "Read" },
  request: { asked: "Ask for", running: "Asking for", done: "Asked for" },
  withdraw: {
    asked: "Close the request for",
    running: "Closing the request for",
    done: "Closed the request for",
  },
  // An action it does not know: neutral, never a claim of what it did.
  update: { asked: "Change", running: "Changing", done: "Changed" },
};

/**
 * That a place's variables could not be read, in the one way a Mate, the release's sheet and a
 * card say it: nothing is known of what the place holds, so nobody is asked for a value there.
 */
export const vaultUnreadWords = (place: string): string => `${place}'s vault could not be read`;

/**
 * What an env call changed and where, in a sentence: "Set 6 of the project's
 * variables", "Removed one of apidev's variables", "Set one value in its own
 * vault" (the Mate's own), "Wrote the .env for dev". Says how many when the
 * call named them, never a name or a value.
 */
export function envChangeWords(
  change: ZeropsEnvChange,
  tense: "asked" | "running" | "done" | "failed",
): string {
  const verb = ENV_VERB[change.action];
  const dotenv = change.service === undefined ? "the .env" : `the .env for ${change.service}`;
  // A request names the value it asks for, never a value: there is none.
  if (change.action === "request" && change.request !== undefined && tense === "done") {
    const { key, environment, unasked, alreadyAsked } = change.request;
    if (unasked === "alreadySet") return `${key} is in ${environment?.name ?? "the vault"} already`;
    if (unasked === "leftEmpty") return `${key} stays empty in ${environment?.name ?? "the vault"}`;
    if (unasked === "brought")
      return `Didn't ask for ${key}: the recipe brings it to ${environment?.name ?? "the vault"}`;
    if (unasked === "unread")
      return `Didn't ask for ${key}: ${vaultUnreadWords(environment?.name ?? "the project")}`;
    if (unasked === "declined") return `Didn't ask for ${key} again: it was declined`;
    if (alreadyAsked !== undefined) return `${key} is asked for already`;
  }
  const what =
    change.action === "dotenv"
      ? dotenv
      : change.action === "dotenvPreview"
        ? `what ${dotenv} would change`
        : change.action === "request" || change.action === "withdraw"
          ? (change.request?.key ?? "a value")
          : envVariablesWords(change);
  // zcp's safety gate kept it from writing over variables set by hand.
  if (tense === "done" && change.refused !== undefined) {
    const byHand =
      change.refused === 0
        ? "it holds variables set by hand"
        : oneOrMany(
            change.refused,
            "one of its variables was set by hand",
            `${change.refused} of its variables were set by hand`,
          );
    return `Didn't write ${dotenv}: ${byHand}`;
  }
  switch (tense) {
    case "asked":
      return `${verb.asked} ${what}`;
    case "running":
      return `${verb.running} ${what}`;
    case "done":
      return `${verb.done} ${what}`;
    case "failed":
      return `${verb.running} ${what} failed`;
  }
}

function envVariablesWords(change: ZeropsEnvChange): string {
  const counted = change.action === "set" || change.action === "delete";
  // The Mate's own vault, in the vault's words: its container is never named, nor called a service.
  if (change.mate === true) {
    const where = change.action === "delete" ? "from its own vault" : "in its own vault";
    return !counted || change.count === undefined || change.count === 0
      ? `values ${where}`
      : `${oneOrMany(change.count, "one value", `${change.count} values`)} ${where}`;
  }
  const owner =
    change.scope === "project"
      ? "the project's"
      : change.service === undefined
        ? "the service's"
        : `${change.service}'s`;
  if (!counted || change.count === undefined || change.count === 0) return `${owner} variables`;
  return `${change.count === 1 ? "one" : change.count} of ${owner} variables`;
}

const DELETE_SCALE_MANAGE_ENV_VOICE: Readonly<Record<string, string>> = {
  delete: "Deleting",
  scale: "Scaling",
  manage: "Managing",
};

/**
 * The opening line, in Mate's voice, when the agent did not supply its own
 * `intent`. Computed once at operation creation and never recomputed as the
 * operation settles.
 */
export function operationVoice(kind: ZeropsOperationKind, subject: string): string {
  switch (kind) {
    case "deploy":
      return `Deploying ${subject}.`;
    case "verify":
      return `Checking ${subject}.`;
    case "import":
      return `Creating ${subject}.`;
    case "mount":
      return `Mounting ${subject}.`;
    case "subdomain":
      return `Updating the subdomain of ${subject}.`;
    case "delete":
    case "scale":
    case "manage":
      return `${DELETE_SCALE_MANAGE_ENV_VOICE[kind]} ${subject}.`;
    case "env":
      return `Updating environment of ${subject}.`;
    case "devServer":
      return `Managing the dev server on ${subject}.`;
    case "browser":
      return `Checking ${subject}.`;
    case "logs":
      return `Reading the ${subject} log.`;
    case "events":
      return `Reading recent events of ${subject}.`;
    case "process":
      return `Following ${subject}.`;
    case "discover":
      return `Looking at ${subject}.`;
    case "bootstrap":
      return `Setting up ${subject}.`;
    case "standup":
      return `Standing ${subject} up.`;
    case "proposal":
      return `Proposing: ${subject}`;
    case "error":
      return `${subject} failed.`;
  }
}

interface OperationClosingContext {
  readonly host?: string | undefined;
  readonly failureCause?: string | undefined;
  readonly errorFirstLine?: string | undefined;
  readonly checksPassed?: number | undefined;
  readonly checksTotal?: number | undefined;
  readonly checksFailed?: number | undefined;
  readonly summary?: string | undefined;
  readonly createdCount?: number | undefined;
  readonly mountedCount?: number | undefined;
  readonly mountsTotal?: number | undefined;
  readonly action?: string | undefined;
  readonly message?: string | undefined;
  readonly messageFirstParagraph?: string | undefined;
  /** `devServer` only. */
  readonly hostname?: string | undefined;
  readonly port?: number | undefined;
  readonly running?: boolean | undefined;
  /** `browser` only. */
  readonly url?: string | undefined;
  readonly consoleErrorCount?: number | undefined;
  readonly pageErrorCount?: number | undefined;
  readonly failedRequestCount?: number | undefined;
}

function devServerClosing(context: OperationClosingContext): string {
  const host = context.hostname ?? "the dev server";
  if (context.action === "stop") {
    return `${host} stopped.`;
  }
  if (context.action === "logs") {
    return `Read the ${host} log.`;
  }
  if (context.running === false) {
    return `${host} did not come up.`;
  }
  return context.port !== undefined
    ? `dev server running on ${host}:${context.port}.`
    : `dev server running on ${host}.`;
}

function browserClosing(context: OperationClosingContext): string {
  const target = context.url ?? "the page";
  const counts = [
    countWords(context.consoleErrorCount ?? 0, "console error"),
    countWords(context.pageErrorCount ?? 0, "page error"),
    countWords(context.failedRequestCount ?? 0, "failed request"),
  ].join(", ");
  return `checked ${target}. ${counts}.`;
}

interface BrowserFiguresInput {
  readonly viewport?: { readonly width: number; readonly height: number };
  readonly media?: "dark" | "light";
  readonly stepCount: number;
  readonly consoleErrorCount: number;
  readonly pageErrorCount: number;
  readonly failedRequestCount: number;
  /** The walk never read the page's errors: no error figure is said, only that it did not finish. */
  readonly unfinished?: boolean;
}

/** The viewport segment — `<w>×<h>[, dark]`, `dark` alone with no known viewport, or absent entirely. */
function browserViewportSegment(input: BrowserFiguresInput): string | undefined {
  if (input.viewport !== undefined) {
    const dimensions = `${input.viewport.width}×${input.viewport.height}`;
    return input.media === "dark" ? `${dimensions}, dark` : dimensions;
  }
  return input.media === "dark" ? "dark" : undefined;
}

/**
 * A browser check's figures, beside its thumbnail —
 * `<viewport w×h>[, dark] · <n> steps · <errors> errors[ · <n> failed requests]`.
 * The page is the card's subject, so the line never repeats it. `errors`
 * folds `consoleErrorCount` and `pageErrorCount` into one figure and is
 * always said, zero included — unless the walk never read them, which says
 * "not finished" instead; failed requests are named only when there are some.
 * `browserClosing`'s text keeps all three apart.
 */
export function browserFiguresLine(input: BrowserFiguresInput): string {
  const segments = [
    browserViewportSegment(input),
    countWords(input.stepCount, "step"),
    input.unfinished === true
      ? "not finished"
      : countWords(input.consoleErrorCount + input.pageErrorCount, "error"),
    input.failedRequestCount > 0
      ? countWords(input.failedRequestCount, "failed request")
      : undefined,
  ].filter((segment): segment is string => segment !== undefined);
  return segments.join(" · ");
}

/** The caption over the live viewport while the call is in progress. */
export function browserLiveCaption(subject: string): string {
  return `Agent is verifying ${subject}.`;
}

/** The closing line, once `phase !== "running"` — outcome + the one thing the user needs. */
export function operationClosing(
  kind: ZeropsOperationKind,
  phase: Exclude<ZeropsOperationPhase, "running">,
  context: OperationClosingContext,
): string {
  if (phase === "declined") {
    return "Declined.";
  }
  if (phase === "stopped") {
    return "Stopped.";
  }
  if (phase === "interrupted") {
    return "The agent did not report a result.";
  }
  if (phase === "reset") {
    return "Reset.";
  }
  if (phase === "uncertain") {
    // A build or a process it cannot read, or a deploy the agent's client stopped waiting on.
    return kind === "deploy"
      ? "No result from the build. Check it in Platform."
      : "No result yet. Check it in Platform.";
  }
  if (phase === "failed") {
    switch (kind) {
      case "deploy":
        return context.failureCause ?? context.errorFirstLine ?? "Failed.";
      case "verify":
        return `${context.checksFailed ?? 0} of ${context.checksTotal ?? 0} checks failed.`;
      default:
        return context.errorFirstLine ?? "Failed.";
    }
  }
  // phase === "done"
  switch (kind) {
    case "deploy":
      return `${context.host ?? "The service"} is live.`;
    case "verify": {
      const n = context.checksPassed ?? context.checksTotal ?? 0;
      return oneOrMany(n, "Check passed.", `All ${n} checks passed.`);
    }
    case "import":
      return context.summary ?? `${countWords(context.createdCount ?? 0, "service")} created.`;
    case "mount":
      return `${context.mountedCount ?? 0} of ${context.mountsTotal ?? 0} services mounted.`;
    case "subdomain":
      return context.action === "disable" ? "Disabled." : "Enabled.";
    case "delete":
    case "scale":
    case "manage":
    case "env":
    case "logs":
    case "events":
    case "process":
    case "discover":
      return context.message ?? context.summary ?? "Finished.";
    case "devServer":
      return devServerClosing(context);
    case "browser":
      return browserClosing(context);
    case "bootstrap":
      return context.messageFirstParagraph ?? "Bootstrap complete.";
    case "standup":
      return context.message ?? "Finished.";
    case "proposal":
      return "Proposed.";
    case "error":
      return context.errorFirstLine ?? "Failed.";
  }
}

/**
 * A `zerops_deploy` with `strategy: "git-push"` pushes the service's commits
 * to a git remote (zcp `internal/tools/deploy_git_push.go`). It is a deploy
 * only once zcp watched the build its push triggered to ACTIVE (`DELIVERED`);
 * until then every word it wears says a push: this labels its kicker and its
 * one step, and `operationStatusWord` takes `gitPush`.
 */
export const GIT_PUSH_LABEL = "Push";

/** A git push's opening line — its `operationVoice`. */
export function gitPushVoice(subject: string): string {
  return `Pushing ${subject}.`;
}

interface GitPushDestination {
  readonly branch?: string | undefined;
  /**
   * The HQ change the pushed branch lands through, when zcp opened or found one — zcp's wire still
   * calls it `pullRequest`.
   */
  readonly pullRequest?: number | undefined;
}

/**
 * A git push's one step once it pushed, named by where its commits went — the HQ change that
 * carries them when there is one, since a Mate's own branch name is long and says less than its
 * number. Its head says it pushed ("Pushed"): the step says where, and no closing says either
 * again.
 */
export function gitPushStepLabel(destination: GitPushDestination): string {
  if (destination.pullRequest !== undefined) {
    return `${GIT_PUSH_LABEL} to change #${destination.pullRequest}`;
  }
  return destination.branch !== undefined
    ? `${GIT_PUSH_LABEL} to ${destination.branch}`
    : GIT_PUSH_LABEL;
}

/**
 * A platform operation as a step's words: running, its own voice ("Deploying
 * app"); settled, what it came to in a sentence — "Deployed app", "app is
 * healthy", "Workflow failed" — never its status word before its name
 * ("Failed Workflow", 2026-09-27).
 */
/** Names that read at a glance: a batch line names its services while they stay this short. */
const NAMED_BATCH_SERVICES = 3;
const NAMED_BATCH_CHARACTERS = 32;

/**
 * A batch deploy's services on its line: by name while that reads at a glance, else counted — its
 * rows name them (the owner, 2026-11-12, of seven names spelled out in a line: "so painfully bad").
 */
function batchSubject(operation: ZeropsOperation): string {
  const names = operation.steps.map((step) => step.label).join(", ");
  return operation.steps.length <= NAMED_BATCH_SERVICES && names.length <= NAMED_BATCH_CHARACTERS
    ? names || operation.subject
    : `${operation.steps.length} services`;
}

export function operationLineWords(operation: ZeropsOperation): string {
  const voice = operation.voice.replace(/\.$/, "");
  const { subject, statusWord } = operation;
  /** How it ended when it did not end well: no "Unconfirmed app", no "Failed app". */
  const short =
    operation.phase === "failed"
      ? operation.statusWord === DEPLOY_CANCELLED
        ? "cancelled"
        : "failed"
      : operation.phase === "uncertain"
        ? "unconfirmed"
        : undefined;
  if (operation.kind === "deploy" && operation.batch === true) {
    const services = batchSubject(operation);
    if (operation.phase === "running") return `Deploying ${services}`;
    return short === undefined ? `${statusWord} ${services}` : `Deploy to ${services} ${short}`;
  }
  if (operation.kind === "bootstrap") {
    // Its voice is the person's own wish, said once above it already: the row says what it does.
    if (operation.phase === "running") return `Setting up ${subject}`;
    // Started over, never "Reset the project": nothing that stands was touched.
    if (operation.phase === "reset") return `Started setting up ${subject} over`;
  }
  if (operation.kind === "error" || operation.phase === "running") return voice;
  const failed = operation.phase === "failed";
  switch (operation.kind) {
    case "verify": {
      // A check of every service (zcp's `all services`) says how many.
      if (subject === "all services") {
        // Only a check that passed is healthy.
        const total = operation.steps.length;
        const healthy = operation.steps.filter((step) => step.state === "done").length;
        const unhealthy = operation.steps.filter((step) => step.state === "failed").length;
        if (total === 0) {
          if (operation.phase === "done") return "All services healthy";
          return `Checks ${failed ? "failed" : statusWord.toLowerCase()}`;
        }
        const services = oneOrMany(total, "service", "services");
        if (unhealthy > 0) return `${unhealthy} of ${total} ${services} unhealthy`;
        return healthy === total && !failed
          ? `${total} ${services} healthy`
          : `${healthy} of ${total} ${services} healthy`;
      }
      return operation.phase === "done"
        ? `${subject} is healthy`
        : `${subject}: ${statusWord.toLowerCase()}`;
    }
    case "deploy": {
      if (isGitPushOnly(operation)) return `${statusWord} ${subject}`;
      // A push from one service builds another: the build's own service is what was deployed.
      const service = operation.target?.hostname ?? subject;
      return short === undefined ? `${statusWord} ${service}` : `Deploy to ${service} ${short}`;
    }
    // What it imports: the services it named, as the head of a card that says how it ended.
    case "import": {
      const services = listWords(subject.split(", "));
      return short === undefined ? `${statusWord} ${services}` : `Import of ${services} ${short}`;
    }
    case "subdomain":
      return short === undefined
        ? `${statusWord} the subdomain of ${subject}`
        : `The subdomain of ${subject} ${short}`;
    case "logs":
      return `Read the ${subject} log`;
    case "events":
      return `Read the events of ${subject}`;
    case "discover":
      return `Looked at ${subject}`;
    case "standup": {
      // A stage the call queued is the next call's, one it held back waits on
      // what did not stand up: named as coming, never counted as failed.
      const own = operation.steps.filter((step) => standupStepRole(step) === "own");
      const broke = own.find((step) => step.state === "failed");
      if (failed) {
        if (broke === undefined) return `Standing ${subject} up failed`;
        const up = own.filter((step) => step.state === "done").length;
        return `Stood up ${up} of ${own.length} · ${broke.label} failed`;
      }
      if (operation.phase !== "done") return `Standing ${subject} up ${statusWord.toLowerCase()}`;
      const building = own.filter((step) => step.state === "running").map((step) => step.label);
      const next = operation.steps
        .filter((step) => standupStepRole(step) === "next")
        .map((step) => step.label);
      return [
        `Stood ${subject} up`,
        ...(building.length === 0 ? [] : [`${listWords(building)} still building`]),
        ...(next.length === 0 ? [] : [`${listWords(next)} next`]),
      ].join(" · ");
    }
    // "Done app" read oddly (pass 35): a process it followed to its end.
    case "process":
      if (failed) return `${subject}: ${statusWord.toLowerCase()}`;
      return statusWord === "Done" ? `Followed ${subject}` : `${statusWord} ${subject}`;
    // "Complete app" read oddly too: a set-up session stands its services up.
    case "bootstrap":
      if (failed) return `${subject}: ${statusWord.toLowerCase()}`;
      if (statusWord !== "Complete") return `${statusWord} ${subject}`;
      // An adopt-route session took over what stood already (its kicker, "Adopt · …").
      return operation.kicker.startsWith("Adopt ·") ? `Adopted ${subject}` : `Stood ${subject} up`;
    // What it changed and where (the project's variables, a service's), never a value.
    case "env":
      if (operation.envChange !== undefined) {
        if (failed) return envChangeWords(operation.envChange, "failed");
        // Declined, stopped, unconfirmed: what was asked, and how it ended.
        return operation.phase === "done"
          ? envChangeWords(operation.envChange, "done")
          : `${envChangeWords(operation.envChange, "asked")}: ${statusWord.toLowerCase()}`;
      }
      return failed ? `${subject}: ${statusWord.toLowerCase()}` : `${statusWord} ${subject}`;
    case "devServer":
      // What it came to, as its pill says it: "Running app" read as work
      // still going on, under a finished bar.
      if (failed) return `Dev server on ${subject} failed`;
      if (operation.phase === "done" && devServerAction(operation) === "stop") {
        const name = operation.devServer?.name;
        return name === undefined || name === subject
          ? `Dev server stopped on ${subject}`
          : `Dev server ${name} stopped on ${subject}`;
      }
      return statusWord === "Running" || statusWord === "Not running"
        ? `Dev server ${statusWord.toLowerCase()} on ${subject}`
        : `Dev server on ${subject}`;
    // Nothing ran: the person decides on its card under the run.
    case "proposal":
      return `Proposed: ${subject}`;
    default:
      return short === undefined
        ? `${statusWord} ${subject}`
        : `${subject}: ${statusWord.toLowerCase()}`;
  }
}

/** The address a check looked at, when its subject is one. */
export function browserCheckUrl(operation: ZeropsOperation): URL | null {
  const subject = operation.subject.trim();
  return URL.canParse(subject)
    ? new URL(subject)
    : URL.canParse(`https://${subject}`) && /^[\w.-]+\.[a-z]{2,}(?:[/:]|$)/i.test(subject)
      ? new URL(`https://${subject}`)
      : null;
}

/**
 * The page a check looked at, as the person names it: the path, decoded,
 * never the query or the host — a service's front page is "/", the same way
 * its status page is "/status".
 */
export function browserCheckCaption(operation: ZeropsOperation): string {
  const url = browserCheckUrl(operation);
  if (url === null) return operation.subject.trim();
  let path: string;
  try {
    path = decodeURIComponent(url.pathname);
  } catch {
    path = url.pathname;
  }
  // A record's id in the path names nothing a person reads: "/service-stack/…", not its id.
  return path === "" ? "/" : path.split("/").map(withoutId).join("/");
}

/** A UUID, or a long run of hex. */
const HEX_ID = /^(?:[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}|[0-9a-f]{20,})$/iu;
/** A platform id: 16 or more of base64url, digits and both cases mixed (a slug is lower case). */
const MIXED_ID = /^(?=.*\d)(?=.*[a-z])(?=.*[A-Z])[\w-]{16,}$/u;

/** A path segment, or "…" where it is an opaque id. */
function withoutId(segment: string): string {
  return HEX_ID.test(segment) || MIXED_ID.test(segment) ? "…" : segment;
}

/**
 * The page a check looked at, in words: its path, the front page by name — "Checked / in the
 * browser" said the path, never the page (Milo's stress runs).
 */
export function browserPageWords(caption: string): string {
  return caption === "/" ? "the home page" : caption;
}

export function devServerAction(operation: ZeropsOperation): string {
  return operation.devServer?.action ?? "";
}

/**
 * A deploy call that only pushed to git, or found nothing to push: its one
 * step is the push. A push whose build zcp watched carries the build's steps
 * and is a deploy like any other.
 */
export function isGitPushOnly(operation: ZeropsOperation): boolean {
  return (
    operation.kind === "deploy" &&
    operation.strategy === "git-push" &&
    operation.steps.length === 1 &&
    operation.steps[0]!.id === "push"
  );
}
