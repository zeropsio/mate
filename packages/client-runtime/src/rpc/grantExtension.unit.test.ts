import {
  type EnvironmentId,
  WS_METHODS,
  ZeropsGrantExtensionError,
  ZeropsGrantExtensionUnansweredError,
} from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";

import { ConnectionBlockedError } from "../connection/model.ts";
import { extendGrant } from "./grantExtension.ts";
import type { WsRpcProtocolClient } from "./protocol.ts";

/**
 * An open Mate connection with a grant of 900 s whose Mate answers each presented ticket as
 * `answers` says (a ticket it does not name is refused), with the tickets presented, in order.
 * HQ issues `ticket-1`, `ticket-2`, … to each ask.
 */
const connection = (
  answers: Record<string, "extended" | "unanswered">,
  /** What each ask waits for or fails with before HQ issues its ticket. */
  before: Effect.Effect<void, ConnectionBlockedError> = Effect.void,
) => {
  const presented: Array<string> = [];
  const ended = { times: 0 };
  let issued = 0;
  const client = {
    [WS_METHODS.zeropsExtendGrant]: ({ ticket }: { readonly ticket: string }) => {
      presented.push(ticket);
      const answer = answers[ticket];
      return answer === "extended"
        ? Effect.succeed({ grantSeconds: 900 })
        : answer === "unanswered"
          ? Effect.fail(new ZeropsGrantExtensionUnansweredError({ message: "unanswered" }))
          : Effect.fail(new ZeropsGrantExtensionError({ message: "refused" }));
    },
  } as unknown as WsRpcProtocolClient;
  const extending = extendGrant({
    environmentId: "environment" as EnvironmentId,
    grant: {
      seconds: 900,
      entry: "operates",
      ask: Effect.map(before, () => ({
        ticket: `ticket-${(issued += 1)}`,
        grantSeconds: 900,
        entry: "operates" as const,
      })),
    },
    client,
    end: Effect.sync(() => {
      ended.times += 1;
    }),
  });
  return { presented, extending, ended };
};

// witness: packages/client-runtime/src/rpc/grantExtension.ts | if (extended.failure._tag !== "ZeropsGrantExtensionUnansweredError") return; → if (extended.failure._tag === "ZeropsGrantExtensionUnansweredError") return;
it.effect(
  "SCH-EXTEND-UNANSWERED: A grant of 15 minutes is extended after 6; an extension the Mate answers that HQ left unanswered is asked again with a fresh ticket two seconds later, and one the Mate refuses is never asked again; breaks: a silence of HQ or Zerops at an extension ends the open Mate connection at its grant's end",
  () =>
    Effect.gen(function* () {
      const silent = connection({ "ticket-1": "unanswered", "ticket-2": "extended" });
      yield* silent.extending.pipe(Effect.forkChild({ startImmediately: true }));
      yield* TestClock.adjust("360 seconds");
      expect(silent.presented).toEqual(["ticket-1"]);
      yield* TestClock.adjust("2 seconds");
      expect(silent.presented).toEqual(["ticket-1", "ticket-2"]);

      const refused = connection({});
      yield* refused.extending.pipe(Effect.forkChild({ startImmediately: true }));
      yield* TestClock.adjust("900 seconds");
      expect(refused.presented).toEqual(["ticket-1"]);
    }),
);

// witness: packages/client-runtime/src/rpc/grantExtension.ts | : Math.max(ASK_AGAIN_MIN_MS, → : Math.max(failures > 12 ? Number.MAX_SAFE_INTEGER : 0,
it.effect(
  "SCH-EXTEND-SILENCE: An unanswered extension is asked again every minute past the grant's end for as long as the Mate keeps the connection; breaks: a person who stayed through an outage of HQ is thrown out when HQ is back",
  () =>
    Effect.gen(function* () {
      const silent = connection(
        Object.fromEntries(
          Array.from({ length: 200 }, (_, index) => [`ticket-${index + 1}`, "unanswered" as const]),
        ),
      );
      yield* silent.extending.pipe(Effect.forkChild({ startImmediately: true }));
      yield* TestClock.adjust("3600 seconds");
      const before = silent.presented.length;
      yield* TestClock.adjust("120 seconds");
      expect(silent.presented.length - before).toBe(2);
    }),
);

// witness: packages/client-runtime/src/rpc/grantExtension.ts | const ASK_AGAIN_MIN_MS = 2_000; → const ASK_AGAIN_MIN_MS = 0;
it.effect(
  "SCH-EXTEND-HANGING: An ask that hung longer than the ladder's step is followed two seconds later; breaks: HQ is back and a page waits out its two minutes before it asks",
  () =>
    Effect.gen(function* () {
      let asks = 0;
      const silent = connection(
        { "ticket-1": "unanswered", "ticket-2": "unanswered" },
        Effect.suspend(() => {
          asks += 1;
          return Effect.sleep("70 seconds");
        }),
      );
      yield* silent.extending.pipe(Effect.forkChild({ startImmediately: true }));
      yield* TestClock.adjust("360 seconds");
      for (const completed of [1, 2]) {
        yield* TestClock.adjust("70 seconds");
        expect(silent.presented).toHaveLength(completed);
        yield* TestClock.adjust("1999 millis");
        expect(asks).toBe(completed);
        yield* TestClock.adjust("1 millis");
        expect(asks).toBe(completed + 1);
      }
    }),
);

// witness: packages/client-runtime/src/rpc/grantExtension.ts | yield* input.end; →
it.effect(
  "SCH-EXTEND-BLOCKED: A person HQ refuses a fresh ticket keeps the grant they have, and then the page ends the connection itself; breaks: the Mate never hears of the refusal and keeps them while HQ is silent",
  () =>
    Effect.gen(function* () {
      const blocked = connection(
        {},
        Effect.fail(new ConnectionBlockedError({ reason: "permission", detail: "refused" })),
      );
      yield* blocked.extending.pipe(Effect.forkChild({ startImmediately: true }));
      yield* TestClock.adjust("899 seconds");
      expect(blocked.ended.times).toBe(0);
      yield* TestClock.adjust("1 second");
      expect(blocked.ended.times).toBe(1);
      expect(blocked.presented).toEqual([]);
    }),
);
