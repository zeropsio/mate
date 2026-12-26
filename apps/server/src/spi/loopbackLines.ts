/**
 * loopbackLines — lines answered over a loopback TCP port, for a process an
 * agent starts itself: its MCP pipe (`threadToolsMcp`), its gate hook
 * (`codexGateHook`). The first line a client sends is the server's token, so
 * another local process that finds the port reaches nothing.
 *
 * One of the inbound SPI files (`spi.md` §1a): it imports nothing from
 * `provider/**`.
 *
 * @module loopbackLines
 */
import * as NodeNet from "node:net";
import { randomBytes } from "@noble/hashes/utils";

import * as Effect from "effect/Effect";
import * as Hex from "effect/encoding/Hex";
import type * as Scope from "effect/Scope";

/**
 * Answers each line a client sends, in the order they came, until the scope
 * closes; `undefined` answers nothing.
 */
export const serveLoopbackLines = (
  answer: (line: string) => Effect.Effect<string | undefined>,
): Effect.Effect<{ readonly port: number; readonly token: string }, never, Scope.Scope> =>
  Effect.gen(function* () {
    const services = yield* Effect.context<never>();
    const token = Hex.encode(randomBytes(24));
    const sockets = new Set<NodeNet.Socket>();
    const server = NodeNet.createServer((socket) => {
      sockets.add(socket);
      socket.on("close", () => sockets.delete(socket));
      socket.on("error", () => socket.destroy());
      socket.setEncoding("utf8");
      let buffered = "";
      let admitted = false;
      let queue: Promise<void> = Promise.resolve();
      socket.on("data", (chunk: string) => {
        buffered += chunk;
        let newline = buffered.indexOf("\n");
        while (newline >= 0) {
          const line = buffered.slice(0, newline).trim();
          buffered = buffered.slice(newline + 1);
          newline = buffered.indexOf("\n");
          if (!admitted) {
            if (line !== token) {
              socket.destroy();
              return;
            }
            admitted = true;
            continue;
          }
          if (line.length === 0) continue;
          queue = queue.then(() =>
            Effect.runPromiseWith(services)(answer(line)).then((words) => {
              if (words !== undefined && !socket.destroyed) socket.write(`${words}\n`);
            }),
          );
        }
      });
    });
    const port = yield* Effect.acquireRelease(
      Effect.callback<number>((resume) => {
        server.listen(0, "127.0.0.1", () => {
          const address = server.address();
          resume(Effect.succeed(typeof address === "object" && address ? address.port : 0));
        });
      }),
      () =>
        Effect.sync(() => {
          for (const socket of sockets) socket.destroy();
          server.close();
        }),
    );
    return { port, token };
  });
