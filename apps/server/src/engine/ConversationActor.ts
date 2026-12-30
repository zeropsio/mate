/**
 * One fiber per owner (a conversation, or a crew) and one writer. Its loop takes the next envelope from a bounded
 * mailbox (producers wait when it is full; nothing is dropped), decides, commits the step in one
 * transaction, adopts the state the commit folded, publishes the committed events in commit order,
 * writes the watch lines they call for (`watch.ts`), rings the worker and the scheduler when the step queued effects or touched wakes, and completes
 * the producer's reply. A failed commit reloads the state from the store, so the actor never runs
 * ahead of the record.
 *
 * @module engine/ConversationActor
 */
import * as Clock from "effect/Clock";
import * as Deferred from "effect/Deferred";
import * as Effect from "effect/Effect";
import * as PubSub from "effect/PubSub";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import type * as Scope from "effect/Scope";
import { Rejection, type CommandResult, type ConversationId } from "@t3tools/contracts";

import type { EngineSignalsShape } from "./EngineSignals.ts";
import type { Domain, OwnerEnvelope, OwnerEvent } from "./owners.ts";
import type { EngineStoreError, OwnerStore } from "./store/EngineStore.ts";

/** The conversation refused the command; the reason is the engine's rule, not a failure. */
export class CommandRejected extends Schema.TaggedError<CommandRejected>()("CommandRejected", {
  rejection: Rejection,
}) {
  override get message(): string {
    return `command rejected: ${this.rejection.reason}`;
  }
}

/** `decide` threw: a bug, reported to the producer instead of killing the conversation's fiber. */
class EngineDecideFailed extends Schema.TaggedError<EngineDecideFailed>()("EngineDecideFailed", {
  cause: Schema.Defect(),
}) {}

export type Accepted = Extract<CommandResult, { _tag: "Accepted" }> & {
  readonly duplicate: boolean;
};
type Reply = { readonly result: CommandResult; readonly duplicate: boolean };
export type StepFailure = EngineStoreError | EngineDecideFailed;

interface Mail<C> {
  readonly envelope: OwnerEnvelope<C>;
  readonly reply: Deferred.Deferred<Reply, StepFailure>;
}

/** An owner's actor: its one writer. */
export interface OwnerActor<S, C, E> {
  readonly conversationId: ConversationId;
  /** A person's command: the accepted result, or the rejection as an error. */
  readonly ask: (
    envelope: OwnerEnvelope<C>,
  ) => Effect.Effect<Accepted, CommandRejected | StepFailure>;
  /** An engine fiber's input: returns once committed; a rejection is not its failure. */
  readonly tell: (envelope: OwnerEnvelope<C>) => Effect.Effect<CommandResult, StepFailure>;
  /** Committed events, in commit order. */
  readonly subscribe: Effect.Effect<PubSub.Subscription<E>, never, Scope.Scope>;
  readonly state: Effect.Effect<S>;
  /** Waits until the newest step has settled, its hooks after the commit included. */
  readonly afterCommit: Effect.Effect<void>;
  readonly mailboxSize: Effect.Effect<number>;
}

export interface ConversationActorOptions {
  readonly mailboxCapacity?: number;
}

const DEFAULT_MAILBOX_CAPACITY = 256;

export const makeOwnerActor = Effect.fn("makeOwnerActor")(function* <
  S extends { readonly headSeq: number },
  C extends { readonly _tag: string },
  E extends OwnerEvent,
  D,
>(
  domain: Domain<S, C, E, D>,
  conversationId: ConversationId,
  store: OwnerStore<S, C, E, D>,
  signals: EngineSignalsShape,
  options: ConversationActorOptions = {},
  /**
   * What an owner's commit does beside its events: a conversation's watch lines, a crew's word
   * that its work in flight moved (`outboxChanged`: an effect asked or its outcome recorded).
   */
  afterCommit?: (
    events: ReadonlyArray<E>,
    outboxChanged: boolean,
    state: S,
    command: C,
    now: number,
  ) => Effect.Effect<void>,
) {
  const initial = yield* store.load(conversationId);
  const state = yield* Ref.make(initial);
  const mailbox = yield* Queue.bounded<Mail<C>>(
    options.mailboxCapacity ?? DEFAULT_MAILBOX_CAPACITY,
  );
  const published = yield* PubSub.unbounded<E>();
  // Only a conversation's commits move a view the grafts read.
  const publishesChanges = domain.kind === "conversation";

  // An awake worker can claim the new row before this step rings the outbox.
  let receipt = Effect.void;
  const step = Effect.fnUntraced(function* (mail: Mail<C>) {
    receipt = Effect.asVoid(Effect.exit(Deferred.await(mail.reply)));
    const before = yield* Ref.get(state);
    const now = yield* Clock.currentTimeMillis;
    const decision = yield* Effect.try({
      try: () => domain.decide(before, mail.envelope, now),
      catch: (cause) => new EngineDecideFailed({ cause }),
    });
    const committed = yield* store
      .commit({ envelope: mail.envelope, decision, state: before, now })
      .pipe(
        Effect.tapError(() =>
          store.load(conversationId).pipe(
            Effect.flatMap((reloaded) => Ref.set(state, reloaded)),
            Effect.ignore,
          ),
        ),
      );
    yield* Ref.set(state, committed.state);
    if (committed.events.length > 0) {
      yield* PubSub.publishAll(published, committed.events);
      if (publishesChanges) {
        yield* PubSub.publish(signals.commits, conversationId);
      }
    }
    if (afterCommit !== undefined) {
      yield* afterCommit(
        committed.events,
        committed.outboxChanged,
        committed.state,
        mail.envelope.command,
        now,
      );
    }
    if (committed.outboxChanged) yield* signals.effects.ring;
    if (committed.wakesChanged) yield* signals.wakes.ring;
    return { result: committed.result, duplicate: committed.duplicate };
  });

  yield* Queue.take(mailbox).pipe(
    Effect.flatMap((mail) =>
      Effect.uninterruptible(
        step(mail).pipe(
          Effect.exit,
          Effect.flatMap((exit) => Deferred.done(mail.reply, exit)),
        ),
      ),
    ),
    Effect.forever,
    Effect.forkScoped,
  );
  yield* Effect.addFinalizer(() => Queue.shutdown(mailbox));

  const submit = (envelope: OwnerEnvelope<C>) =>
    Effect.gen(function* () {
      const reply = yield* Deferred.make<Reply, StepFailure>();
      yield* Queue.offer(mailbox, { envelope, reply });
      return yield* Deferred.await(reply);
    });

  return {
    conversationId,
    ask: (envelope) =>
      submit(envelope).pipe(
        Effect.flatMap(({ result, duplicate }) =>
          result._tag === "Accepted"
            ? Effect.succeed({ ...result, duplicate })
            : Effect.fail(new CommandRejected({ rejection: result.rejection })),
        ),
      ),
    tell: (envelope) => submit(envelope).pipe(Effect.map(({ result }) => result)),
    subscribe: PubSub.subscribe(published),
    state: Ref.get(state),
    afterCommit: Effect.suspend(() => receipt),
    mailboxSize: Queue.size(mailbox),
  } satisfies OwnerActor<S, C, E>;
});
