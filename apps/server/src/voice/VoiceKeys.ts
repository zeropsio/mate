/**
 * VoiceKeys — the one OpenAI key voice runs on in this Mate, and whose it is.
 *
 * The key is kept with the person who added it (their session subject) and is there only while HQ
 * names them the Mate's owner: `current` and `changes` read that with the key, so whoever the Mate
 * goes to, and whenever a save lands, nobody else's key is ever used or shown. The offboarding pass
 * takes such a key off the disk (`ZeropsOffboarding`). Outside a Zerops Mate nobody is named owner
 * and the key is there for its person.
 *
 * In a Zerops container the key is a root-only file, written and read through `sudo`, so an
 * ordinary read in the container (the agent's tools, a terminal) does not show it. Outside a
 * container it is a server secret. Either way it is never in settings, a client, a log or the
 * agent's environment.
 *
 * @module voice/VoiceKeys
 */
import * as Context from "effect/Context";
import * as DateTime from "effect/DateTime";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import {
  SessionSubject,
  VoiceError,
  VoiceLanguage,
  type VoiceSetSpeechInput,
  VoiceSound,
  zeropsUserIdOf,
} from "@t3tools/contracts";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as ProcessRunnerModule from "../processRunner.ts";
import { type MateOwner, ZeropsMateOwner } from "../zerops/ZeropsMateOwner.ts";

/** The key as the Mate keeps it. */
export const StoredVoiceKey = Schema.Struct({
  key: Schema.String,
  /** The session subject of the person who added it: the only one who uses it. */
  addedBy: Schema.String,
  addedAt: Schema.String,
  /** What its person speaks; absent on a key kept before it was asked for. */
  language: Schema.optionalKey(VoiceLanguage),
  /** The voice the Mate speaks to them with; absent while they picked none. */
  sound: Schema.optionalKey(VoiceSound),
});
export type StoredVoiceKey = typeof StoredVoiceKey.Type;

const decodeStored = Schema.decodeUnknownOption(Schema.fromJsonString(StoredVoiceKey));
const encodeStored = (stored: StoredVoiceKey) => JSON.stringify(stored);

/** Where the key is kept: three plain file acts. */
export interface VoiceKeyStore {
  readonly read: Effect.Effect<Option.Option<StoredVoiceKey>, VoiceError>;
  readonly write: (stored: StoredVoiceKey) => Effect.Effect<void, VoiceError>;
  readonly remove: Effect.Effect<void, VoiceError>;
  /** Clears what a save cut off half way left behind: a key nothing would remove any more. */
  readonly tidy: Effect.Effect<void, VoiceError>;
}

const storageFailed = (what: string) => () =>
  new VoiceError({ refusal: "storage-failed", detail: `Mate could not ${what} the voice key.` });

const SECRET_NAME = "voice-openai";

/** The key as a server secret (0600, the server's own user): outside a container. */
export const secretKeyStore = (
  secrets: ServerSecretStore.ServerSecretStore["Service"],
): VoiceKeyStore => ({
  read: secrets
    .get(SECRET_NAME)
    .pipe(
      Effect.map(Option.flatMap((bytes) => decodeStored(new TextDecoder().decode(bytes)))),
      Effect.mapError(storageFailed("read")),
    ),
  write: (stored) =>
    secrets
      .set(SECRET_NAME, new TextEncoder().encode(encodeStored(stored)))
      .pipe(Effect.mapError(storageFailed("keep"))),
  remove: secrets.remove(SECRET_NAME).pipe(Effect.mapError(storageFailed("remove"))),
  tidy: Effect.void,
});

/**
 * The key as a root-only file (0600, owned by root) beside the server's secrets: written and read
 * through `sudo`, its value only on a pipe, never in a command's arguments.
 */
export const rootFileKeyStore = (
  runner: ProcessRunnerModule.ProcessRunner["Service"],
  path: string,
): VoiceKeyStore => {
  const sudo = (script: string, stdin?: string) =>
    runner
      .run({
        command: "sudo",
        args: ["-n", "sh", "-c", script, "sh", path],
        timeout: "15 seconds",
        maxOutputBytes: 8192,
        ...(stdin === undefined ? {} : { stdin }),
      })
      .pipe(
        Effect.flatMap((out) =>
          out.code === 0 ? Effect.succeed(out.stdout) : Effect.fail(out.code),
        ),
      );
  return {
    read: sudo('if [ -e "$1" ]; then cat "$1"; fi').pipe(
      Effect.map((text) => (text.trim() === "" ? Option.none() : decodeStored(text))),
      Effect.mapError(storageFailed("read")),
    ),
    write: (stored) =>
      sudo(
        'umask 077 && cat > "$1.new" && chown root:root "$1.new" && mv -f "$1.new" "$1" || { code=$?; rm -f "$1.new"; exit "$code"; }',
        encodeStored(stored),
      ).pipe(Effect.asVoid, Effect.mapError(storageFailed("keep"))),
    remove: sudo('rm -f "$1" "$1.new"').pipe(
      Effect.asVoid,
      Effect.mapError(storageFailed("remove")),
    ),
    tidy: sudo('rm -f "$1.new"').pipe(Effect.asVoid, Effect.mapError(storageFailed("remove"))),
  };
};

export type VoiceKeyRefused = Pick<VoiceError, "refusal" | "limit">;

/** The key's state as the Mate knows it now. */
export interface VoiceKeyState {
  readonly stored: Option.Option<StoredVoiceKey>;
  /** OpenAI turned the key down after it was added. */
  readonly refused: VoiceKeyRefused | undefined;
}

