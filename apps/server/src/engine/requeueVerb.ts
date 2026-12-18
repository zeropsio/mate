/**
 * `queue_after_this`: the agent's verb on its own conversation's queue. A person's message that
 * reached its running turn and is another task moves behind the turn as their own waiting message
 * (`Requeue`), run as a turn of its own when this one ends. Served to every person's thread
 * through the registry's verbs, beside the crew's tools.
 *
 * @module engine/requeueVerb
 */
import { CommandId, ConversationId, ItemId, type ThreadId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";

import { type ThreadTool, ThreadToolPolicyRegistry } from "../spi/threadToolPolicy.ts";
import { conversationOfThread, MateEngine, type MateEngineService } from "./MateEngine.ts";

const NAME = "queue_after_this";

const refused = (text: string) => ({ text, isError: true });

const requeueTool = (engine: MateEngineService, threadId: ThreadId): ThreadTool => ({
  name: NAME,
  description:
    "Move a message the person sent while you work behind your current work, when it is another task: it waits as their message in the queue and runs as a turn of its own when this turn ends. Say first, in words, that you will do it after the current work. Not for an addition to the current work or a question: those you take up or answer now.",
  inputSchema: {
    type: "object",
    properties: {
      message: {
        type: "string",
        description: "The message's id, as the note after it names it.",
      },
    },
    required: ["message"],
    additionalProperties: false,
  },
  run: (input) =>
    Effect.gen(function* () {
      const message =
        typeof input === "object" && input !== null && "message" in input
          ? (input as { readonly message: unknown }).message
          : undefined;
      if (typeof message !== "string" || message.trim().length === 0)
        return refused("message: the id the note after the person's message names.");
      const conversation = conversationOfThread(threadId);
      if (conversation === undefined) return refused("This thread has no conversation queue.");
      const result = yield* engine.deliver(
        ConversationId.make(conversation),
        { _tag: "Requeue", itemId: ItemId.make(message.trim()) },
        // The message is the key: a second call is answered by the first's receipt.
        CommandId.make(`requeue:${message.trim()}`),
        { kind: "engine" },
      );
      return result._tag === "Accepted"
        ? {
            text: "Queued: it runs as a turn of its own when this turn ends. Go on with the current work.",
            isError: false,
          }
        : refused(result.rejection.detail ?? result.rejection.reason);
    }).pipe(Effect.catch((error) => Effect.succeed(refused(error.message)))),
});

/** Serves `queue_after_this` to every thread for the life of the caller's scope. */
export const installRequeueVerb = Effect.gen(function* () {
  const engine = yield* MateEngine;
  const policies = yield* ThreadToolPolicyRegistry;
  yield* policies.verbs.install({ toolsFor: (thread) => [requeueTool(engine, thread.threadId)] });
});
