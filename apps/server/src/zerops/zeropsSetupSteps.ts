/**
 * A new Mate's setup as its own server tells it: the facts `GET /setup.json`
 * reports, and the rule that starts the stand-up here rather than in a browser.
 *
 * Pure. `ZeropsSetup` gathers the facts — zcp's status file
 * (`ZCP_STATUS_FILE`), who asked for the stand-up (HQ), who signed an agent in
 * here, the Mate's link to HQ and its Git credential, the durable stand-up record — and these
 * functions decide what they mean.
 *
 * The document is public, so it carries steps and times only: no names, no
 * error text, no ids (the setup contract, pass 28).
 *
 * @module zeropsSetupSteps
 */
import {
  type ConversationAgent,
  StandUpHeadline,
  StandUpRowKind,
  StandUpRowState,
  ZcpErrorClass,
  ZeropsCopyStatus,
  ZeropsVersionRun,
  type StandUpRow,
  type StandUpVerdict,
  type ZeropsAgentAuth,
  type ZeropsAgentId,
  type ZeropsUserId,
} from "@t3tools/contracts";
import * as Hash from "effect/Hash";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { StageHalfRuns } from "@t3tools/shared/mateLink";
import { turnRefusal } from "@t3tools/shared/zeropsAgentAuth";

import type { HqStanding } from "./ZeropsHqLink.ts";
import type { ProjectSigners } from "./ZeropsProjectSigners.ts";

/* ------------------------------------------------------------ the stand-up */

/** The ask, word for word, as the browser has sent it (`apps/web/src/zerops/mateStandUp.ts`). */
export const STAND_UP_MESSAGE = "Stand up development of the project.";

const STAND_UP_ID_PREFIX = "mate-standup-";

/**
 * The stand-up's command and message ids: the same for a send resumed after a restart, which the
 * engine takes once (its receipts), and the prefix the client draws the ask as a quiet line by.
 */
export const standUpCommandIds = (threadId: string, attempt = 1) => {
  const id = `${STAND_UP_ID_PREFIX}${threadId}-${attempt}`;
  return { commandId: id, messageId: id };
};

/** The order an agent is chosen in when a person signed in more than one. */
const AGENT_ORDER: ReadonlyArray<ZeropsAgentId> = [
  "claude-code",
  "codex",
  "antigravity",
  "grok",
  "cursor",
];

/**
 * The agents a turn of `userId`'s may start on, by D6's own gate (`turnRefusal`), the one the
 * stand-up's run is admitted by: one they signed in here, or one on a token the project holds,
 * which runs for anybody.
 */
export const standUpAgents = (
  agents: ReadonlyArray<ZeropsAgentAuth>,
  signers: ProjectSigners,
  userId: ZeropsUserId,
): ReadonlyArray<ZeropsAgentId> =>
  AGENT_ORDER.filter((agentId) => {
    const agent = agents.find((row) => row.agentId === agentId);
    return (
      agent !== undefined &&
      turnRefusal({ agent, signer: signers[agentId], person: userId }) === undefined
    );
  });

export type StandUpDecision =
  /**
   * On the agent its asker's conversation is given (`mainConversationAgent`): one they may run
   * (`standUpAgents`), else one Mate signs nobody in to that is ready and runs for anybody.
   */
  | { readonly kind: "start"; readonly userId: ZeropsUserId; readonly agent: ConversationAgent }
  /** Nobody asked yet, or the asker has no agent to run. */
  | { readonly kind: "wait" }
  /** This server has a record of one: started here or by a browser. */
  | { readonly kind: "done" }
  /** zcp stood the pooled parts up itself and wrote its verdict: the server starts none. */
  | { readonly kind: "zcp" }
  /** The main conversation was spoken in before: its stand-up happened elsewhere. */
  | { readonly kind: "spoken" };

/**
 * Whether to start the stand-up now — never where zcp wrote its verdict, its own stand-up — when
 * asked for by someone with an agent to run, never twice, and never into a conversation already
 * under way.
 */