export class VoiceKeys extends Context.Service<
  VoiceKeys,
  {
    /** The key while its person owns the Mate; none otherwise, whatever is kept. */
    readonly current: Effect.Effect<VoiceKeyState>;
    /** `current` at once, then whenever the key or the Mate's owner changes. */
    readonly changes: Stream.Stream<VoiceKeyState>;
    /** Whether a key `subject` adds would be there: the Mate is theirs. */
    readonly keepsFor: (subject: string) => Effect.Effect<boolean>;
    /**
     * Whose key the store holds, read from it now: a read that failed at start left no key in
     * `current`, and says nothing about what is kept. What offboarding removes by.
     */
    readonly keptFor: Effect.Effect<string | undefined, VoiceError>;
    /** Keeps `key` as `subject`'s, replacing any other. */
    readonly set: (
      subject: string,
      key: string,
      language: VoiceLanguage,
    ) => Effect.Effect<void, VoiceError>;
    /** Keeps how the person's calls sound; nothing while no key is kept. */
    readonly speaks: (speech: VoiceSetSpeechInput) => Effect.Effect<void, VoiceError>;
    readonly remove: Effect.Effect<void, VoiceError>;
    /** OpenAI's answer on a use of the key: a refusal marks it, a success clears the mark. */
    readonly heard: (key: string, refused: VoiceKeyRefused | undefined) => Effect.Effect<void>;
  }
>()("t3/voice/VoiceKeys") {}

/** Whose the Mate is, as HQ names it, and word that it moved. */
export type VoiceKeyOwner = Pick<ZeropsMateOwner["Service"], "owner" | "changes">;

const NO_KEY: VoiceKeyState = { stored: Option.none(), refused: undefined };

/** Whether `subject` is the person HQ names the Mate's owner; nobody is while HQ names none. */
export const ownsMate = (owner: MateOwner, subject: string): boolean =>
  typeof owner === "string" && zeropsUserIdOf(SessionSubject.make(subject)) === owner;

/** `mateOwner` is absent outside a Zerops Mate, where no one is named its owner. */
export const make = (store: VoiceKeyStore, mateOwner?: VoiceKeyOwner) =>
  Effect.gen(function* () {
    const keepsFor = (subject: string) =>
      mateOwner === undefined
        ? Effect.succeed(true)
        : Effect.map(mateOwner.owner, (owner) => ownsMate(owner, subject));
    yield* store.tidy.pipe(
      Effect.catch((error) =>
        Effect.logWarning("voice: a save cut off could not be cleared", { error: error.detail }),
      ),
    );
    const initial = yield* store.read.pipe(
      Effect.catch((error) =>
        Effect.as(
          Effect.logWarning("voice: the key could not be read", { error: error.detail }),
          Option.none<StoredVoiceKey>(),
        ),
      ),
    );
    const state = yield* SubscriptionRef.make<VoiceKeyState>({
      stored: initial,
      refused: undefined,
    });
    const current = Effect.gen(function* () {
      const now = yield* SubscriptionRef.get(state);
      if (Option.isNone(now.stored)) return now;
      return (yield* keepsFor(now.stored.value.addedBy)) ? now : NO_KEY;
    });
    return VoiceKeys.of({
      current,
      changes: Stream.mapEffect(
        mateOwner === undefined
          ? SubscriptionRef.changes(state)
          : Stream.merge(mateOwner.changes, SubscriptionRef.changes(state)),
        () => current,
      ),
      keepsFor,
      keptFor: Effect.map(store.read, (stored) =>
        Option.getOrUndefined(Option.map(stored, ({ addedBy }) => addedBy)),
      ),
      // One change at a time, the file with what is known of it: a voice saved beside a removal
      // never brings the removed key back.
      set: (subject, key, language) =>
        SubscriptionRef.updateEffect(state, ({ stored: kept }) =>
          Effect.gen(function* () {
            const addedAt = DateTime.formatIso(yield* DateTime.now);
            // A key replaced by its own person keeps the voice they picked.
            const before = Option.getOrUndefined(kept);
            const sound = before?.addedBy === subject ? before.sound : undefined;
            const stored: StoredVoiceKey = {
              key,
              addedBy: subject,
              addedAt,
              language,
              ...(sound === undefined ? {} : { sound }),
            };
            yield* store.write(stored);
            return { stored: Option.some(stored), refused: undefined };
          }),
        ),
      speaks: (speech) =>
        SubscriptionRef.updateEffect(state, (now) => {
          if (Option.isNone(now.stored)) return Effect.succeed(now);
          const stored: StoredVoiceKey = { ...now.stored.value, ...speech };
          return Effect.as(store.write(stored), { ...now, stored: Option.some(stored) });
        }),
      remove: SubscriptionRef.updateEffect(state, () => Effect.as(store.remove, NO_KEY)),
      heard: (key, refused) =>
        SubscriptionRef.update(state, (now) =>
          Option.isSome(now.stored) &&
          now.stored.value.key === key &&
          (now.refused?.refusal !== refused?.refusal || now.refused?.limit !== refused?.limit)
            ? { ...now, refused }
            : now,
        ),
    });
  });

export const layer = Layer.effect(
  VoiceKeys,
  Effect.gen(function* () {
    const config = yield* ServerConfig.ServerConfig;
    const store =
      config.zerops !== undefined
        ? rootFileKeyStore(
            yield* ProcessRunnerModule.ProcessRunner,
            `${config.secretsDir}/voice-openai.json`,
          )
        : secretKeyStore(yield* ServerSecretStore.ServerSecretStore);
    return yield* make(store, config.zerops === undefined ? undefined : yield* ZeropsMateOwner);
  }),
).pipe(Layer.provide(ProcessRunnerModule.layer));
