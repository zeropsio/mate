/**
 * ZeropsChiefRestart — a Mate that becomes or stops being the Chief says so to zcp (spec-mate
 * §2.11, §3.11, TC-18).
 *
 * zcp reads once, when it starts, whether this Mate is a Chief, and runs inside
 * each provider session. So when HQ's `chief` link value (`ZeropsHqLink`'s `chief`) makes this
 * Mate the Chief or ends that, every conversation the engine holds is told to rotate its session
 * (`RotateSession{reason:"chief", fresh:false}`, through `MateEngineService.deliver`). The engine
 * closes the session between turns, never under a running one, and opens the next resuming the
 * same thread, with a fresh zcp. A rotation does not wait for the agent's background work: that
 * work ends as lost (`decide.rotate.unit.test.ts`), so a mark moving between other Mates rotates nothing.
 *
 * The first value a process hears is compared with the one the Mate kept (`ZeropsLinkValues`); with none kept it restarts nothing.
 * Each delivery carries `chief:<conversation>:<millisecond this process began hearing>:<change number>`: one id per
 * change, so becoming the Chief again rotates again and is not answered by the old receipt. A conversation that did
 * not record its rotation (archived, an update's fence, a store that failed) stays owed one and is told again at its next
 * commit, which its next message or its unarchive makes; the new session opens before a run that has not been sent yet.
 *
 * It reads and writes nothing of the engine itself: `ZeropsHqLink`, a wiring file, binds it to the
 * Mate's engine (the engine boundary, `t3code/engine-boundary`).
 *
 * @module ZeropsChiefRestart
 */
import {
  CommandId,
  type ConversationId,
  type Principal,
  type RotateSession,
} from "@t3tools/contracts";
import * as Clock from "effect/Clock";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

/** What the restart reads and does: the Mate engine's `conversations` and `deliver`. */
export interface ChiefRestartDeps {
  /** Every conversation the engine holds, read or not; none while they cannot be listed. */
  readonly conversations: Effect.Effect<ReadonlyArray<ConversationId> | undefined>;
  /** The conversation of each step the engine commits. */
  readonly commits: Stream.Stream<ConversationId>;
  /** Delivers one command to a conversation; a failure is one the engine could not record now. */
  readonly deliver: (
    conversationId: ConversationId,
    command: RotateSession,
    commandId: CommandId,
    principal: Principal,
  ) => Effect.Effect<{ readonly _tag: string }, { readonly message: string }>;
  /** This Mate's own project: it is the Chief while the mark names it. */
  readonly projectId: string;
  /** The Chief value the Mate kept from before (`ZeropsLinkValues`). */
  readonly kept: Option.Option<{ readonly projectId: string | null }>;
}

interface ChiefRestart {
  /** HQ's Chief value at `version`: the project its mark names, or none. */
  readonly heard: (version: number, projectId: string | null) => Effect.Effect<void>;
}

export const makeChiefRestart = (deps: ChiefRestartDeps) =>
  Effect.gen(function* () {
    // None until the first value, which then only records, when the Mate kept no Chief.
    const wasChief = yield* Ref.make(
      Option.map(deps.kept, ({ projectId }) => projectId === deps.projectId),
    );
    // One id per change, across restarts of this process too: becoming the Chief again is a new
    // change, never answered by the old change's receipt.
    const run = yield* Clock.currentTimeMillis;
    const changes = yield* Ref.make(0);
    /** The change each conversation has not recorded its rotation for. */
    const owed = new Map<ConversationId, number>();
    /** The change no conversation was told, as they could not be listed. */
    let unlisted: number | undefined;

    const tell = (conversationId: ConversationId, change: number) =>
      deps
        .deliver(
          conversationId,
          { _tag: "RotateSession", reason: "chief", fresh: false, seed: null },
          CommandId.make(`chief:${conversationId}:${run}:${change}`),
          { kind: "engine" },
        )
        .pipe(
          Effect.flatMap((result) =>
            result._tag === "Rejected"
              ? Effect.fail({ message: "the conversation refused it" })
              : Effect.sync(() => {
                  if (owed.get(conversationId) === change) owed.delete(conversationId);
                }),
          ),
          Effect.catch((error) =>
            Effect.logWarning("zerops chief restart: a rotation is owed, not recorded yet", {
              conversationId,
              message: error.message,
            }),
          ),
        );

    const tellEvery = (change: number) =>
      Effect.gen(function* () {
        const conversations = yield* deps.conversations;
        unlisted = conversations === undefined ? change : undefined;
        for (const conversationId of conversations ?? []) owed.set(conversationId, change);
        for (const conversationId of conversations ?? []) yield* tell(conversationId, change);
      });

    yield* deps.commits.pipe(
      Stream.runForEach((conversationId) => {
        if (unlisted !== undefined) return tellEvery(unlisted);
        const change = owed.get(conversationId);
        return change === undefined ? Effect.void : tell(conversationId, change);
      }),
      Effect.forkScoped,
    );

    return {
      heard: (version, projectId) =>
        Effect.gen(function* () {
          const isChief = projectId === deps.projectId;
          const was = yield* Ref.getAndSet(wasChief, Option.some(isChief));
          if (Option.isNone(was) || was.value === isChief) return;
          const change = yield* Ref.updateAndGet(changes, (n) => n + 1);
          yield* Effect.logInfo("zerops chief mark came or went: every session rotates", {
            version,
            isChief,
          });
          yield* tellEvery(change);
        }),
    } satisfies ChiefRestart;
  });
