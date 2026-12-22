import { TurnId, type ProviderEvent } from "@t3tools/contracts";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as Schema from "effect/Schema";
import type * as CodexClient from "effect-codex-app-server/client";
import * as CodexErrors from "effect-codex-app-server/errors";
import * as EffectCodexSchema from "effect-codex-app-server/schema";

/** How long Codex may take to announce the turn it compacts in; it does so within milliseconds. */
const COMPACTION_START_SECONDS = 30;

/**
 * A Codex session's own compactions. `thread/compact/start` answers `{}` and Codex names the turn
 * it compacts in with the `turn/started` that follows, so the start waits for that name. The
 * engine sends one turn at a time, so the next turn the thread starts is the compaction's.
 */
export function makeCodexCompaction(client: CodexClient.CodexAppServerClient["Service"]) {
  let waiting: Deferred.Deferred<TurnId> | undefined;
  return {
    /** The thread's own `turn/started`. */
    turnStarted: (turnId: TurnId) =>
      Effect.suspend(() => {
        const waiter = waiting;
        waiting = undefined;
        return waiter === undefined ? Effect.void : Deferred.succeed(waiter, turnId);
      }).pipe(Effect.asVoid),
    /** Starts a compaction and gives the turn it runs in. */
    start: (providerThreadId: string): Effect.Effect<TurnId, CodexErrors.CodexAppServerError> =>
      Effect.suspend(() => {
        // Armed before the request: the turn may be announced before the request is answered.
        const waiter = Deferred.makeUnsafe<TurnId>();
        waiting = waiter;
        return client.request("thread/compact/start", { threadId: providerThreadId }).pipe(
          Effect.andThen(Deferred.await(waiter)),
          Effect.timeoutOrElse({
            duration: `${COMPACTION_START_SECONDS} seconds`,
            orElse: () =>
              Effect.fail(
                CodexErrors.CodexAppServerRequestError.internalError(
                  `Codex didn't start summarising in ${String(COMPACTION_START_SECONDS)} seconds`,
                ),
              ),
          }),
          Effect.ensuring(
            Effect.sync(() => {
              if (waiting === waiter) waiting = undefined;
            }),
          ),
        );
      }),
  };
}

const readItemStarted = Schema.decodeUnknownOption(EffectCodexSchema.V2ItemStartedNotification);
const readTokenUsage = Schema.decodeUnknownOption(
  EffectCodexSchema.V2ThreadTokenUsageUpdatedNotification,
);

/**
 * What the conversation holds once Codex compacted it: Codex says the new size between the
 * compaction's start and its end. The size as of `event`, undefined while none came.
 */
export function makeCodexCompactedSize() {
  let size: number | undefined;
  return (event: ProviderEvent): number | undefined => {
    if (event.method === "item/started") {
      const started = readItemStarted(event.payload);
      if (started._tag === "Some" && started.value.item.type === "contextCompaction")
        size = undefined;
    } else if (event.method === "thread/tokenUsage/updated") {
      const usage = readTokenUsage(event.payload);
      if (usage._tag === "Some" && usage.value.tokenUsage.last.totalTokens > 0)
        size = usage.value.tokenUsage.last.totalTokens;
    }
    return size;
  };
}
