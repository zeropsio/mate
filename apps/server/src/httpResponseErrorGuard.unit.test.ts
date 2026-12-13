import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as NodeEvents from "node:events";

import {
  guardHttpResponseWriteErrors,
  holdRequestsUntilServing,
} from "./httpResponseErrorGuard.ts";

type Server = Parameters<typeof holdRequestsUntilServing>[0];

/**
 * The raw server as NodeHttpServer sees it, in memory: Effect's placeholder attaches before the
 * server listens and answers 503 only while it is the one request listener, as Effect's NodeHttpServer does.
 */
const nodeServer = () => {
  const server = Object.assign(new NodeEvents.EventEmitter(), { listening: false });
  const held = holdRequestsUntilServing(guardHttpResponseWriteErrors(server as unknown as Server));
  held.on("request", (_request, response) => {
    if (held.listenerCount("request") <= 1) response.end("503");
  });
  return Object.assign(server, { held });
};

const response = () => {
  const answer: Array<string> = [];
  return { answer, on: () => undefined, end: (body: string) => answer.push(body) };
};

const nextTurn = Effect.promise(() => new Promise<void>((resume) => setImmediate(resume)));

// witness: apps/server/src/httpResponseErrorGuard.ts |     if (!server.listening) return; →     if (false) return;
it.effect(
  "AW-PRESERVE: A request reaching the server after it listens and before the routes attach is answered by the routes",
  () =>
    Effect.gen(function* () {
      const server = nodeServer();
      server.listening = true;
      const early = response();
      server.emit("request", {}, early);
      server.held.on("request", (_request, answer) => answer.end("served"));
      yield* nextTurn;
      expect(early.answer).toEqual(["served"]);
    }),
);
