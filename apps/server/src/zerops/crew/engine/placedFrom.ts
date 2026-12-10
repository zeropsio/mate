/**
 * Where a crew run started from a conversation stands in it: the Mate names the item the
 * conversation drew last as the start came, since a client need not hold the conversation it
 * starts from, and a client's clock is not the Mate's.
 *
 * @module crew/engine/placedFrom
 */
import { ConversationId, type CrewCommand } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

/**
 * The press with its run's `from.itemId` the conversation's last drawn item, whatever the press
 * said, for a start with no card of its own (`ask`); any other press as it came. A conversation
 * with no item yet names none.
 */
export const placedFrom = <E, R>(
  press: CrewCommand,
  lastDrawn: (conversationId: ConversationId) => Effect.Effect<string | undefined, E, R>,
): Effect.Effect<CrewCommand, E, R> =>
  Effect.gen(function* () {
    const at = (from: { readonly conversationId: string; readonly task?: string }) =>
      lastDrawn(ConversationId.make(from.conversationId)).pipe(
        Effect.map((itemId) => ({
          conversationId: from.conversationId,
          ...(from.task === undefined ? {} : { task: from.task }),
          ...(itemId === undefined ? {} : { itemId }),
        })),
      );
    if (press._tag === "start" && press.from !== undefined && press.ask === undefined)
      return { ...press, from: yield* at(press.from) };
    if (press._tag === "apply" && press.start?.from !== undefined && press.start.ask === undefined)
      return { ...press, start: { ...press.start, from: yield* at(press.start.from) } };
    return press;
  });
