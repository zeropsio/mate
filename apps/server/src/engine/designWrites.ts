/**
 * The engine's watch on what the Mate's own agent drew: each design file the designs' service
 * offers (`AgentDesignWrites`) goes to every conversation it can be of (`whoDrew`), as `AgentDrew`,
 * and the conversation puts it on the runs it belongs to (`agentDrew`).
 *
 * @module engine/designWrites
 */
import * as Effect from "effect/Effect";
import * as Stream from "effect/Stream";
import { CommandId } from "@t3tools/contracts";

import { Conversations } from "./Conversations.ts";
import type { AgentDesignWrites } from "./ports.ts";
import { whoDrew } from "./read/whoDrew.ts";

const ENGINE = { kind: "engine" } as const;

export const watchAgentDesignWrites = (writes: AgentDesignWrites["Service"]) =>
  Effect.gen(function* () {
    const conversations = yield* Conversations;
    yield* writes.changes.pipe(
      Stream.runForEach((change) =>
        Effect.gen(function* () {
          const { conversation: _owner, ...drawn } = change;
          for (const { conversationId, helper } of yield* whoDrew(change)) {
            yield* conversations
              .tell({
                // The same offer again (a restart) is the same command, told once.
                commandId: CommandId.make(
                  `drew:${conversationId}:${drawn.design}/${drawn.file}@${String(drawn.at)}`,
                ),
                conversationId,
                principal: ENGINE,
                command: {
                  _tag: "AgentDrew",
                  ...drawn,
                  ...(helper === undefined ? {} : { helper }),
                },
              })
              .pipe(
                Effect.catchCause((cause) =>
                  Effect.logWarning("Mate engine: a drawn design file could not be told", cause),
                ),
              );
          }
        }).pipe(
          Effect.catchCause((cause) =>
            Effect.logWarning("Mate engine: the runs at work could not be read", cause),
          ),
        ),
      ),
    );
  });