export const standUpDecision = (input: {
  readonly recorded: boolean;
  readonly requestedBy: ZeropsUserId | undefined;
  /** The agent the asker's conversation is given (`mainConversationAgent`); none they may run. */
  readonly agent: ConversationAgent | undefined;
  readonly spoken: boolean;
  /**
   * zcp's verdict on its own stand-up (`ZcpStatus.standup.verdict`): where it wrote one, zcp is
   * the stand-up's one starter (proposal B-5); a tier without a pooled part has none.
   */
  readonly verdict: StandUpVerdict | undefined;
}): StandUpDecision => {
  if (input.recorded) return { kind: "done" };
  if (input.verdict !== undefined) return { kind: "zcp" };
  if (input.requestedBy === undefined || input.agent === undefined) return { kind: "wait" };
  return input.spoken
    ? { kind: "spoken" }
    : { kind: "start", userId: input.requestedBy, agent: input.agent };
};

/* ------------------------------------------------------------ zcp's status file */

export type RuntimesState = "none" | "pending" | "importing" | "done" | "failed";
export type StandUpState = "idle" | "running" | "done" | "failed";
export type StandUpServiceStep = "build" | "deploy" | "verify";
export type StandUpServiceState = "pending" | "running" | "done" | "failed";

export interface StandUpService {
  readonly hostname: string;
  readonly step: StandUpServiceStep;
  readonly state: StandUpServiceState;
  readonly processId: string;
  readonly at: string;
  readonly error: string;
}

/**
 * The zcp MCP server running a stand-up: its PID and its start time, which tells it from a later
 * process under the same PID (`/proc/<pid>/stat`'s field 22; empty where zcp could not read it).
 */
export interface ZcpProcess {
  readonly pid: number;
  readonly start: string;
}

/** `ZCP_STATUS_FILE`, version 1, as far as this build reads it. */
export interface ZcpStatus {
  /** The copy sets zcp has read, independent of any conversation. */
  readonly copies?: ZeropsCopyStatus | undefined;
  readonly runs?: ReadonlyArray<ZeropsVersionRun> | undefined;
  /** What each stage half runs; `undefined` where zcp has not said, or said it unreadably. */
  readonly preview?: StageHalfRuns | undefined;
  readonly runtimes:
    | {
        /** A state this build does not know reads as `undefined`. */
        readonly state: RuntimesState | undefined;
        readonly startedAt: string;
        readonly endedAt: string;
      }
    | undefined;
  readonly standup:
    | {
        readonly state: StandUpState | undefined;
        readonly phase: string;
        readonly startedAt: string;
        /**
         * When the call now running it began: a later call's start for a section it goes on
         * with (the stage call's); `startedAt` from a zcp that stamps none.
         */
        readonly callStartedAt: string;
        readonly endedAt: string;
        readonly error: string;
        readonly services: ReadonlyArray<StandUpService>;
        /** Its process; `undefined` from a zcp that names none. */
        readonly process: ZcpProcess | undefined;
        /** The pooled stand-up's verdict; `undefined` where zcp wrote none (no pooled part). */
        readonly verdict: StandUpVerdict | undefined;
      }
    | undefined;
}

const RUNTIMES_STATES: ReadonlyArray<RuntimesState> = [
  "none",
  "pending",
  "importing",
  "done",
  "failed",
];
const STAND_UP_STATES: ReadonlyArray<StandUpState> = ["idle", "running", "done", "failed"];
const SERVICE_STEPS: ReadonlyArray<StandUpServiceStep> = ["build", "deploy", "verify"];
const SERVICE_STATES: ReadonlyArray<StandUpServiceState> = ["pending", "running", "done", "failed"];

const VERDICT_HEADLINES = StandUpHeadline.literals;
const ROW_KINDS = StandUpRowKind.literals;
const ROW_STATES = StandUpRowState.literals;
const ERROR_CLASSES = ZcpErrorClass.literals;

