import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Logger from "effect/Logger";
import type * as RpcServer from "effect/rpc/RpcServer";

import { makeConnectionTiming, threadTimesOf } from "./connectionTiming.ts";

// witness: apps/server/src/connectionTiming.ts | if (told || at.yesMs === undefined) return Effect.void; → if (at.yesMs === undefined) return Effect.void;
it.effect(
  "AW-CONNTIMING: An admitted socket logs one line, as its first conversation's opening was sent or else as it ends: the ticket, HQ's yes, the ask for that conversation and the words in ms since the socket opened, with the thread's work and wait meanwhile, and one HQ refused logs none; breaks: a slow opening on the Mate cannot be told apart from a slow HQ or a busy processor",
  () =>
    Effect.gen(function* () {
      const lines: unknown[] = [];
      const logger = Logger.make(({ message }) => void lines.push(message));
      let now = 1000;
      const times = [
        { workedMs: 10, waitedMs: 1 },
        { workedMs: 50.4, waitedMs: 8 },
        { workedMs: 10, waitedMs: 1 },
        { workedMs: 12, waitedMs: 1 },
      ];
      const threadTimes = Effect.sync(() => times.shift() ?? null);
      const asks = [
        { _tag: "Request", id: "0", tag: "subscribeEngineRows" },
        { _tag: "Request", id: "1", tag: "subscribeEngineConversation" },
      ];
      const protocol = {
        send: () => Effect.void,
        run: (receive: (clientId: number, message: object) => Effect.Effect<void>) =>
          Effect.forEach(asks, (ask) => receive(0, ask)),
      } as unknown as RpcServer.Protocol["Service"];
      const chunk = (...values: ReadonlyArray<object>) =>
        ({ _tag: "Chunk", requestId: "1", values }) as unknown as Parameters<
          RpcServer.Protocol["Service"]["send"]
        >[1];
      yield* Effect.gen(function* () {
        const timing = yield* makeConnectionTiming(() => now, threadTimes);
        now = 1020;
        timing.ticket();
        now = 1100;
        timing.yes();
        const over = timing.over(protocol);
        now = 1150;
        const heard: string[] = [];
        yield* over.run((_, message) =>
          Effect.sync(() => void heard.push(message._tag === "Request" ? message.tag : "")),
        ) as Effect.Effect<unknown>;
        expect(heard).toEqual(asks.map(({ tag }) => tag));
        yield* over.send(0, chunk({ type: "snapshot" }, { type: "synchronized", epoch: 1 }));
        now = 1180;
        yield* over.send(0, chunk({ type: "synchronized", epoch: 1, head: 4 }));
        yield* over.send(0, chunk({ type: "synchronized", epoch: 1, head: 4 }));
        yield* timing.ended;
        const empty = yield* makeConnectionTiming(() => now, threadTimes);
        empty.ticket();
        empty.yes();
        yield* empty.ended;
        const refused = yield* makeConnectionTiming(() => now, threadTimes);
        refused.ticket();
        yield* refused.ended;
      }).pipe(Effect.provide(Logger.layer([logger])));
      expect(lines).toEqual([
        [
          "mate connection",
          { ticketMs: 20, yesMs: 100, askedMs: 150, wordsMs: 180, workedMs: 40, waitedMs: 7 },
        ],
        ["mate connection", { ticketMs: 0, yesMs: 0, workedMs: 2, waitedMs: 0 }],
      ]);
      expect(threadTimesOf("1500000000 25000000 812\n")).toEqual({ workedMs: 1500, waitedMs: 25 });
      expect(threadTimesOf("")).toBeNull();
    }),
);
