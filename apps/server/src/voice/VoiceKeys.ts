/**
 * VoiceKeys — the one OpenAI key voice runs on in this Mate, and whose it is.
 *
 * The key belongs to the person who added it (their session subject). Only they use it, while they
 * act in the Mate; the offboarding pass removes it once the Mate goes to someone else or they lose
 * the project (`ZeropsOffboarding`).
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
import { VoiceError, VoiceLanguage, type VoiceRefusal } from "@t3tools/contracts";

import * as ServerSecretStore from "../auth/ServerSecretStore.ts";
import * as ServerConfig from "../config.ts";
import * as ProcessRunnerModule from "../processRunner.ts";

/** The key as the Mate keeps it. */
export const StoredVoiceKey = Schema.Struct({
  key: Schema.String,
  /** The session subject of the person who added it: the only one who uses it. */
  addedBy: Schema.String,
  addedAt: Schema.String,
  /** What its person speaks; absent leaves it to OpenAI. */
  language: Schema.optionalKey(VoiceLanguage),
});
export type StoredVoiceKey = typeof StoredVoiceKey.Type;

const decodeStored = Schema.decodeUnknownOption(Schema.fromJsonString(StoredVoiceKey));
const encodeStored = (stored: StoredVoiceKey) => JSON.stringify(stored);

/** Where the key is kept: three plain file acts. */
export interface VoiceKeyStore {
  readonly read: Effect.Effect<Option.Option<StoredVoiceKey>, VoiceError>;
  readonly write: (stored: StoredVoiceKey) => Effect.Effect<void, VoiceError>;
  readonly remove: Effect.Effect<void, VoiceError>;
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
        'umask 077 && cat > "$1.new" && chown root:root "$1.new" && mv -f "$1.new" "$1"',
        encodeStored(stored),
      ).pipe(Effect.asVoid, Effect.mapError(storageFailed("keep"))),
    remove: sudo('rm -f "$1" "$1.new"').pipe(
      Effect.asVoid,
      Effect.mapError(storageFailed("remove")),
    ),
  };
};

/** The key's state as the Mate knows it now. */
export interface VoiceKeyState {
  readonly stored: Option.Option<StoredVoiceKey>;
  /** OpenAI turned the key down after it was added. */
  readonly refused: VoiceRefusal | undefined;
}

export class VoiceKeys extends Context.Service<
  VoiceKeys,
  {
    readonly current: Effect.Effect<VoiceKeyState>;
    readonly changes: Stream.Stream<VoiceKeyState>;
    /** Keeps `key` as `subject`'s, replacing any other. */
    readonly set: (
      subject: string,
      key: string,
      language: VoiceLanguage | null,
    ) => Effect.Effect<void, VoiceError>;
    /** Keeps what the key's person speaks; nothing while no key is kept. */
    readonly speaks: (language: VoiceLanguage | null) => Effect.Effect<void, VoiceError>;
    readonly remove: Effect.Effect<void, VoiceError>;
    /** OpenAI's answer on a use of the key: a refusal marks it, a success clears the mark. */
    readonly heard: (key: string, refused: VoiceRefusal | undefined) => Effect.Effect<void>;
  }
>()("t3/voice/VoiceKeys") {}

export const make = (store: VoiceKeyStore) =>
  Effect.gen(function* () {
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
    return VoiceKeys.of({
      current: SubscriptionRef.get(state),
      changes: SubscriptionRef.changes(state),
      set: (subject, key, language) =>
        Effect.gen(function* () {
          const addedAt = DateTime.formatIso(yield* DateTime.now);
          const stored: StoredVoiceKey = {
            key,
            addedBy: subject,
            addedAt,
            ...(language === null ? {} : { language }),
          };
          yield* store.write(stored);
          yield* SubscriptionRef.set(state, { stored: Option.some(stored), refused: undefined });
        }),
      speaks: (language) =>
        Effect.gen(function* () {
          const now = yield* SubscriptionRef.get(state);
          if (Option.isNone(now.stored)) return;
          const { language: _before, ...key } = now.stored.value;
          const stored: StoredVoiceKey = { ...key, ...(language === null ? {} : { language }) };
          yield* store.write(stored);
          yield* SubscriptionRef.set(state, { ...now, stored: Option.some(stored) });
        }),
      remove: Effect.andThen(
        store.remove,
        SubscriptionRef.set(state, { stored: Option.none(), refused: undefined }),
      ),
      heard: (key, refused) =>
        SubscriptionRef.update(state, (now) =>
          Option.isSome(now.stored) && now.stored.value.key === key && now.refused !== refused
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
    return yield* make(store);
  }),
).pipe(Layer.provide(ProcessRunnerModule.layer));