const record = (value: unknown): Record<string, unknown> | undefined =>
  typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
const text = (value: unknown): string => (typeof value === "string" ? value : "");
const oneOf = <T extends string>(values: ReadonlyArray<T>, value: unknown): T | undefined =>
  (values as ReadonlyArray<unknown>).includes(value) ? (value as T) : undefined;

const readService = (value: unknown): StandUpService | undefined => {
  const row = record(value);
  const step = oneOf(SERVICE_STEPS, row?.["step"]);
  const state = oneOf(SERVICE_STATES, row?.["state"]);
  const hostname = text(row?.["hostname"]);
  if (row === undefined || step === undefined || state === undefined || hostname === "") {
    return undefined;
  }
  return {
    hostname,
    step,
    state,
    processId: text(row["processId"]),
    at: text(row["at"]),
    error: text(row["error"]),
  };
};

const readVerdictRow = (value: unknown): StandUpRow | undefined => {
  const row = record(value);
  const kind = oneOf(ROW_KINDS, row?.["kind"]);
  const state = oneOf(ROW_STATES, row?.["state"]);
  const hostname = text(row?.["hostname"]);
  if (row === undefined || kind === undefined || state === undefined || hostname === "") {
    return undefined;
  }
  const errorClass = oneOf(ERROR_CLASSES, row["class"]);
  return {
    hostname,
    kind,
    commit: text(row["commit"]),
    state,
    appVersionId: text(row["appVersionId"]),
    processId: text(row["processId"]),
    ...(errorClass === undefined ? {} : { class: errorClass }),
    cause: text(row["cause"]),
    next: text(row["next"]),
  };
};

/**
 * The verdict as zcp wrote it; `undefined` where it wrote none, or one whose headline this build
 * does not know — a row this build cannot read is left out, never guessed.
 */
const readVerdict = (value: unknown): StandUpVerdict | undefined => {
  const verdict = record(value);
  const headline = oneOf(VERDICT_HEADLINES, verdict?.["headline"]);
  if (verdict === undefined || headline === undefined) return undefined;
  return {
    headline,
    rows: (Array.isArray(verdict["rows"]) ? verdict["rows"] : []).flatMap((row) => {
      const read = readVerdictRow(row);
      return read === undefined ? [] : [read];
    }),
  };
};

const readProcess = (value: unknown): ZcpProcess | undefined => {
  const row = record(value);
  const pid = row?.["pid"];
  if (typeof pid !== "number" || !Number.isSafeInteger(pid) || pid <= 0) return undefined;
  return { pid, start: text(row?.["start"]) };
};

const decodeCopyStatus = Schema.decodeUnknownOption(ZeropsCopyStatus);
const decodeVersionRuns = Schema.decodeUnknownOption(Schema.Array(ZeropsVersionRun));
const decodePreview = Schema.decodeUnknownOption(StageHalfRuns);

/** zcp's preview set once `status` was read: the one it gives, else the one `held` (spec-mate §1.0a). */
export const heldPreview = (
  held: StageHalfRuns | undefined,
  status: ZcpStatus | null,
): StageHalfRuns | undefined => status?.preview ?? held;

/**
 * zcp's status file, tolerantly: unknown fields are ignored, and a file of
 * another version is not read at all — a field a reader may ignore arrives
 * within the version, one it must understand with a bump.
 */
