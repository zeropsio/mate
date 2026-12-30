/**
 * Where a crew run started from a conversation stands in it: the Mate names the item the
 * conversation drew last as the start came, since a client need not hold the conversation it
 * starts from, and a client's clock is not the Mate's.
 *
 * @module crew/engine/placedFrom
 */
import { ConversationId, type CrewCommand, type CrewRunFrom } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

/** The Board task HQ gave a crew, and the conversation its run starts from (`crewTakenGive`). */
export interface BoardGiving {
  readonly conversationId: string;
  readonly task: string;
  readonly take?: number;
}

/**
 * The press with its run's `from.itemId` the conversation's last drawn item, whatever the press
 * said, for a start with no card of its own (`ask`). A conversation with no item yet names none.
 * A start keeps its Board task only on proof: HQ's own brief (`giving`), else the take its
 * conversation holds now (`heldIn`), and carries that one's number. A number the press names proves
 * nothing, and a task its conversation does not hold leaves the start with its number.
 */
export const placedFrom = <E, R>(
  press: CrewCommand,
  lastDrawn: (conversationId: ConversationId) => Effect.Effect<string | undefined, E, R>,
  heldIn: (
    task: string,
    conversationId: ConversationId,
  ) => Effect.Effect<{ readonly take?: number } | undefined, E, R>,
  giving?: BoardGiving,
): Effect.Effect<CrewCommand, E, R> =>
  Effect.gen(function* () {
    const at = (from: CrewRunFrom, onCard: boolean) =>
      Effect.gen(function* () {
        const { itemId: _said, item, take: _claimed, task, ...rest } = from;
        const conversationId = ConversationId.make(from.conversationId);
        const itemId = onCard ? from.itemId : yield* lastDrawn(conversationId);
        const held =
          task === undefined
            ? undefined
            : giving?.task === task && giving.conversationId === conversationId
              ? giving
              : yield* heldIn(task, conversationId);
        return {
          ...rest,
          ...(onCard && item !== undefined ? { item } : {}),
          ...(task === undefined || held === undefined ? {} : { task }),
          ...(held?.take === undefined ? {} : { take: held.take }),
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
