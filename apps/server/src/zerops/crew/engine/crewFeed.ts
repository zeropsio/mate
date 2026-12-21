/**
 * The crew's feed of its own record: what each committed crew event moves (its frame, its writers,
 * the crews' turn), read through the crew's door for the crew's whole life.
 *
 * - **A failed read is read again.** The door's subscription fails on a read of the record (its
 *   actor, its backlog, such as SQLite busy at boot). The feed logs the cause, waits as the
 *   observer's catch-up waits ({@link readRetryMs}) and subscribes again after the last event it
 *   passed on, so no event is missed or moved twice. Ending instead would leave the crew's frame
 *   still and the crews' queue without its trigger until the process restarts.
 *
 * @module crew/engine/crewFeed
 */
import * as Cause from "effect/Cause";
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";

import { readRetryMs } from "./CrewObserver.ts";
import type { CrewEvent } from "./events.ts";
import { crewOfConversation } from "./state.ts";

/** What a crew event moves besides the crew's frame: its writers, the crews' turn, or both. */
export type CrewMove = "refresh" | "writers" | "turn" | "writers+turn";

/** The effects whose outcome changes a copy the frame shows. */
const COPY_EFFECTS: ReadonlySet<string> = new Set([
  "crew.copy.acquire",
  "crew.copy.release",
  "crew.tree.start",
  "crew.lane.create",
  "crew.lane.remove",
  "crew.lane.reset",
  "crew.lane.keep",
  "crew.checkpoint",
  "crew.mergeIn",
  "crew.land",
  "crew.app.run",
  "crew.app.stop",
  "crew.app.probe",
]);

const moveOf = (event: CrewEvent): CrewMove | undefined => {
  if (event._tag === "EffectOutcomeRecorded" && COPY_EFFECTS.has(event.kind)) return "refresh";
  // Whether the crew works moved: the crews' turn is judged again.
  if (
    event._tag === "RunStarted" ||
    event._tag === "CrewRemoved" ||
    (event._tag === "RunUpdated" && event.set.state !== undefined)
  ) {
    return "writers+turn";
  }
  // A run's report settled (`handOver`): the crews' turn may have come with it.
  if (
    event._tag === "RunStartUpdated" ||
    event._tag === "UpNextUpdated" ||
    (event._tag === "EffectOutcomeRecorded" && event.kind === "crew.deliver")
  ) {
    return "turn";
  }
  if (
    event._tag === "CrewApplied" ||
    event._tag === "TaskCreated" ||
    event._tag === "TaskStepped"
  ) {
    return "writers";
  }
  return undefined;
};

/** Each crew event after `afterSeq` as what it moves (`undefined`: the frame alone); never fails. */
export const crewMoves = <E>(
  subscribe: (afterSeq: number) => Stream.Stream<CrewEvent, E>,
  afterSeq: number,
): Stream.Stream<CrewMove | undefined> => {
  let passed = afterSeq;
  let failures = 0;
  const from = (): Stream.Stream<CrewMove | undefined> =>
    Stream.suspend(() => subscribe(passed)).pipe(
      Stream.map((event) => {
        passed = event.seq;
        failures = 0;
        return moveOf(event);
      }),
      Stream.catchCause((cause) =>
        Cause.hasInterruptsOnly(cause)
          ? Stream.empty
          : Stream.unwrap(
              Effect.gen(function* () {
                failures += 1;
                yield* Effect.logWarning(
                  "crew: the crew's record was not read; reading again",
                  cause,
                );
                yield* Effect.sleep(readRetryMs(failures));
                return from();
              }),
            ),
      ),
    );
  return from();
};

/**
 * When a crew reads again where its start would land (`landsVerdict`): as each run of the Mate's
 * own ends, a chat's or a task's, since its agent is who moves a dev service's branch (zcp's git);
 * never as a crewmate's does, whose work stays in its copy.
 */
export const landsMoves = <E>(runEnds: Stream.Stream<string, E>): Stream.Stream<void, E> =>
  runEnds.pipe(
    Stream.filter((conversationId) => crewOfConversation(conversationId) === undefined),
    Stream.as(undefined),
  );
