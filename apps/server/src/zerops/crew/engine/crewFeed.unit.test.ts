import { CommandId, ConversationId, crewOwnerId } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { EngineStoreError } from "../../../engine/store/EngineStore.ts";
import { crewMoves, landsMoves } from "./crewFeed.ts";
import type { CrewEvent } from "./events.ts";

/** The injected clock: a wait that is over at once (a read's retry). */
const INSTANT: Clock.Clock = {
  currentTimeMillisUnsafe: () => 1_000,
  currentTimeMillis: Effect.succeed(1_000),
  currentTimeNanosUnsafe: () => 1_000_000_000n,
  currentTimeNanos: Effect.succeed(1_000_000_000n),
  monotonicTimeNanosUnsafe: () => 1_000_000_000n,
  monotonicTimeNanos: Effect.succeed(1_000_000_000n),
  sleep: () => Effect.void,
};

const CREW = ConversationId.make(crewOwnerId("main"));

const event = (seq: number, body: Record<string, unknown>): CrewEvent =>
  ({
    v: 1,
    conversationId: CREW,
    seq,
    at: 1_000 + seq,
    commandId: CommandId.make(`c${seq}`),
    ...body,
  }) as unknown as CrewEvent;

const busy = new EngineStoreError({
  operation: "events",
  cause: new Error("SQLITE_BUSY: database is locked"),
});

// witness: apps/server/src/zerops/crew/engine/crewFeed.ts | passed = event.seq; → passed = afterSeq;
it.effect(
  "CD-RESUBSCRIBE: A crew's feed whose read of its record fails reads it again after the last event it passed on, so the crew's run that ends afterwards still moves its writers and the crews' turn; breaks: one busy read at boot stills the crew's frame and the crews waiting behind it never start, or an event moves the crew twice",
  () =>
    Effect.gen(function* () {
      const record = [
        event(5, { _tag: "RunStarted", runId: "r1" }),
        event(6, { _tag: "RunUpdated", runId: "r1", set: { state: "ended" } }),
      ];
      const reads: Array<number> = [];
      const subscribe = (afterSeq: number) => {
        reads.push(afterSeq);
        const after = Stream.fromIterable(record.filter((each) => each.seq > afterSeq));
        // The first read of the backlog fails; the second fails after its first event.
        if (reads.length === 1) return Stream.fail(busy);
        if (reads.length === 2) return Stream.concat(Stream.take(after, 1), Stream.fail(busy));
        return after;
      };
      const moves = yield* crewMoves(subscribe, 4).pipe(Stream.take(2), Stream.runCollect);
      expect(Array.from(moves)).toEqual(["writers+turn", "writers+turn"]);
      expect(reads).toEqual([4, 4, 5]);
    }).pipe(Effect.provideService(Clock.Clock, INSTANT)),
);

// witness: apps/server/src/zerops/crew/engine/crewFeed.ts |     event._tag === "UpNextUpdated" || →
it.effect(
  "CD-TURNPASSES: A start up next that is taken or dropped at its turn has the crews' turn judged again at once; breaks: a start dropped at its turn keeps the crew behind it waiting until something else moves",
  () =>
    Effect.gen(function* () {
      const dropped = () => Stream.make(event(5, { _tag: "UpNextUpdated", upNext: null }));
      const moves = yield* crewMoves(dropped, 4).pipe(Stream.take(1), Stream.runCollect);
      expect(Array.from(moves)).toEqual(["turn"]);
    }),
);

// witness: apps/server/src/zerops/crew/engine/crewFeed.ts |     Stream.filter((conversationId) => crewOfConversation(conversationId) === undefined), →     Stream.filter((conversationId) => crewOfConversation(conversationId) !== undefined),
it.effect(
  "CD-LANDSRUNEND: Each run of the Mate's own that ends has its crews read again where a start would land, and a crewmate's run that ends has them read nothing; breaks: after the Mate moves a dev service back to main, its crews' task cards still say it isn't on main and offer no Start, for good",
  () =>
    Effect.gen(function* () {
      // The ends a live Mate's engine said, in their shape: a crewmate's turn, then the Mate's chat
      // run that moved appdev back to main at the card's "Ask the Mate to move it", then another
      // crew's crewmate's turn.
      const ends = Stream.make(
        "crew-crew3-builder-1",
        "0f6c2d1e-7a4b-4c59-9e8d-2b1a3c4d5e6f",
        "crew-crew2-writer-1",
      );
      expect(yield* Stream.runCount(landsMoves(ends))).toBe(1);
    }),
);