export const parseZcpStatus = (raw: unknown): ZcpStatus | undefined => {
  const file = record(raw);
  if (file === undefined || file["version"] !== 1) return undefined;
  const runtimes = record(file["runtimes"]);
  const standup = record(file["standup"]);
  return {
    copies: Option.getOrUndefined(decodeCopyStatus(file["copies"])),
    runs: Option.getOrUndefined(decodeVersionRuns(file["runs"])),
    preview: Option.getOrUndefined(decodePreview(file["preview"])),
    runtimes:
      runtimes === undefined
        ? undefined
        : {
            state: oneOf(RUNTIMES_STATES, runtimes["state"]),
            startedAt: text(runtimes["startedAt"]),
            endedAt: text(runtimes["endedAt"]),
          },
    standup:
      standup === undefined
        ? undefined
        : {
            state: oneOf(STAND_UP_STATES, standup["state"]),
            phase: text(standup["phase"]),
            startedAt: text(standup["startedAt"]),
            callStartedAt: text(standup["callStartedAt"]) || text(standup["startedAt"]),
            endedAt: text(standup["endedAt"]),
            error: text(standup["error"]),
            services: (Array.isArray(standup["services"]) ? standup["services"] : []).flatMap(
              (service) => {
                const read = readService(service);
                return read === undefined ? [] : [read];
              },
            ),
            process: readProcess(standup["process"]),
            verdict: readVerdict(standup["verdict"]),
          },
  };
};

/**
 * The wake key of a verdict's hand-over: the same for the same verdict of the same run (its
 * section's start and its rows), so pressing again arms no second turn; a new run's or a changed
 * verdict's is new.
 */
export const verdictWakeKey = (startedAt: string, verdict: StandUpVerdict): string =>
  `mate-standup-verdict-${startedAt}-${(Hash.string(JSON.stringify(verdict)) >>> 0).toString(16)}`;

/**
 * zcp's failed verdict as the ask an agent turn carries: every row as zcp wrote it — a failed
 * row's class, cause, evidence and next step verbatim — never reworded or re-derived here.
 */
export const verdictAsk = (verdict: StandUpVerdict): string =>
  [
    "zcp's stand-up of this Mate's pooled parts failed. Its verdict, as zcp wrote it:",
    ...verdict.rows.flatMap((row) => [
      `- ${row.hostname} (${row.kind}${row.commit === "" ? "" : `, commit ${row.commit}`}): ${row.state}${row.class === undefined ? "" : ` [${row.class}]`}${row.cause === "" ? "" : ` — ${row.cause}`}`,
      ...(row.appVersionId === "" && row.processId === ""
        ? []
        : [
            `  App version ${row.appVersionId || "none"}, build-and-deploy process ${row.processId || "none"} (its build log is the evidence).`,
          ]),
      ...(row.next === "" ? [] : [`  Next: ${row.next}`]),
    ]),
    "Find the cause of each failed row and fix it as its next step says.",
  ].join("\n");

/**
 * The process of a stand-up the file says runs: the one whose end, provably gone, is the
 * stand-up's death. `undefined` when none runs, or zcp names none.
 */
export const runningStandUpProcess = (status: ZcpStatus | undefined): ZcpProcess | undefined =>
  status?.standup?.state === "running" ? status.standup.process : undefined;

/**
 * A section zcp started this long before or after a call is still that call's: the call's time is
 * the agent's, the section's zcp's, and the two clocks and the call's way to zcp differ.
 */
export const SECTION_SKEW_MS = 5_000;

/** A `zerops_standup` call an agent of this server made: where, in which turn, when it started. */
export interface StandUpCall {
  readonly threadId: string;
  readonly turnId: string | undefined;
  readonly startedAt: string;
}

/**
 * The call whose turn zcp's stand-up section waits on: one of `calls` (in the order they started)
 * started it — within {@link SECTION_SKEW_MS} of its `startedAt` — and the latest call since goes
 * on with it (the stage call of a section a first call left waiting). `undefined` where no call
 * the server saw started it: an agent outside the server ran it, or none of it is known.
 */
export const sectionCall = (
  status: ZcpStatus | undefined,
  calls: ReadonlyArray<StandUpCall>,
): StandUpCall | undefined => {
  const started = Date.parse(status?.standup?.startedAt ?? "");
  if (!Number.isFinite(started)) return undefined;
  const since = calls.filter((call) => Date.parse(call.startedAt) >= started - SECTION_SKEW_MS);
  const wroteIt = since.some((call) => Date.parse(call.startedAt) <= started + SECTION_SKEW_MS);
  return wroteIt ? since.at(-1) : undefined;
};

