import {
  type EnvironmentId,
  WS_METHODS,
  ZeropsGrantExtensionError,
  ZeropsGrantExtensionUnansweredError,
} from "@t3tools/contracts";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as TestClock from "effect/testing/TestClock";

import { extendGrant } from "./grantExtension.ts";
import type { WsRpcProtocolClient } from "./protocol.ts";

/**
 * An open Mate connection with a grant of 900 s whose Mate answers each presented ticket as
 * `answers` says (a ticket it does not name is refused), with the tickets presented, in order.
 * HQ issues `ticket-1`, `ticket-2`, … to each ask.
 */
const connection = (answers: Record<string, "extended" | "unanswered">) => {
  const presented: Array<string> = [];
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
      ask: Effect.sync(() => ({
        ticket: `ticket-${(issued += 1)}`,
        grantSeconds: 900,
        entry: "operates" as const,
      })),
    },
    client,
  });
  return { presented, extending };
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

// witness: packages/client-runtime/src/rpc/grantExtension.ts | : reconnectWaitMs(failures, true); → : failures > 12 ? Number.MAX_SAFE_INTEGER : reconnectWaitMs(failures, true);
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
