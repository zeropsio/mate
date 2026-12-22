/**
 * OpenAiVoice — the Mate server's only words with OpenAI for voice: whether a key is accepted, one
 * recording as text, and a live call opened and hung up. The model, the voice and the instructions
 * are fixed here; a page gives only its audio (a recording or a WebRTC offer).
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

/** The live model: ears and mouth only, it never answers on its own. */
export const VOICE_LIVE_MODEL = "gpt-realtime-2.1-mini";
export const VOICE_TRANSCRIBE_MODEL = "gpt-transcribe";
export const VOICE_VOICE = "marin";

const VOICE_INSTRUCTIONS = [
  "You are only the voice of a software assistant; you are not the assistant.",
  "Never answer, comment or add words of your own.",
  "When asked to say a text, say exactly that text, in its own language, naturally and briskly.",
].join(" ");

/**
 * The live call's session: server-side turn detection with no reply of its own, a laptop's or a
 * phone's microphone at arm's length, and what the person speaks. Without `language` a short or
 * noisy sentence is heard as any language.
 */
export const voiceCallSession = (language: VoiceLanguage | undefined) => ({
  type: "realtime",
  model: VOICE_LIVE_MODEL,
  instructions: VOICE_INSTRUCTIONS,
  output_modalities: ["audio"],
  audio: {
    input: {
      noise_reduction: { type: "far_field" },
      transcription: {
        model: VOICE_TRANSCRIBE_MODEL,
        ...(language === undefined ? {} : { languages: [language] }),
      },
      turn_detection: {
        type: "server_vad",
        silence_duration_ms: 700,
        create_response: false,
        interrupt_response: false,
      },
    },
    output: { voice: VOICE_VOICE },
  },
});

export class OpenAiVoice extends Context.Service<
  OpenAiVoice,
  {
    /** Answers once OpenAI accepts `key`. */
    readonly check: (key: string) => Effect.Effect<void, VoiceError>;
    readonly transcribe: (
      key: string,
      audio: Uint8Array,
      type: VoiceAudioType,
      language: VoiceLanguage | undefined,
    ) => Effect.Effect<string, VoiceError>;
    /** Opens a live call on the page's offer: OpenAI's answer and the call's id. */
    readonly openCall: (
      key: string,
      offer: string,
      language: VoiceLanguage | undefined,
    ) => Effect.Effect<{ readonly sdp: string; readonly callId: string }, VoiceError>;
    readonly hangUp: (key: string, callId: string) => Effect.Effect<void>;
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
  if (status === 401 || status === 403)
    return new VoiceError({ refusal: "key-refused", detail: "OpenAI refused this key." });
  if (
    status === 429 &&
    (error?.code === "insufficient_quota" || error?.type === "insufficient_quota")
  )
    return new VoiceError({
      refusal: "no-credit",
      detail: "OpenAI says this key's account has no credit left or reached its limit.",
    });
  return new VoiceError({
    refusal: "openai-failed",
    detail: `OpenAI answered with an error (${status}). Try again.`,
  });
};

const unreachable = () =>
  new VoiceError({ refusal: "openai-failed", detail: "OpenAI did not answer. Try again." });

const isVoiceError = Schema.is(VoiceError);

const TranscriptionBody = Schema.Struct({ text: Schema.String });

export const make = (baseUrl: string) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const url = (path: string) => `${baseUrl.replace(/\/+$/, "")}${path}`;
    /** Runs one request; a status outside 2xx is the person's refusal. */
    const send = (request: HttpClientRequest.HttpClientRequest, timeout: Duration.Duration) =>
      client.execute(request).pipe(
        Effect.timeout(timeout),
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
    return OpenAiVoice.of({
      check: (key) =>
        send(
          HttpClientRequest.get(url("/v1/models")).pipe(HttpClientRequest.bearerToken(key)),
          Duration.seconds(15),
        ).pipe(Effect.asVoid),
      transcribe: (key, audio, type, language) => {
        const form = new FormData();
        form.append("model", VOICE_TRANSCRIBE_MODEL);
        if (language !== undefined) form.append("languages[]", language);
        form.append("file", new Blob([audio], { type }), `speech.${type.slice("audio/".length)}`);
        return send(
          HttpClientRequest.post(url("/v1/audio/transcriptions")).pipe(
            HttpClientRequest.bearerToken(key),
            HttpClientRequest.bodyFormData(form),
          ),
          Duration.seconds(90),
        ).pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(TranscriptionBody)),
          Effect.map((body) => body.text.trim()),
          Effect.mapError((error) => (isVoiceError(error) ? error : unreachable())),
        );
      },
      openCall: (key, offer, language) => {
        const form = new FormData();
        form.append("sdp", offer);
        form.append("session", JSON.stringify(voiceCallSession(language)));
        return send(
          HttpClientRequest.post(url("/v1/realtime/calls")).pipe(
            HttpClientRequest.bearerToken(key),
            HttpClientRequest.bodyFormData(form),
          ),
          Duration.seconds(20),
        ).pipe(
          Effect.flatMap((response) =>
            Effect.map(response.text, (sdp) => ({
              sdp,
              callId: (response.headers["location"] ?? "").split("/").pop() ?? "",
            })),
          ),
          Effect.mapError((error) => (isVoiceError(error) ? error : unreachable())),
          Effect.filterOrFail(
            (call) => call.sdp.startsWith("v=") && call.callId !== "",
            () =>
              new VoiceError({
                refusal: "openai-failed",
                detail: "OpenAI did not open the call. Try again.",
              }),
          ),
        );
      },
      hangUp: (key, callId) =>
        send(
          HttpClientRequest.post(
            url(`/v1/realtime/calls/${encodeURIComponent(callId)}/hangup`),
          ).pipe(HttpClientRequest.bearerToken(key)),
          Duration.seconds(10),
        ).pipe(
          Effect.asVoid,
          Effect.catch((error) =>
            Effect.logWarning("voice: hanging up a call failed", { detail: error.detail }),
          ),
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