/**
 * A process's start time from its `/proc/<pid>/stat` line, as zcp reads it: field 22, counted
 * after the last `)` — the command before it may hold spaces and parentheses. `undefined` for a
 * line that does not read.
 */
export const procStartTime = (stat: string): string | undefined => {
  const close = stat.lastIndexOf(")");
  if (close < 0) return undefined;
  // Field 3 (the state) is the first after the command; field 22 is the 20th from there.
  return stat
    .slice(close + 1)
    .trim()
    .split(/\s+/)[22 - 3];
};

/* ------------------------------------------------------------ the document */

export type SetupStepId = "container" | "git" | "runtimes" | "signin" | "standup";

interface SetupStep {
  readonly id: SetupStepId;
  readonly state: string;
  /** When the step reached its state, RFC 3339; empty when not known. */
  readonly at: string;
  /**
   * Why a waiting stand-up waits, where the server knows ({@link StandUpWait}); why the Git
   * access failed ({@link GitAccess}).
   */
  readonly reason?:
    | StandUpWait["reason"]
    | StandUpShort
    | "refused"
    | "credential_unavailable"
    | "send_failed";
  /** HQ's refusal of the project's key, its close reason, with `not_linked` or `refused`. */
  readonly code?: string;
}

/**
 * Why a stand-up ended short: its zcp MCP process provably gone while zcp's word was `running`;
 * its own turn over while zcp waited for the call that builds the stages — development stands,
 * the stages were not built.
 */
export type StandUpShort = "process_gone" | "stage_not_built";

/**
 * Why a stand-up nothing started waits, as far as the server knows: HQ has not sent the Mate, with
 * HQ's refusal of the project's key where it refused it. A stand-up asked for waits on its
 * asker's sign-in, which the sign-in step says.
 */
export type StandUpWait = { readonly reason: "not_linked"; readonly code?: string };

/**
 * Why a stand-up nothing started waits, from where the Mate stands with its HQ: not linked — a
 * Mate whose container holds no key yet included — with HQ's refusal or the withheld dial as its
 * code.
 */
export const standUpWaitOf = (hq: HqStanding): StandUpWait | undefined => {
  if (hq.kind === "linked") return undefined;
  const code = hq.refusal ?? hq.withheld;
  return code === undefined ? { reason: "not_linked" } : { reason: "not_linked", code };
};

/**
 * The Mate's Git access: the credential HQ sends down the link, which reaches its application's
 * repositories there. Granted once the Mate holds it, since `at`; on its way until
 * then; failed where HQ refused the project's key, its close reason the code.
 */
export type GitAccess =
  | { readonly state: "done"; readonly at: string }
  | { readonly state: "waiting" }
  | {
      readonly state: "failed";
      readonly reason: "refused" | "credential_unavailable";
      readonly code?: string;
    };

export interface SetupDocument {
  readonly version: 1;
  readonly at: string;
  readonly steps: ReadonlyArray<SetupStep>;
}

