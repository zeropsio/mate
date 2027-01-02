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
 * The same reads of HQ's state answer the open asks to send a change to GitHub: the sends its
 * change rows show (`githubSends`) are told to every conversation with an open ask
 * (`GithubSendsTold`), whose domain answers the ask a `done` send at its head settles. HQ tells
 * no send's end on the link, so a send that ends while no tab shows its card is heard at the next
 * link opening or the next ask.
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
import * as Queue from "effect/Queue";
import * as Stream from "effect/Stream";
import { githubSendsOf } from "@t3tools/shared/hqChanges";
import type { HqMateState, KeyLinkDown } from "@t3tools/shared/mateLink";

type OriginDelivery = Omit<Extract<KeyLinkDown, { type: "origin" }>, "type">;

/** What the answer reads and does: the Mate engine's `originAsks`, `deliver` and `unkeptRefusal`. */
export interface OriginToldDeps {
  /** Without a repository, check for any open origin, mirror or GitHub send ask before reading HQ. */
  readonly asks: (
    repo: string | undefined,
    url: string | null,
  ) => Effect.Effect<{
    readonly conversationIds: ReadonlyArray<ConversationId>;
    readonly complete: boolean;
  }>;
  /** Delivers one command to a conversation; a failure is one the engine could not record now. */
  readonly deliver: (
    conversationId: ConversationId,
    command:
      | {
          readonly _tag: "OriginTold";
          readonly repo: string;
          readonly origin: OriginDelivery["origin"];
        }
      | { readonly _tag: "GithubSendsTold"; readonly sends: ReadonlyArray<GithubSendTold> },
    commandId: CommandId,
    principal: Principal,
  ) => Effect.Effect<CommandResult, { readonly message: string }>;
  /** The refusal of a command the engine kept nothing of (an update draining the Mate). */
  readonly unkept: (result: CommandResult) => Rejection | undefined;
}

/** Tells HQ's origin delivery to every conversation it may answer; true once it may be acked. */
export const makeOriginTold =
  (deps: OriginToldDeps, checks?: Queue.Dequeue<void>) =>
  ({ repo, origin, delivery }: OriginDelivery): Effect.Effect<boolean> =>
    Effect.gen(function* () {
      const { conversationIds, complete } = yield* deps.asks(repo, origin?.url ?? null);
      let recorded = complete;
      for (const conversationId of conversationIds) {
        if (checks && (yield* Queue.size(checks)) > 0) break;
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

/** One send of a Mate's change as HQ's state shows it, as the engine is told it. */
interface GithubSendTold {
  readonly change: number;
  readonly repo: string;
  readonly head: string;
  readonly state: string;
  readonly at: string;
  readonly url: string | null;
}

/** The sends HQ's state shows on the Mate's own changes. */
const sendsOf = (state: Pick<HqMateState, "changes">): ReadonlyArray<GithubSendTold> =>
  state.changes.flatMap((change) =>
    githubSendsOf(change).map((send) => ({
      change: send.change,
      repo: send.repo,
      head: send.head,
      state: send.state,
      at: send.at,
      url: send.pullRequest?.url ?? null,
    })),
  );

/** Tells the sends HQ's state shows to each conversation with an open ask; true once each recorded them. */
const tellSends = (
  deps: OriginToldDeps,
  conversationIds: ReadonlyArray<ConversationId>,
  sends: ReadonlyArray<GithubSendTold>,
  delivery: string,
): Effect.Effect<boolean> =>
  Effect.gen(function* () {
    let recorded = true;
    if (!sends.some((send) => send.state === "done")) return recorded;
    for (const conversationId of conversationIds) {
      const told = yield* deps
        .deliver(
          conversationId,
          { _tag: "GithubSendsTold", sends },
          CommandId.make(`github-sends:${delivery}:${conversationId}`),
          { kind: "engine" },
        )
        .pipe(
          // Refused unkept (an update draining the Mate): told again at the next read.
          Effect.flatMap((result) => {
            const unkept = deps.unkept(result);
            if (unkept !== undefined)
              return Effect.fail({ message: unkept.detail ?? unkept.reason });
            return Effect.succeed(true);
          }),
          Effect.catch((error) =>
            Effect.logWarning("zerops GitHub sends: a conversation did not record HQ's sends", {
              conversationId,
              message: error.message,
            }).pipe(Effect.as(false)),
          ),
        );
      recorded = recorded && told;
    }
    return recorded;
  });

export interface OriginRecoveryDeps extends OriginToldDeps {
  readonly opened: Stream.Stream<void>;
  readonly current: Effect.Effect<Pick<HqMateState, "repos" | "changes"> | null>;
}

export const makeOriginRecovery = Effect.fnUntraced(function* (
  deps: OriginRecoveryDeps,
  fresh: Effect.Effect<string>,
) {
  // One read covers every ask already open. An ask that opens during it needs another read.
  const checks = yield* Queue.sliding<void>(1);
  const tell = makeOriginTold(deps);
  const tellCurrent = makeOriginTold(deps, checks);
  const recover = Effect.gen(function* () {
    const asks = yield* deps.asks(undefined, null);
    if (asks.conversationIds.length === 0) return asks.complete;
    const state = yield* deps.current;
    if (state === null) return false;
    let complete = asks.complete;
    for (const { name, origin } of state.repos) {
      if (origin == null) continue;
      const recorded = yield* tellCurrent({
        repo: name,
        origin,
        delivery: yield* fresh,
      });
      if (!recorded) complete = false;
    }
    if (!(yield* tellSends(deps, asks.conversationIds, sendsOf(state), yield* fresh)))
      complete = false;
    return complete;
  });

  const open = Effect.asVoid(Queue.offer(checks, undefined));
  let retry = false;
  yield* deps.opened.pipe(
    Stream.runForEach(() => open),
    Effect.forkScoped,
  );
  yield* Effect.gen(function* () {
    yield* Queue.take(checks);
    retry = false;
    if (!(yield* recover)) retry = true;
  }).pipe(Effect.forever, Effect.forkScoped);
  return {
    open,
    ping: Effect.suspend(() => (retry ? open : Effect.void)),
    delivery: (frame: OriginDelivery) =>
      Effect.tap(tell(frame), (recorded) =>
        Effect.sync(() => {
          if (!recorded) retry = true;
        }),
      ),
  };
});
