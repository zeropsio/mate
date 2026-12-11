/**
 * The handover's gate (zcp's docs/mate-contract.md, The handover): a server zcp starts beside the
 * one it replaces loads its code, says `prepared`, and opens no state until the supervisor writes
 * `go`. The supervisor writes it only once the old server has ended, so no two servers ever hold one
 * base dir. End of file or any other line ends this server before it touched anything.
 *
 * @module handover
 */
import * as NodeNet from "node:net";

import * as Config from "effect/Config";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";

const HANDOVER_FD_ENV = "MATE_HANDOVER_FD";
const LISTEN_FD_ENV = "MATE_LISTEN_FD";

const HandoverEnv = Config.all({
  handoverFd: Config.Int(HANDOVER_FD_ENV).pipe(Config.option),
  listenFd: Config.Int(LISTEN_FD_ENV).pipe(Config.option),
});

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
 * `go`; any other line, end of file or an error is `end`. It bounds nothing itself: the
 * supervisor's end closing, its exit included, is the bound.
 */
export const awaitGo = (socket: GateSocket): Effect.Effect<GateAnswer> =>
  Effect.callback<GateAnswer>((resume) => {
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
      if (newline !== -1) settle(received.slice(0, newline) === "go" ? "go" : "end");
    };
    const onEnd = () => settle("end");
    socket.on("data", onData);
    socket.on("end", onEnd);
    socket.on("error", onEnd);
    socket.write("prepared\n");
  });

/**
 * The handover's start: reads both descriptors and removes their keys, so no process this server
 * starts inherits them, then waits at the gate when the supervisor gave one. Answers the listening
 * descriptor to serve on, or none when this server must end before it touches any state.
 */
export const passHandoverGate = Effect.gen(function* () {
  const { handoverFd, listenFd } = yield* HandoverEnv;
  delete process.env[HANDOVER_FD_ENV];
  delete process.env[LISTEN_FD_ENV];
  if (Option.isSome(handoverFd)) {
    const socket = new NodeNet.Socket({ fd: handoverFd.value, readable: true, writable: true });
    const answer = yield* awaitGo(socket);
    socket.destroy();
    if (answer === "end") return Option.none<{ readonly listenFd: number | undefined }>();
  }
  return Option.some({ listenFd: Option.getOrUndefined(listenFd) });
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