interface SetupFacts {
  readonly now: string;
  /** When this server started: the container is up. */
  readonly startedAt: string;
  /** The Mate's Git access, as HQ's credential and the link stand. */
  readonly git: GitAccess;
  /** zcp's status file; `undefined` when absent (an older zcp) or unreadable. */
  readonly status: ZcpStatus | undefined;
  /** Who asked for the stand-up, by the Mate's birth record at HQ. */
  readonly requestedBy: string | undefined;
  /** Why a stand-up nothing started waits, where nobody's sign-in is what it waits on. */
  readonly standUpWait: StandUpWait | undefined;
  /** When the asker's sign-in — anybody's, when nobody asked — was first seen recorded. */
  readonly signinAt: string | undefined;
  /**
   * The durable record of the stand-up: `ran`, started here or by a browser;
   * else settled as never due (nobody asked, or the conversation was under way).
   */
  readonly record:
    | {
        readonly startedAt: string;
        readonly ran: boolean;
        /** Claimed, its send not confirmed out yet: its turn may not exist yet. */
        readonly claimed?: boolean;
        /** Dispatch/admission failed before its ask went out. */
        readonly failed?: boolean;
      }
    | undefined;
  /**
   * HQ's record of the Mate, which carries its ask from the write that made it (audit B3), names
   * nobody who asked: a Mate with no stand-up to run (a New project's first).
   */
  readonly nobodyAsked?: boolean;
  /** Steps this server cannot say: left out of the document rather than guessed. */
  readonly unknown?: ReadonlyArray<"signin" | "standup">;
  /**
   * The recorded stand-up's own turn — the one its ask started, never a later one: whether it
   * runs, or how it ended; `undefined` where it is not read (no record that ran, its thread gone).
   */
  readonly standUpTurn: "running" | "done" | "failed" | undefined;
  /** The process zcp names as running its stand-up is provably gone ({@link runningStandUpProcess}). */
  readonly standUpProcessGone: boolean;
  /**
   * The turn of the call zcp's section waits on ({@link sectionCall}) — the recorded stand-up's,
   * a re-run's, or one nothing recorded: whether it runs, or how it ended; `undefined` where no
   * call of the server's started the section, or its turn is not found.
   */
  readonly sectionTurn: "running" | "done" | "failed" | undefined;
}

const RUNTIMES_STEP: Readonly<Record<RuntimesState, string>> = {
  none: "none",
  pending: "waiting",
  importing: "running",
  done: "done",
  failed: "failed",
};

const runtimesStep = (status: ZcpStatus | undefined): SetupStep => {
  const runtimes = status?.runtimes;
  if (runtimes?.state === undefined) return { id: "runtimes", state: "unknown", at: "" };
  const state = RUNTIMES_STEP[runtimes.state];
  const at =
    state === "done" || state === "failed"
      ? runtimes.endedAt
      : state === "running"
        ? runtimes.startedAt
        : "";
  return { id: "runtimes", state, at };
};

interface ZcpStandUp {
  readonly state: Exclude<StandUpState, "idle">;
  readonly short?: StandUpShort;
}

/**
 * What zcp's stand-up section says of the whole stand-up. A zcp before its stage-call fix ends
 * its first call `done` and leaves the stage halves `pending` for a second call; while the
 * stand-up this server recorded still runs its own turn, that is not the stand-up's end. Anywhere
 * else — a stand-up settled as never due, its own turn over or not read — zcp's word stands: a
 * newer zcp keeps its section `running` between the two calls itself.
 *
 * zcp's `running` is not its word once the owners of its end have answered: its MCP process is
 * provably gone, or — waiting in the `stage` phase for the call that builds the stages, no half
 * running — the turn of the call it waits on is over ({@link sectionCall}), which zcp cannot see.
 */
const zcpStandUpState = (facts: SetupFacts): ZcpStandUp | undefined => {
  const standup = facts.status?.standup;
  const state = standup?.state;
  if (state !== "running" && state !== "done" && state !== "failed") return undefined;
  if (state === "running" && facts.standUpProcessGone)
    return { state: "failed", short: "process_gone" };
  const awaitsStageCall =
    standup!.phase === "stage" && !standup!.services.some((service) => service.state === "running");
  if (
    state === "running" &&
    awaitsStageCall &&
    (facts.sectionTurn === "done" || facts.sectionTurn === "failed")
  )
    return { state: "failed", short: "stage_not_built" };
  const halvesLeft = standup!.services.some((service) => service.state === "pending");
  const ownTurnRuns = facts.record?.ran === true && facts.standUpTurn === "running";
  return { state: state === "done" && halvesLeft && ownTurnRuns ? "running" : state };
};

