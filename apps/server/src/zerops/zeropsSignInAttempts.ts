/**
 * Each attempt to sign an agent in, from its start until HQ heard how it ended and its person is
 * done with it.
 *
 * HQ logs one line per attempt, so its operators read where people stop. The login walker writes
 * the record; it outlives a restart in the server's state directory (`sign-in-attempts.json`), so
 * an attempt a restart ended is told too, and one that ended while its person was away waits for
 * them over any restart (`unfinished`). It holds no code and no address, and the person's id never
 * leaves the Mate.
 *
 * @module zeropsSignInAttempts
 */
import { ZeropsAgentId, ZeropsUserId } from "@t3tools/contracts";
import { SignInEnd, SignInReach } from "@t3tools/shared/mateLink";
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as FileSystem from "effect/FileSystem";
import * as Layer from "effect/Layer";
import * as Path from "effect/Path";
import * as PubSub from "effect/PubSub";
import * as Ref from "effect/Ref";
import * as Schema from "effect/Schema";
import * as Semaphore from "effect/Semaphore";
import * as Stream from "effect/Stream";
import * as SecureRandom from "effect/crypto/SecureRandom";

import { writeFileStringAtomically } from "../atomicWrite.ts";
import { ServerConfig } from "../config.ts";
import { readKept } from "./keptFile.ts";

/** A rejected code asks for another: the attempt got no less far. */
const REACHES = SignInReach.literals;

/** An HQ that acknowledges none leaves this many, the newest. */
const KEPT_AT_MOST = 50;

const SignInAttempt = Schema.Struct({
  /** Its delivery's id. */
  id: Schema.String,
  /** The login it signs in, by signer key. */
  key: Schema.String,
  agentId: ZeropsAgentId,
  startedBy: Schema.optionalKey(ZeropsUserId),
  startedAt: Schema.DateTimeUtcFromString,
  reached: SignInReach,
  ended: Schema.optionalKey(Schema.Struct({ how: SignInEnd, ms: Schema.Int })),
  /** HQ acknowledged how it ended. */
  told: Schema.optionalKey(Schema.Literal(true)),
  /** Its person finished it, stopped it, put its failure away or started again. */
  settled: Schema.optionalKey(Schema.Literal(true)),
});
export type SignInAttempt = typeof SignInAttempt.Type;
export type EndedSignInAttempt = SignInAttempt & Required<Pick<SignInAttempt, "ended">>;

const SignInAttempts = Schema.fromJsonString(Schema.Array(SignInAttempt));
type SignInAttempts = typeof SignInAttempts.Type;
const decodeAttempts = Schema.decodeUnknownOption(SignInAttempts);
const encodeAttempts = Schema.encodeEffect(SignInAttempts);

export interface SignInAttemptStore {
  /** What this server's start found ended without its person: a stop before it, the hour, a failure. */
  readonly unfinished: ReadonlyArray<EndedSignInAttempt>;
  readonly begin: (
    attempt: Pick<SignInAttempt, "key" | "agentId" | "startedAt"> & {
      readonly startedBy: ZeropsUserId | undefined;
    },
  ) => Effect.Effect<void>;
  /** The login's running attempt got this far. */
  readonly reach: (key: string, reached: SignInReach) => Effect.Effect<void>;
  readonly end: (key: string, how: SignInEnd) => Effect.Effect<void>;
  /** The login's person put its failure away. */
  readonly putAway: (key: string) => Effect.Effect<void>;
  /** The ended attempts HQ has not acknowledged. */
  readonly ended: Effect.Effect<ReadonlyArray<EndedSignInAttempt>>;
  /** HQ acknowledged the attempt. */
  readonly told: (id: string) => Effect.Effect<void>;
  /** Fires after each end. */
  readonly changes: Stream.Stream<void>;
}

const hasEnded = (attempt: SignInAttempt): attempt is EndedSignInAttempt =>
  attempt.ended !== undefined;

const endedAs = (attempt: SignInAttempt, how: SignInEnd, now: DateTime.Utc): SignInAttempt => ({
  ...attempt,
  ended: {
    how,
    ms: Math.max(0, DateTime.toEpochMillis(now) - DateTime.toEpochMillis(attempt.startedAt)),
  },
  ...(how === "signed-in" || how === "cancelled" ? { settled: true as const } : {}),
});

const settle =
  (key: string) =>
  (attempt: SignInAttempt): SignInAttempt =>
    attempt.key === key && hasEnded(attempt) && attempt.settled !== true
      ? { ...attempt, settled: true }
      : attempt;

