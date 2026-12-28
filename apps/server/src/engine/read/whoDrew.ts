/**
 * Whose a design's file is that the Mate's agent wrote at a moment: each conversation with a run or
 * a helper at work then, and the helper of its agent whose call names the file.
 *
 * @module engine/read/whoDrew
 */
import * as Effect from "effect/Effect";
import { ConversationId } from "@t3tools/contracts";

import { Items, type Written } from "../store/Items.ts";

import { Runs } from "../store/Runs.ts";

/**
 * The helper whose call was the latest to name the design and the file, by its key: a helper's
 * helper draws for the one that started it. None where the agent wrote it itself, or no call says.
 */
const helperOf = (conversationId: string, written: Written) =>
  Effect.gen(function* () {
    const itemStore = yield* Items;
    const helpers = yield* itemStore.drawingHelpers(conversationId, written);
    return helpers.at(-1)?.helper ?? undefined;
  });

export const whoDrew = (written: Written) =>
  Effect.gen(function* () {
    const runStore = yield* Runs;
    const { at } = written;
    const working = yield* runStore.conversationsWorkingAt(at);
    return yield* Effect.forEach(working, ({ conversation_id }) =>
      Effect.map(helperOf(conversation_id, written), (helper) => ({
        conversationId: ConversationId.make(conversation_id),
        helper,
      })),
    );
  });