const zcpStep = (zcp: ZcpStandUp, at: string): SetupStep =>
  zcp.short === undefined
    ? { id: "standup", state: zcp.state, at }
    : { id: "standup", state: zcp.state, at: "", reason: zcp.short };

/**
 * The public step of zcp's verdict, its headline only: building and "ready to work" run on — the
 * stages are not built yet — done is done, failed failed. Its rows name services and causes, which
 * only the signed-in feed carries (`subscribeZeropsStandUpVerdict`).
 */
const VERDICT_STEP: Readonly<Record<StandUpHeadline, "running" | "done" | "failed">> = {
  building: "running",
  ready: "running",
  done: "done",
  failed: "failed",
};

const verdictStep = (
  verdict: StandUpVerdict,
  standup: NonNullable<ZcpStatus["standup"]>,
): SetupStep => {
  const state = VERDICT_STEP[verdict.headline];
  return { id: "standup", state, at: state === "running" ? standup.startedAt : standup.endedAt };
};

const standUpStep = (facts: SetupFacts): SetupStep | null => {
  const standup = facts.status?.standup;
  // zcp's own stand-up says itself; the server's record and its turns are not its.
  if (standup?.verdict !== undefined) return verdictStep(standup.verdict, standup);
  if (facts.record?.failed === true)
    return { id: "standup", state: "failed", at: facts.record.startedAt, reason: "send_failed" };
  const zcp = zcpStandUpState(facts);
  // Settled as never due: nothing ran here, so nothing is done — unless zcp ran one.
  if (facts.record !== undefined && !facts.record.ran) {
    return zcp === undefined ? { id: "standup", state: "none", at: "" } : zcpStep(zcp, "");
  }
  if (facts.record === undefined) {
    if (zcp !== undefined) return zcpStep(zcp, standup?.startedAt ?? "");
    // Nothing asked and nothing started: a Mate with no stand-up to run, as HQ's record says.
    if (facts.nobodyAsked === true) return { id: "standup", state: "none", at: "" };
    return { id: "standup", state: "waiting", at: "", ...facts.standUpWait };
  }
  // zcp's word, else its own turn's; with neither — its thread gone, its turn not found, and a
  // zcp that writes nothing — the server cannot say, and says nothing rather than running for good.
  const state = zcp?.state ?? facts.standUpTurn;
  // Claimed and not sent yet, its turn is still to come; only a stand-up confirmed out whose turn
  // is gone leaves the step out.
  if (state === undefined)
    return facts.record.claimed === true ? { id: "standup", state: "waiting", at: "" } : null;
  const ended = state === "done" || state === "failed";
  const at =
    (ended ? standup?.endedAt : standup?.startedAt) || (ended ? "" : facts.record.startedAt);
  return zcp === undefined ? { id: "standup", state, at } : zcpStep({ ...zcp, state }, at);
};

const gitStep = (git: GitAccess): SetupStep => {
  switch (git.state) {
    case "done":
      return { id: "git", state: "done", at: git.at };
    case "waiting":
      return { id: "git", state: "waiting", at: "" };
    case "failed":
      return {
        id: "git",
        state: "failed",
        at: "",
        reason: git.reason,
        ...(git.code === undefined ? {} : { code: git.code }),
      };
  }
};

export const setupDocument = (facts: SetupFacts): SetupDocument => ({
  version: 1,
  at: facts.now,
  steps: (
    [
      { id: "container", state: "done", at: facts.startedAt },
      gitStep(facts.git),
      runtimesStep(facts.status),
      facts.signinAt === undefined
        ? { id: "signin", state: "waiting", at: "" }
        : { id: "signin", state: "done", at: facts.signinAt },
      standUpStep(facts),
    ] satisfies ReadonlyArray<SetupStep | null>
  ).filter(
    (step): step is SetupStep =>
      step !== null && !(facts.unknown ?? []).some((id) => id === step.id),
  ),
});
