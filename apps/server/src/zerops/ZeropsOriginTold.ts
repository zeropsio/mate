/**
 * ZeropsOriginTold — HQ's origin of a repository answers the Mate's own asks of it (mate-link.md,
 * origin delivery; Karel 12-21 #1579 R5).
 *
 * HQ delivers `{type:"origin", repo, origin, delivery}` in each write that moves the origin of one
 * of the application's repositories. Every conversation holding an open origin or mirror ask of
 * that repository, or an origin ask of the same address, is told it (`OriginTold`, through `MateEngineService.deliver`) under
 * `origin:<delivery>:<conversation>`, so a delivery told again acts once; its domain answers the
 * asks the origin settles and leaves the rest. The delivery is acked only once every such
 * conversation recorded it and every record was read: otherwise HQ tells it again on the next link.
 * So an answer no longer waits on a tab that shows the conversation.
 *
 * It reads and writes nothing of the engine itself: `ZeropsHqLink`, a wiring file, binds it to the
 * Mate's engine (the engine boundary, `t3code/engine-boundary`).
 *
 * @module ZeropsOriginTold
 */
import {
  CommandId,
  type CommandResult,
  type ConversationId,
  type Principal,
  type Rejection,
} from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import type { KeyLinkDown } from "@t3tools/shared/mateLink";

type OriginDelivery = Omit<Extract<KeyLinkDown, { type: "origin" }>, "type">;

/** What the answer reads and does: the Mate engine's `originAsks`, `deliver` and `unkeptRefusal`. */
export interface OriginToldDeps {
  /** The conversations whose open asks an origin of `repo` at `url` may answer; whether all were read. */
  readonly asks: (
    repo: string,
    url: string | null,
  ) => Effect.Effect<{
    readonly conversationIds: ReadonlyArray<ConversationId>;
    readonly complete: boolean;
  }>;
  /** Delivers one command to a conversation; a failure is one the engine could not record now. */
  readonly deliver: (
    conversationId: ConversationId,
    command: {
      readonly _tag: "OriginTold";
      readonly repo: string;
      readonly origin: OriginDelivery["origin"];
    },
    commandId: CommandId,
    principal: Principal,
  ) => Effect.Effect<CommandResult, { readonly message: string }>;
  /** The refusal of a command the engine kept nothing of (an update draining the Mate). */
  readonly unkept: (result: CommandResult) => Rejection | undefined;
}

/** Tells HQ's origin delivery to every conversation it may answer; true once it may be acked. */
export const makeOriginTold =
  (deps: OriginToldDeps) =>
  ({ repo, origin, delivery }: OriginDelivery): Effect.Effect<boolean> =>
    Effect.gen(function* () {
      const { conversationIds, complete } = yield* deps.asks(repo, origin?.url ?? null);
      let recorded = complete;
      for (const conversationId of conversationIds) {
        const told = yield* deps
          .deliver(
            conversationId,
            { _tag: "OriginTold", repo, origin },
            CommandId.make(`origin:${delivery}:${conversationId}`),
            { kind: "engine" },
          )
          .pipe(
            Effect.flatMap((result) => {
              const unkept = deps.unkept(result);
              return unkept === undefined
                ? Effect.succeed(true)
                : Effect.fail({ message: unkept.detail ?? unkept.reason });
            }),
            Effect.catch((error) =>
              Effect.logWarning("zerops origin: a conversation did not record HQ's origin", {
                conversationId,
                repo,
                message: error.message,
              }).pipe(Effect.as(false)),
            ),
          );
        recorded = recorded && told;
      }
      return recorded;
    });
