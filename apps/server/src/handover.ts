/**
 * The handover's gate (zcp's docs/mate-contract.md, The handover): a server zcp starts beside the
 * one it replaces loads its code, says `prepared`, and opens no state until the supervisor writes
 * `go`. The supervisor writes it only once the old server has ended, so no two servers ever hold one
 * base dir. End of file or any other line ends this server before it touched anything.
 *
 * Under the release loader (design section 21, C3a) the gate is bound to an attempt: the shim passes
 * `MATE_ATTEMPT` and `MATE_ATTEMPT_KIND`, the server says `prepared <attempt>` and opens only on
 * `go <attempt>`. `MATE_LOADER=1` without a handover descriptor is refused before any state.
 *
 * @module handover
 */
import * as NodeNet from "node:net";

import * as Config from "effect/Config";
import * as Data from "effect/Data";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

import { feedLoaderWatchdog, pipeWrite } from "./update/LoaderWatchdog.ts";
import { beginLoaderAttempt, type LoaderAttempt } from "./update/UpdateCandidate.ts";

const HANDOVER_FD_ENV = "MATE_HANDOVER_FD";
const LISTEN_FD_ENV = "MATE_LISTEN_FD";
const WATCHDOG_FD_ENV = "MATE_WATCHDOG_FD";
const ATTEMPT_ENV = "MATE_ATTEMPT";
const ATTEMPT_KIND_ENV = "MATE_ATTEMPT_KIND";
const STATE_ENV = "MATE_LOADER_STATE";

const HandoverEnv = Config.all({
  handoverFd: Config.Int(HANDOVER_FD_ENV).pipe(Config.option),
  listenFd: Config.Int(LISTEN_FD_ENV).pipe(Config.option),
  watchdogFd: Config.Int(WATCHDOG_FD_ENV).pipe(Config.option),
  loader: Config.String("MATE_LOADER").pipe(Config.option),
  slot: Config.String("MATE_SLOT").pipe(Config.option),
  attempt: Config.String(ATTEMPT_ENV).pipe(Config.option),
  attemptKind: Config.String(ATTEMPT_KIND_ENV).pipe(Config.option),
  statePath: Config.String(STATE_ENV).pipe(Config.option),
});

/** The loader started this server without the gate it always gives: nothing may be opened. */
export class LoaderGateMissing extends Data.TaggedError("LoaderGateMissing")<{
  readonly message: string;
}> {}

/** The supervisor's answer: `go` opens the state; `end` ends this server untouched. */
export type GateAnswer = "go" | "end";

/** The supervisor's socket as the gate uses it: a `node:net` socket on the inherited descriptor. */
export interface GateSocket {
  readonly on: (
    event: "data" | "end" | "error",
    listener: (chunk: Buffer | string) => void,
  ) => unknown;
  readonly off: (
    event: "data" | "end" | "error",
    listener: (chunk: Buffer | string) => void,
  ) => unknown;
  readonly write: (line: string) => unknown;
}

/**
 * Says `prepared` on the supervisor's socket and reads its one answer: the line `go` alone is
 * `go`; any other line, end of file or an error is `end`. Bound to a loader's attempt, the lines
 * are `prepared <attempt>` and `go <attempt>`: a go for another attempt ends the server. It bounds
 * nothing itself: the supervisor's end closing, its exit included, is the bound.
 */
export const awaitGo = (socket: GateSocket, attempt?: string): Effect.Effect<GateAnswer> =>
  Effect.callback<GateAnswer>((resume) => {
    const goLine = attempt === undefined ? "go" : `go ${attempt}`;
    let received = "";
    const settle = (answer: GateAnswer) => {
      socket.off("data", onData);
      socket.off("end", onEnd);
      socket.off("error", onEnd);
      resume(Effect.succeed(answer));
    };
    const onData = (chunk: Buffer | string) => {
      received += String(chunk);
      const newline = received.indexOf("\n");
      if (newline !== -1) settle(received.slice(0, newline) === goLine ? "go" : "end");
    };
    const onEnd = () => settle("end");
    socket.on("data", onData);
    socket.on("end", onEnd);
    socket.on("error", onEnd);
    socket.write(attempt === undefined ? "prepared\n" : `prepared ${attempt}\n`);
  });

/** What the gate hands the server it opens: where to listen, and the loader's attempt if it runs one. */
export interface GatePassed {
  readonly listenFd: number | undefined;
  readonly attempt: LoaderAttempt | undefined;
}

/**
 * The handover's start: reads the descriptors, the attempt and the loader's keys and removes them, so no process
 * this server starts inherits them, then waits at the gate when the supervisor gave one. Answers
 * what to serve on, or none when this server must end before it touches any state; fails when the
 * loader owns the container but gave no gate.
 */
export const passHandoverGate = Effect.gen(function* () {
  const env = yield* HandoverEnv;
  for (const key of [
    HANDOVER_FD_ENV,
    LISTEN_FD_ENV,
    WATCHDOG_FD_ENV,
    ATTEMPT_ENV,
    ATTEMPT_KIND_ENV,
    // The loader's own keys, and zcp's candidate flag: a terminal's `mate` is not this attempt.
    "MATE_LOADER",
    "MATE_SLOT",
    STATE_ENV,
    "ZCP_UPDATE_CANDIDATE",
  ])
    delete process.env[key];
  const underLoader = Option.getOrUndefined(env.loader) === "1";
  if (underLoader && Option.isNone(env.handoverFd))
    return yield* new LoaderGateMissing({
      message: "MATE_LOADER=1 without MATE_HANDOVER_FD: the loader's gate is missing",
    });
  const attempt: LoaderAttempt | undefined =
    underLoader && Option.isSome(env.attempt)
      ? {
          id: env.attempt.value,
          kind: Option.getOrUndefined(env.attemptKind) === "committed" ? "committed" : "candidate",
          slot: Option.getOrUndefined(env.slot) ?? "",
          watchdogFd: Option.getOrUndefined(env.watchdogFd),
          statePath: Option.getOrUndefined(env.statePath),
        }
      : undefined;
  if (underLoader && attempt === undefined)
    return yield* new LoaderGateMissing({
      message: "MATE_LOADER=1 without MATE_ATTEMPT: the loader's attempt is missing",
    });
  if (Option.isSome(env.handoverFd)) {
    const socket = new NodeNet.Socket({ fd: env.handoverFd.value, readable: true, writable: true });
    const answer = yield* awaitGo(socket, attempt?.id);
    socket.destroy();
    if (answer === "end") return Option.none<GatePassed>();
  }
  if (attempt !== undefined) {
    beginLoaderAttempt(attempt);
    // The feeder lives as long as the process (C3d): from go on, before any state opens.
    if (attempt.watchdogFd !== undefined)
      yield* Effect.forkDetach(feedLoaderWatchdog(pipeWrite(attempt.watchdogFd)));
  }
  return Option.some<GatePassed>({ listenFd: Option.getOrUndefined(env.listenFd), attempt });
});

/** Where the API listens: the supervisor's held socket when it passed one, else the host and port. */
export const listenOptions = (config: {
  readonly host: string | undefined;
  readonly port: number;
  readonly listenFd?: number | undefined;
}): { readonly fd: number } | { readonly host: string; readonly port: number } =>
  config.listenFd === undefined
    ? { host: config.host ?? "127.0.0.1", port: config.port }
    : { fd: config.listenFd };
