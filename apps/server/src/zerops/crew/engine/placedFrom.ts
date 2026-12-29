/**
 * Where a crew run started from a conversation stands in it: the Mate names the item the
 * conversation drew last as the start came, since a client need not hold the conversation it
 * starts from, and a client's clock is not the Mate's.
 *
 * @module crew/engine/placedFrom
 */
import { ConversationId, type CrewCommand, type CrewRunFrom } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

/**
 * The press with its run's `from.itemId` the conversation's last drawn item, whatever the press
 * said, for a start with no card of its own (`ask`). A conversation with no item yet names none.
 * A start for a Board task names the take number the conversation's take of it holds (`takeOf`),
 * else the one it came with, from HQ's brief (`crewTakenGive`).
 */
export const placedFrom = <E, R>(
  press: CrewCommand,
  lastDrawn: (conversationId: ConversationId) => Effect.Effect<string | undefined, E, R>,
  takeOf: (task: string) => Effect.Effect<number | undefined, E, R>,
): Effect.Effect<CrewCommand, E, R> =>
  Effect.gen(function* () {
    const at = (from: CrewRunFrom, onCard: boolean) =>
      Effect.gen(function* () {
        const { itemId: _said, item, take: came, ...rest } = from;
        const itemId = onCard
          ? from.itemId
          : yield* lastDrawn(ConversationId.make(from.conversationId));
        const take = from.task === undefined ? undefined : ((yield* takeOf(from.task)) ?? came);
        return {
          ...rest,
          ...(onCard && item !== undefined ? { item } : {}),
          ...(take === undefined ? {} : { take }),
          ...(itemId === undefined ? {} : { itemId }),
        };
      });
    if (press._tag === "start" && press.from !== undefined)
      return { ...press, from: yield* at(press.from, press.ask !== undefined) };
    if (press._tag === "apply" && press.start?.from !== undefined) {
      const { start } = press;
      return {
        ...press,
        start: { ...start, from: yield* at(press.start.from, start.ask !== undefined) },
      };
    }
    return press;
  });
