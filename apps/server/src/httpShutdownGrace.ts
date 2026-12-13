/**
 * How the HTTP server closes for an update exit. Effect's default waits 20 s for requests in
 * flight, which held a shutdown on WebSocket RPC (upstream 1ea17026ee); 0 cut a plain request
 * mid-answer, the one failed request under load in the loader's hand-off (env-3). WebSockets still
 * get 1001 at once and are destroyed after the grace.
 *
 * Both are platform behaviour, verified rather than unit-tested (no listener in a unit): Node's
 * close with a 300 ms answer in flight and no sweep waited 3.2 s on the idle keep-alive connection;
 * on env-3 an update under 8 request loops answered 3632 of 3632 with this, against one dropped
 * request at grace 0.
 *
 * @module httpShutdownGrace
 */
// The raw Node HTTP server, below Effect's request handling (as httpResponseErrorGuard.ts).
// @effect-diagnostics nodeBuiltinImport:off
// @effect-diagnostics globalTimers:off
import type * as NodeHttp from "node:http";

export const HTTP_PREEMPTIVE_SHUTDOWN_GRACE_MS = 2_000;

/**
 * Node's close ends the connections idle at that moment and then waits on the rest, a keep-alive
 * connection whose answer finishes after it among them, until its keep-alive timeout. Once closing,
 * idle connections are ended as their answers finish, so the grace bounds only real work.
 */
export function closeIdleOnShutdown<T extends NodeHttp.Server>(server: T): T {
  const close = server.close.bind(server);
  (server as NodeHttp.Server).close = (callback) => {
    const sweep = setInterval(() => server.closeIdleConnections(), 25);
    sweep.unref();
    server.once("close", () => clearInterval(sweep));
    close(callback);
    return server;
  };
  return server;
}