/** The store over what the last run kept, handing each change whole to `keep`. */
export const makeSignInAttempts = (input: {
  readonly kept: SignInAttempts;
  readonly keep: (all: SignInAttempts) => Effect.Effect<void>;
  readonly id: Effect.Effect<string>;
}) =>
  Effect.gen(function* () {
    const startedAt = yield* DateTime.now;
    const found = input.kept.map((attempt) =>
      hasEnded(attempt) ? attempt : endedAs(attempt, "restarted", startedAt),
    );
    const attempts = yield* Ref.make<SignInAttempts>(found);
    if (!input.kept.every(hasEnded)) yield* input.keep(found);
    const writes = yield* Semaphore.make(1);
    const moved = yield* PubSub.unbounded<void>();
    const update = (change: (all: SignInAttempts) => SignInAttempts) =>
      writes.withPermits(1)(
        Effect.gen(function* () {
          const before = yield* Ref.get(attempts);
          const next = change(before).filter(
            (attempt) => attempt.told !== true || attempt.settled !== true,
          );
          if (next.length === before.length && next.every((attempt, at) => attempt === before[at]))
            return;
          yield* Ref.set(attempts, next);
          yield* input.keep(next);
        }).pipe(Effect.uninterruptible),
      );
    const updateRunning = (key: string, change: (attempt: SignInAttempt) => SignInAttempt) =>
      update((all) =>
        all.map((attempt) =>
          attempt.key === key && !hasEnded(attempt) ? change(attempt) : attempt,
        ),
      );
    return {
      unfinished: found.filter(hasEnded).filter((attempt) => attempt.settled !== true),
      begin: ({ key, agentId, startedAt, startedBy }) =>
        Effect.flatMap(input.id, (id) =>
          update((all) =>
            [
              ...all.map(settle(key)),
              {
                id,
                key,
                agentId,
                startedAt,
                reached: "started" as const,
                ...(startedBy === undefined ? {} : { startedBy }),
              },
            ].slice(-KEPT_AT_MOST),
          ),
        ),
      reach: (key, reached) =>
        updateRunning(key, (attempt) =>
          REACHES.indexOf(reached) > REACHES.indexOf(attempt.reached)
            ? { ...attempt, reached }
            : attempt,
        ),
      end: (key, how) =>
        DateTime.now.pipe(
          Effect.flatMap((now) => updateRunning(key, (attempt) => endedAs(attempt, how, now))),
          Effect.andThen(PubSub.publish(moved, undefined)),
        ),
      putAway: (key) => update((all) => all.map(settle(key))),
      ended: Effect.map(Ref.get(attempts), (all) =>
        all.filter(hasEnded).filter((attempt) => attempt.told !== true),
      ),
      told: (id) =>
        update((all) =>
          all.map((attempt) => (attempt.id === id ? { ...attempt, told: true as const } : attempt)),
        ),
      changes: Stream.fromPubSub(moved),
    } satisfies SignInAttemptStore;
  });

/** The one record of a running server: the login walker writes it, the link to HQ tells it. */
export class ZeropsSignInAttempts extends Context.Service<
  ZeropsSignInAttempts,
  SignInAttemptStore
>()("t3/zerops/zeropsSignInAttempts") {}

export const layer = Layer.effect(
  ZeropsSignInAttempts,
  Effect.gen(function* () {
    const { stateDir } = yield* ServerConfig;
    const fs = yield* FileSystem.FileSystem;
    const path = yield* Path.Path;
    const random = yield* SecureRandom.SecureRandom;
    const file = path.join(stateDir, "sign-in-attempts.json");
    const kept = yield* readKept(file, decodeAttempts);
    if (kept.kind === "unreadable")
      yield* Effect.logWarning("zerops sign-in attempts: record unreadable", {
        reason: kept.reason,
      });
    return yield* makeSignInAttempts({
      kept: kept.kind === "read" ? kept.value : [],
      keep: (all) =>
        encodeAttempts(all).pipe(
          Effect.flatMap((contents) => writeFileStringAtomically({ filePath: file, contents })),
          Effect.provideService(FileSystem.FileSystem, fs),
          Effect.provideService(Path.Path, path),
          Effect.catch((error) =>
            Effect.logWarning("zerops sign-in attempts: record not kept", { reason: error._tag }),
          ),
        ),
      id: random.uuidV4().pipe(Effect.orDie),
    });
  }),
);
