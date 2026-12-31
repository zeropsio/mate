/**
 * A new Mate's setup as its own server tells it: the facts `GET /setup.json`
 * reports, and the rule that starts the stand-up here rather than in a browser.
 *
 * Pure. `ZeropsSetup` gathers the facts — zcp's status file
 * (`ZCP_STATUS_FILE`), who asked for the stand-up (HQ), who signed an agent in
 * here, the Mate's link to HQ, the durable stand-up record — and these
 * functions decide what they mean.
 *
 * The document is public, so it carries steps and times only: no names, no
 * error text, no ids (the setup contract, pass 28).
 *
 * @module zeropsSetupSteps
 */
import {
  wakeId as wakeIdOf,
  type ConversationAgent,
  type ConversationId,
  type StandUpHeadline,
  type StandUpVerdict,
  type WakeId,
  type ZeropsAgentAuth,
  type ZeropsAgentId,
  type ZeropsUserId,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Hash from "effect/Hash";

import type { HqRun } from "@t3tools/shared/hqChanges";
import { turnRefusal } from "@t3tools/shared/zeropsAgentAuth";

import type { HqStanding } from "./ZeropsHqLink.ts";
import type { ProjectSigners } from "./ZeropsProjectSigners.ts";
import type { RuntimesState, StandUpState, ZcpProcess, ZcpStatus } from "./ZeropsZcpStatus.ts";

/* ------------------------------------------------------------ the stand-up */

const STAND_UP_ID_PREFIX = "mate-standup-";

/**
 * The stand-up's command and message ids: the same for a send resumed after a restart, so its
 * wake is found again (`wakeHeld`), and the prefix the client draws the ask as a quiet line by.
 */
export const standUpCommandIds = (threadId: string, attempt = 1) => {
  const id = `${STAND_UP_ID_PREFIX}${threadId}-${attempt}`;
  return { commandId: id, messageId: id };
};

/** The order an agent is chosen in when a person signed in more than one. */
const AGENT_ORDER: ReadonlyArray<ZeropsAgentId> = ["claude-code", "codex", "antigravity", "grok"];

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

/** zcp's runs once `status` was read: the ones it gives, else the ones `held` (spec-mate §1.0a). */
export const heldRuns = (
  held: ReadonlyArray<HqRun> | undefined,
  status: ZcpStatus | null,
): ReadonlyArray<HqRun> | undefined => status?.runs ?? held;

/**
 * The wake key of a verdict's hand-over: the same for the same verdict of the same stand-up call
 * (its start and its rows), so pressing again arms no second turn; a new call's or a changed
 * verdict's is new, and so is each `attempt` after one that never reached the agent.
 */
const verdictWakeKey = (startedAt: string, verdict: StandUpVerdict, attempt: number): string =>
  `mate-standup-verdict-${startedAt}-${(Hash.string(JSON.stringify(verdict)) >>> 0).toString(16)}${attempt === 1 ? "" : `~${attempt}`}`;

/** What the engine says of the run a wake started (`MateEngine.runOf`). */
type RunOf = (asked: { readonly wakeId: WakeId }) => Effect.Effect<
  | {
      readonly end: { readonly kind: string; readonly reason?: unknown } | null;
      readonly reachedAgent: boolean | "unknown";
    }
  | undefined
>;

/** Why a hand-over's turn that ended before it reached the agent handed nothing over. */
export const neverStartedWords = (end: { readonly kind: string; readonly reason?: unknown }) =>
  `The agent's turn ended before it started: ${typeof end.reason === "string" ? end.reason : end.kind}`;

/**
 * Where a verdict's hand-over stands in its conversation, by the runs its wakes started: the one
 * answer a press goes by and every screen shows. `went` once a run waits, works or reached the
 * agent; else `next` is the wake a press arms, and `words` why the last one handed nothing over.
 */
export const verdictHandOver = (
  runOf: RunOf,
  conversationId: ConversationId,
  startedAt: string,
  verdict: StandUpVerdict,
) =>
  Effect.gen(function* () {
    let words: string | null = null;
    for (let attempt = 1; ; attempt += 1) {
      const key = verdictWakeKey(startedAt, verdict, attempt);
      const wakeId = wakeIdOf(conversationId, "standup", key);
      const run = yield* runOf({ wakeId });
      if (run === undefined) return { kind: "open" as const, next: { key, wakeId }, words };
      if (run.end === null || run.reachedAgent !== false)
        return { kind: "went" as const, settled: run.reachedAgent !== false };
      words = neverStartedWords(run.end);
    }
  });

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

type SetupStepId = "container" | "git" | "runtimes" | "signin" | "standup";

interface SetupStep {
  readonly id: SetupStepId;
  readonly state: string;
  /** When the step reached its state, RFC 3339; empty when not known. */
  readonly at: string;
  /**
   * Why a waiting stand-up waits, where the server knows ({@link StandUpWait}); why the Git
   * access failed ({@link GitAccess}).
   */
  readonly reason?: StandUpWait["reason"] | StandUpShort | "refused" | "send_failed";
  /** HQ's refusal of the project's key, its close reason, with `not_linked` or `refused`. */
  readonly code?: string;
}

/**
 * Why a stand-up ended short: its zcp MCP process provably gone while zcp's word was `running`;
 * its own turn over while zcp waited for the call that builds the stages — development stands,
 * the stages were not built.
 */
type StandUpShort = "process_gone" | "stage_not_built";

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
 * The Mate's Git access. The Mate's Git presents the project's key, so access is granted since
 * `at`, when HQ first admitted that key on the link, and failed where HQ refused it, its close
 * reason the code.
 */
export type GitAccess =
  | { readonly state: "done"; readonly at: string }
  | { readonly state: "waiting" }
  | {
      readonly state: "failed";
      readonly reason: "refused" | "not_linked";
      readonly code?: string;
    };

/**
 * The Mate's Git access from where it stands with its HQ. `at` is latched by the caller, so a link
 * lost later takes nothing back. A Mate with no link 30 seconds after its server started reports
 * `not_linked`; a later link still completes the step.
 */
export const gitAccessOf = (
  standing: HqStanding,
  at: string | undefined,
  elapsedMs: number,
): GitAccess => {
  if (at !== undefined) return { state: "done", at };
  if (standing.kind === "not-linked" && standing.refusal !== undefined)
    return { state: "failed", reason: "refused", code: standing.refusal };
  return elapsedMs >= 30_000 ? { state: "failed", reason: "not_linked" } : { state: "waiting" };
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
  /** The Mate's Git access, as the link stands ({@link gitAccessOf}). */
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
   * else settled as never due (nobody asked, or the conversation was under way); `"unread"` when
   * the server cannot read it now: then the stand-up says `unknown`, never waiting.
   */
  readonly record:
    | "unread"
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
  const ownTurnRuns =
    facts.record !== "unread" && facts.record?.ran === true && facts.standUpTurn === "running";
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
  return {
    id: "standup",
    state,
    at: state === "running" ? standup.callStartedAt : standup.endedAt,
  };
};

const standUpStep = (facts: SetupFacts): SetupStep | null => {
  const standup = facts.status?.standup;
  // zcp's own stand-up says itself; the server's record and its turns are not its.
  if (standup?.verdict !== undefined) return verdictStep(standup.verdict, standup);
  if (facts.record === "unread") return { id: "standup", state: "unknown", at: "" };
  if (facts.record?.failed === true)
    return { id: "standup", state: "failed", at: facts.record.startedAt, reason: "send_failed" };
  const zcp = zcpStandUpState(facts);
  // Settled as never due: nothing ran here, so nothing is done — unless zcp ran one.
  if (facts.record !== undefined && !facts.record.ran) {
    return zcp === undefined ? { id: "standup", state: "none", at: "" } : zcpStep(zcp, "");
  }
  if (facts.record === undefined) {
    if (zcp !== undefined) return zcpStep(zcp, standup?.callStartedAt ?? "");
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
    (ended ? standup?.endedAt : standup?.callStartedAt) || (ended ? "" : facts.record.startedAt);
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
