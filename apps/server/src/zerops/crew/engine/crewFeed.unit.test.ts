import { CommandId, ConversationId, crewOwnerId } from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import { expect, it } from "@effect/vitest";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { EngineStoreError } from "../../../engine/store/EngineStore.ts";
import { crewMoves } from "./crewFeed.ts";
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
