/**
 * ZeropsAskedValues — a card that asks a person for a value closes once the value is there.
 *
 * A value can be set without the card: a merge carries a Draft's values to Stage, a colleague sets
 * it in Zerops or in the Vault panel. zcp is the one that knows whether it is there (`zcp ask
 * held`), so the open asks are checked with it when that may have changed or matters: HQ told of a
 * merge or a Stage's target, main's services moved, or a person opened the conversation. One zcp
 * reads as there answers its ask (`ValueHeldTold`), once, and the agent hears it. One zcp did not
 * answer for, an older zcp included, stays as it is.
 *
 * It reads and writes nothing of the engine itself: `ZeropsHqLink`, a wiring file, binds it to the
 * Mate's engine (the engine boundary, `t3code/engine-boundary`).
 *
 * @module ZeropsAskedValues
 */
import { CommandId, type ConversationId, type Principal, type RequestId } from "@t3tools/contracts";
import type { HqRun } from "@t3tools/shared/hqChanges";
import * as Effect from "effect/Effect";

import type { AskedValue, ValueHeld } from "./ZeropsCli.ts";

interface OpenValueAsk extends AskedValue {
  readonly conversationId: ConversationId;
  readonly requestId: RequestId;
}

/** What the check reads and does: the Mate engine's `valueAsks` and `deliver`, and zcp. */
export interface AskedValuesDeps {
  /** The open asks for a value, of one conversation or of every one. */
  readonly asks: (only?: ConversationId) => Effect.Effect<ReadonlyArray<OpenValueAsk>>;
  /** Whether the value is there, left empty or given by the recipe; `null` where zcp did not say. */
  readonly held: (value: AskedValue) => Effect.Effect<ValueHeld | null>;
  /** Delivers one command to a conversation; a failure is one the engine could not record now. */
  readonly deliver: (
    conversationId: ConversationId,
    command: {
      readonly _tag: "ValueHeldTold";
      readonly requestId: RequestId;
      readonly empty?: true;
      readonly recipe?: true;
    },
    commandId: CommandId,
    principal: Principal,
  ) => Effect.Effect<unknown, { readonly message: string }>;
}

/** Run one at a time by its caller, so zcp is not asked the same twice at once. */
export const makeAskedValues =
  (deps: AskedValuesDeps) =>
  (only?: ConversationId): Effect.Effect<void> =>
    Effect.gen(function* () {
      for (const { conversationId, requestId, ...value } of yield* deps.asks(only)) {
        const held = yield* deps.held(value);
        if (held === null || held === false) continue;
        yield* deps
          .deliver(
            conversationId,
            {
              _tag: "ValueHeldTold",
              requestId,
              ...(held === "leftEmpty" ? { empty: true as const } : {}),
              ...(held === "recipe" ? { recipe: true as const } : {}),
            },
            CommandId.make(`value-held:${requestId}`),
            { kind: "engine" },
          )
          .pipe(
            Effect.catch((error) =>
              Effect.logWarning("zerops asks: a value that is there did not close its ask", {
                conversationId,
                requestId,
                message: error.message,
              }),
            ),
          );
      }
    });

/**
 * What main's services run, for telling that one moved: its commit, and whether it is building. A
 * restart is no move: a card's own Save restarts what reads the value, and HQ tells how it ended.
 */
export const mainRunsKey = (runs: ReadonlyArray<HqRun> | undefined): string =>
  JSON.stringify(
    (runs ?? [])
      .filter((run) => run.slot === "main")
      .map((run) => [run.repo, run.part, run.commit, run.state === "building"])
      .toSorted(),
  );
