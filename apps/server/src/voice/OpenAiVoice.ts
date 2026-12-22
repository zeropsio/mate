/**
 * OpenAiVoice — the Mate server's only words with OpenAI for voice: whether a key may write speech
 * down, and one recording as text. The model and what it is told are fixed here; a page gives only
 * its recording and the names that may be said in it.
 *
 * Only a dev build (a version with `-dev.`, which `bench push` places under a dev pin and no
 * release carries) may talk to a scripted OpenAI instead: a loopback address written in
 * `<stateDir>/dev-openai-url`. A release reads no such file.
 *
 * @module voice/OpenAiVoice
 */
// @effect-diagnostics nodeBuiltinImport:off
import * as NodeFS from "node:fs";
import * as NodePath from "node:path";

import * as Context from "effect/Context";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { HttpClient, HttpClientRequest, HttpClientResponse } from "effect/http";
import { VoiceError, type VoiceAudioType, type VoiceLanguage } from "@t3tools/contracts";

import { ServerConfig } from "../config.ts";
import { readServerVersion } from "../environment/serverVersion.ts";

export const VOICE_TRANSCRIBE_MODEL = "gpt-transcribe";

/** The product's own words, said in every language as they are written. */
const PRODUCT_NAMES = ["Zerops", "Mate", "Board", "Draft", "Preview", "Stage", "Production"];

/**
 * What the recording is, told in the language spoken: OpenAI asks for a prompt in the recording's
 * language, so a language without one is sent none.
 */
const PROMPTS: Partial<Record<VoiceLanguage, string>> = {
  cs: "Vývojář diktuje zprávu agentovi, který programuje. Mluví česky a anglické názvy nechává anglicky: deploy, commit, branch, pull request, merge, build, Draft, Preview, Stage, Production.",
  sk: "Vývojár diktuje správu agentovi, ktorý programuje. Hovorí po slovensky a anglické názvy necháva po anglicky: deploy, commit, branch, pull request, merge, build, Draft, Preview, Stage, Production.",
  en: "A developer dictates a message to a coding agent: deploy, commit, branch, pull request, merge, build, Draft, Preview, Stage, Production.",
};

/** One recording to write down. */
export interface VoiceRecording {
  readonly audio: Uint8Array;
  readonly type: VoiceAudioType;
  readonly language: VoiceLanguage;
  readonly names: ReadonlyArray<string>;
}

/** The fields of OpenAI's transcription besides the file, in its own spelling. */
export const transcriptionFields = (
  language: VoiceLanguage,
  names: ReadonlyArray<string>,
): ReadonlyArray<readonly [string, string]> => {
  // One keyword with a line break or an angle bracket refuses the whole request.
  const keywords = [...PRODUCT_NAMES, ...names]
    .map((name) => name.replace(/[<>\s]+/g, " ").trim())
    .filter((name) => name !== "");
  const prompt = PROMPTS[language];
  return [
    ["model", VOICE_TRANSCRIBE_MODEL],
    ["response_format", "json"],
    // English beside theirs: names and code are said in it whatever the person speaks.
    ...[...new Set([language, "en"])].map((code) => ["languages[]", code] as const),
    ...[...new Set(keywords)].map((name) => ["keywords[]", name] as const),
    ...(prompt === undefined ? [] : [["prompt", prompt] as const]),
  ];
};

/** One second of silence (16 kHz, mono, 16 bit), to try a key on. */
export const silentWav = (): Uint8Array => {
  const rate = 16_000;
  const data = rate * 2;
  const wav = Buffer.alloc(44 + data);
  wav.write("RIFF", 0);
  wav.writeUInt32LE(36 + data, 4);
  wav.write("WAVEfmt ", 8);
  wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20);
  wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24);
  wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32);
  wav.writeUInt16LE(16, 34);
  wav.write("data", 36);
  wav.writeUInt32LE(data, 40);
  return wav;
};

export class OpenAiVoice extends Context.Service<
  OpenAiVoice,
  {
    /**
     * Answers once OpenAI lets `key` write speech down. It asks for just that, on a second of
     * silence: a key limited to this model may be refused the list of models.
     */
    readonly check: (key: string) => Effect.Effect<void, VoiceError>;
    readonly transcribe: (
      key: string,
      recording: VoiceRecording,
    ) => Effect.Effect<string, VoiceError>;
  }
>()("t3/voice/OpenAiVoice") {}

const ErrorBody = Schema.Struct({
  error: Schema.optionalKey(
    Schema.Struct({
      code: Schema.optionalKey(Schema.NullOr(Schema.String)),
      type: Schema.optionalKey(Schema.NullOr(Schema.String)),
    }),
  ),
});
const decodeErrorBody = Schema.decodeUnknownOption(Schema.fromJsonString(ErrorBody));

