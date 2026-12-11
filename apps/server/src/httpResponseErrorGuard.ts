// These guards run on the raw Node HTTP server before Effect handles requests.
// @effect-diagnostics nodeBuiltinImport:off
import type * as NodeHttp from "node:http";
import type * as NodeStream from "node:stream";

/**
 * Node surfaces late socket write failures (EPIPE, ECONNRESET,
 * ERR_STREAM_DESTROYED) as "error" events. An "error" event without a
 * listener escalates into an uncaught exception and terminates the whole
 * server process, taking every other client and all in-flight provider
 * work with it.
 *
 * Two emitters need coverage:
 *
 * - Upgrade sockets. Once a connection upgrades (the websocket RPC path,
 *   including its auth rejection responses), Node's http server detaches
 *   its own socket error handling, so the raw socket has no listener at
 *   all until the websocket server adopts it.
 * - Server responses. Response streams have no default error listener
 *   either.
 *
 * A disconnected client only affects its own request: the request fiber is
 * already interrupted through the response "close" event, so the write
 * failure needs no handling beyond being observed.
 */
export function guardHttpResponseWriteErrors<T extends NodeHttp.Server>(
  server: T,
  onError?: (error: unknown) => void,
): T {
  server.on("request", (_request, response) => {
    response.on("error", (error) => {
      onError?.(error);
    });
  });
  server.on("upgrade", (_request, socket) => {
    socket.on("error", (error) => {
      onError?.(error);
    });
  });
  return server;
}

/**
 * NodeHttpServer listens before serve() attaches its handlers. A request or upgrade in between
 * is held and handed to the serving handler once it attaches, so a server started on a socket
 * that already queues connections (zcp's handover, where every request made while the new server
 * opens its state is waiting) answers each one late rather than failing it. The serving handlers
 * are the ones that attach once the server listens: Effect's own placeholder, which attaches
 * before, is not one. Install this after the write-error guards.
 */
export function holdRequestsUntilServing<T extends NodeHttp.Server>(server: T): T {
  const heldRequests: Array<readonly [NodeHttp.IncomingMessage, NodeHttp.ServerResponse]> = [];
  const heldUpgrades: Array<readonly [NodeHttp.IncomingMessage, NodeStream.Duplex, Buffer]> = [];
  const holdRequest = (request: NodeHttp.IncomingMessage, response: NodeHttp.ServerResponse) => {
    heldRequests.push([request, response]);
  };
  const holdUpgrade = (
    request: NodeHttp.IncomingMessage,
    socket: NodeStream.Duplex,
    head: Buffer,
  ) => {
    heldUpgrades.push([request, socket, head]);
  };
  server.on("request", holdRequest);
  server.on("upgrade", holdUpgrade);
  // Node emits newListener before adding the handler: what was held is handed on once it is added.
  server.on("newListener", function onNewListener(event) {
    if (!server.listening) return;
    if (event === "request" && server.listeners("request").includes(holdRequest)) {
      server.off("request", holdRequest);
      setImmediate(() => {
        for (const [request, response] of heldRequests.splice(0))
          server.emit("request", request, response);
      });
    }
    if (event === "upgrade" && server.listeners("upgrade").includes(holdUpgrade)) {
      server.off("upgrade", holdUpgrade);
      setImmediate(() => {
        for (const [request, socket, head] of heldUpgrades.splice(0))
          server.emit("upgrade", request, socket, head);
      });
    }
    if (
      !server.listeners("request").includes(holdRequest) &&
      !server.listeners("upgrade").includes(holdUpgrade)
    ) {
      server.off("newListener", onNewListener);
    }
  });
  return server;
}
