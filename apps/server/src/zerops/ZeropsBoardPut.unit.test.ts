import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import { ZeropsUserId } from "@t3tools/contracts";

import { makeBoardPut } from "./ZeropsBoardPut.ts";

const PUT = {
  conversationId: "c-moss",
  ask: "c-moss:r1:1",
  taskIds: ["t-1"],
  putBy: "u-mara",
  delivery: "d-1",
};

/** What the delivery does under owner `owner`: whether it acks and what it told the engine. */
const run = (
  owner: string | null | undefined,
  ends: "accepted" | "rejected" | "fails" = "accepted",
) => {
  const told: Array<unknown> = [];
  return makeBoardPut({
    owner: Effect.succeed(typeof owner === "string" ? ZeropsUserId.make(owner) : owner),
    deliver: (conversationId, command, commandId, principal) =>
      ends === "fails"
        ? Effect.fail({ message: "store down" })
        : Effect.sync(() => {
            told.push({ conversationId, command, commandId, principal });
            return { _tag: ends === "rejected" ? "Rejected" : "Accepted" };
          }),
  })(PUT).pipe(Effect.map((acked) => ({ acked, told })));
};

// witness: apps/server/src/zerops/ZeropsMateOwner.ts | typeof owner !== "string" || person === owner → typeof owner !== "string"
it.effect(
  "RH-BOARDPUT: HQ's board-put is told to its conversation as the person who put it when that person may act there (the Mate's owner, or anyone while HQ names none, as the act gate decides) and acked once recorded; another person's put is acked untold, one the engine refused (an update's fence) or could not record is left for the next link; breaks: a put by someone who may not act answers the ask, or the ask waits on the tab",
  () =>
    Effect.gen(function* () {
      expect(yield* run("u-mara")).toEqual({
        acked: true,
        told: [
          {
            conversationId: "c-moss",
            command: { _tag: "BoardPutTold", requestId: "c-moss:r1:1", taskIds: ["t-1"] },
            commandId: "board-put:d-1",
            principal: { kind: "person", subject: "zerops-user:u-mara" },
          },
        ],
      });
      expect((yield* run(null)).told).toHaveLength(1);
      expect(yield* run("u-olga")).toEqual({ acked: true, told: [] });
      expect((yield* run(undefined)).told).toHaveLength(1);
      expect((yield* run("u-mara", "rejected")).acked).toBe(false);
      expect((yield* run("u-mara", "fails")).acked).toBe(false);
    }),
);