/** What OpenAI's refusal means for the person: their key, their credit, or OpenAI itself. */
export const refusalOf = (status: number, body: string): VoiceError => {
  const error = Option.getOrUndefined(decodeErrorBody(body))?.error;
  const says = (...codes: ReadonlyArray<string>) =>
    codes.includes(error?.code ?? "") || codes.includes(error?.type ?? "");
  // A key with limited permissions gets 401 too, though the key itself is good.
  if (status === 403 || says("model_not_found", "missing_scope", "insufficient_permissions"))
    return new VoiceError({
      refusal: "model-refused",
      detail: "This key may not use OpenAI's voice model.",
    });
  if (status === 401)
    return new VoiceError({ refusal: "key-refused", detail: "OpenAI refused this key." });
  if (says("insufficient_quota", "credit_balance_exhausted", "billing_hard_limit_reached"))
    return new VoiceError({
      refusal: "no-credit",
      detail: "OpenAI says this key's account has no credit left or reached its limit.",
    });
  // A press let go at once.
  if (says("audio_too_short"))
    return new VoiceError({ refusal: "nothing-heard", detail: "No speech was heard." });
  if (status === 429 || status === 503)
    return new VoiceError({ refusal: "too-busy", detail: "OpenAI is too busy right now." });
  return new VoiceError({
    refusal: "openai-failed",
    detail: `OpenAI answered with an error (${status}). Try again.`,
  });
};

const unreachable = () =>
  new VoiceError({ refusal: "openai-failed", detail: "OpenAI did not answer. Try again." });

const isVoiceError = Schema.is(VoiceError);

const TranscriptionBody = Schema.Struct({
  text: Schema.String,
  /** The languages it is sure it heard; empty when it is sure of none. */
  languages: Schema.optionalKey(Schema.Array(Schema.Struct({ code: Schema.String }))),
});

/** The text to insert, or why there is none. */
export const heardText = (
  body: typeof TranscriptionBody.Type,
): Effect.Effect<string, VoiceError> => {
  const text = body.text.trim();
  if (text === "")
    return Effect.fail(
      new VoiceError({ refusal: "nothing-heard", detail: "No speech was heard." }),
    );
  if (body.languages?.length === 0)
    return Effect.fail(
      new VoiceError({ refusal: "language-unclear", detail: "The speech was not clear enough." }),
    );
  return Effect.succeed(text);
};

export const make = (baseUrl: string) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const url = `${baseUrl.replace(/\/+$/, "")}/v1/audio/transcriptions`;
    /** Sends one recording; a status outside 2xx is the person's refusal. */
    const send = (key: string, recording: VoiceRecording) => {
      const form = new FormData();
      for (const [name, value] of transcriptionFields(recording.language, recording.names))
        form.append(name, value);
      form.append(
        "file",
        new Blob([recording.audio], { type: recording.type }),
        `speech.${recording.type.slice("audio/".length)}`,
      );
      return client
        .execute(
          HttpClientRequest.post(url).pipe(
            HttpClientRequest.bearerToken(key),
            HttpClientRequest.bodyFormData(form),
          ),
        )
        .pipe(
          Effect.mapError(unreachable),
          Effect.flatMap((response) =>
            response.status >= 200 && response.status < 300
              ? Effect.succeed(response)
              : response.text.pipe(
                  Effect.orElseSucceed(() => ""),
                  Effect.flatMap((body) => Effect.fail(refusalOf(response.status, body))),
                ),
          ),
        );
    };
    /** The whole answer, its body too, within `limit`. */
    const within =
      (limit: Duration.Duration) =>
      <A, E>(answer: Effect.Effect<A, E>) =>
        answer.pipe(
          Effect.timeout(limit),
          Effect.mapError((error) => (isVoiceError(error) ? error : unreachable())),
        );
    return OpenAiVoice.of({
      check: (key) =>
        send(key, { audio: silentWav(), type: "audio/wav", language: "en", names: [] }).pipe(
          Effect.asVoid,
          within(Duration.seconds(20)),
        ),
      transcribe: (key, recording) =>
        send(key, recording).pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(TranscriptionBody)),
          within(Duration.seconds(90)),
          Effect.flatMap(heardText),
        ),
    });
  });

export const OPENAI_URL = "https://api.openai.com";
/** The file a dev build reads for its scripted OpenAI, in the server's state directory. */
export const DEV_OPENAI_FILE = "dev-openai-url";

/**
 * Where voice talks: OpenAI, unless this is a dev build and `written` names a loopback port (a
 * scripted peer reached through a tunnel). Anything else written is ignored.
 */
export const openAiUrlFor = (version: string, written: string | undefined): string => {
  if (!version.includes("-dev.")) return OPENAI_URL;
  const address = written?.trim() ?? "";
  return /^http:\/\/127\.0\.0\.1:\d{2,5}$/.test(address) ? address : OPENAI_URL;
};

export const layer = Layer.effect(
  OpenAiVoice,
  Effect.gen(function* () {
    const version = yield* readServerVersion;
    const { stateDir } = yield* ServerConfig;
    const written = version.includes("-dev.")
      ? yield* Effect.sync(() => {
          try {
            return NodeFS.readFileSync(NodePath.join(stateDir, DEV_OPENAI_FILE), "utf8");
          } catch {
            return undefined;
          }
        })
      : undefined;
    const baseUrl = openAiUrlFor(version, written);
    if (baseUrl !== OPENAI_URL)
      yield* Effect.logWarning("voice: this dev build talks to a scripted OpenAI", { baseUrl });
    return yield* make(baseUrl);
  }),
);
