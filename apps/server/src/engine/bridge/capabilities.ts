/**
 * The six-driver matrix as data (`orch-rewrite/round2/drivers.md` §1). Each
 * row is what the adapter does today, unchanged; a driver change that turns a
 * bridge inference into a driver fact flips its row here.
 */
import type { BridgeDriver, DriverCapabilities } from "./spi3.ts";

const ACP_HOLDS_THE_TURN = {
  sendReturns: "on-turn-end",
  // The adapters carry steer code, but each send awaits the whole prompt and
  // ProviderService holds a per-thread lane around it: a follow-up waits for
  // the turn's end and opens a turn of its own.
  steer: "none",
  steerTaken: false,
  selfTurns: false,
  closedSendUndelivered: false,
  keepsLogin: false,
  usage: { context: false, spend: false },
  // ACP cancels a session's prompt, never one task in it.
  stopsWork: false,
  responses: "none",
  continuation: "prompted",
  // apply*AcpModelSelection on every send.
  modelOptions: "per-turn",
  startContext: "message",
} as const;

export const DRIVER_CAPABILITIES: Readonly<Record<BridgeDriver, DriverCapabilities>> = {
  claudeAgent: {
    sendReturns: "on-accept",
    steer: "native",
    // Its command lifecycle says when the model took a steer; interrupt cancels the rest.
    steerTaken: true,
    // interruptTurn closes the session: the CLI, every helper and shell die.
    interrupt: { confirmedByAgent: false, closesSession: true },
    // Query.stopTask: the task's own end follows, `stopped`.
    stopsWork: true,
    crashTerminal: "driver",
    selfTurns: true,
    closedSendUndelivered: true,
    usageLimit: { typed: true, parksTurn: true, resetTime: true },
    keepsLogin: false,
    usage: { context: true, spend: true },
    backgroundWork: "full",
    questions: "structured",
    responses: "tool-calls",
    resume: "session-id",
    continuation: "prompted",
    // Effort through applyFlagSettings on the next send; fast mode and thinking need a session.
    modelOptions: "adapter",
    // Its SessionStart hook (`claudeThreadProfile`) adds the state packet.
    startContext: "hook",
  },
  codex: {
    sendReturns: "on-accept",
    // A turn/start while a turn runs joins it, answered with that turn's id (codex 0.179, live).
    steer: "native",
    // Its item comes as Codex takes the words, never as its model reads them.
    steerTaken: false,
    interrupt: { confirmedByAgent: true, closesSession: false },
    // A child is a thread of its own: turn/interrupt on it leaves the parent's turn running.
    stopsWork: true,
    // An app-server exit gives session.exited and no turn end.
    crashTerminal: "bridge",
    selfTurns: false,
    closedSendUndelivered: false,
    usageLimit: { typed: true, parksTurn: false, resetTime: false },
    // The app-server reads auth.json as it starts and never again (codex 0.179, two logins).
    keepsLogin: true,
    usage: { context: true, spend: false },
    // Child agents are reported, but never their end.
    backgroundWork: "partial",
    questions: "structured",
    responses: "none",
    resume: "thread-resume",
    // Resume keeps an interrupted turn's state, so an empty native turn can go on.
    continuation: "native",
    // Reasoning and routing go per turn; contextWindow needs thread configuration.
    modelOptions: "adapter",
    // Its SessionStart hook (`codexGateHook`) adds the state packet.
    startContext: "hook",
  },
  grok: {
    ...ACP_HOLDS_THE_TURN,
    // The adapter ends the turn itself; later events of that turn are dropped.
    interrupt: { confirmedByAgent: false, closesSession: false },
    crashTerminal: "driver",
    usageLimit: { typed: true, parksTurn: false, resetTime: false },
    // Tasks seen through tool results; an end only when its result is seen.
    backgroundWork: "partial",
    questions: "structured",
    resume: "acp-load",
  },
  antigravity: {
    ...ACP_HOLDS_THE_TURN,
    // Waits for the agent's answer to the cancel (killed after 15 s).
    interrupt: { confirmedByAgent: true, closesSession: false },
    // Either order: its connection's end can stop the session before the
    // prompt's failure (AG:440-462), leaving the end to the bridge, or the
    // failing prompt ends the turn first (the mock agent's crash, measured).
    crashTerminal: "bridge",
    usageLimit: { typed: false, parksTurn: false, resetTime: false },
    // Commands still open at the turn's end are promoted to tasks.
    backgroundWork: "partial",
    // When one ends, agy replies by itself with no prompt open; the adapter gives that reply a
    // turn, ended by the reply's closing usage_update.
    selfTurns: true,
    questions: "options-only",
    resume: "acp-resume",
  },
  opencode: {
    sendReturns: "on-accept",
    steer: "native",
    // It never says when its model took a steer: one may sit in its session already.
    steerTaken: false,
    // session.interrupt, acknowledged by the execution's `session.execution.interrupted`.
    interrupt: { confirmedByAgent: true, closesSession: false },
    // experimental.job.cancel: the job's own end follows, `cancelled`.
    stopsWork: true,
    // A server exit gives runtime.error(process_exit) and session.exited, no turn end.
    crashTerminal: "bridge",
    // A finished background job's result wakes the session: the adapter gives the execution
    // OpenCode starts by itself a turn, ended by that execution's end.
    selfTurns: true,
    closedSendUndelivered: false,
    usageLimit: { typed: true, parksTurn: false, resetTime: false },
    keepsLogin: false,
    usage: { context: true, spend: true },
    // Every job (shell, subagent, image, video, code mode) is told as it starts and as it ends;
    // a Stop ends the run, never the jobs.
    backgroundWork: "full",
    questions: "structured",
    responses: "tool-calls",
    resume: "session-get",
    continuation: "prompted",
    // agent and variant are read per prompt.
    modelOptions: "per-turn",
    startContext: "message",
  },
};

export const isBridgeDriver = (driver: string): driver is BridgeDriver =>
  Object.hasOwn(DRIVER_CAPABILITIES, driver);
