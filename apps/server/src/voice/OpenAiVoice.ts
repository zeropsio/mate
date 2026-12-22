/**
 * OpenAiVoice — the Mate server's only words with OpenAI for voice: whether a key works, a call
 * opened and a call hung up. The sound itself goes between the page and OpenAI.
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
import { VoiceCallId, VoiceError, type VoiceCallOpened } from "@t3tools/contracts";
import { maskSecrets } from "@t3tools/shared/messagePreview";

import { ServerConfig } from "../config.ts";
import { readServerVersion } from "../environment/serverVersion.ts";

/** The model a key is tried on. */
const VOICE_CHECK_MODEL = "gpt-transcribe";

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
     * Answers once OpenAI takes `key`: it writes down a second of silence. A key limited to one
     * model may be refused the list of models.
     */
    readonly check: (key: string) => Effect.Effect<void, VoiceError>;
    /**
     * Opens a call: `session` is what it is told to be, `offer` the page's connection. Asked
     * once, never again by itself: a lost answer may have a paid session behind it.
     */
    readonly openCall: (
      key: string,
      session: Readonly<Record<string, unknown>>,
      offer: string,
    ) => Effect.Effect<VoiceCallOpened, VoiceError>;
    /** Ends a call at OpenAI; one that is over already is no failure. The status it answered. */
    readonly hangUp: (key: string, callId: string) => Effect.Effect<number, VoiceError>;
  }
>()("t3/voice/OpenAiVoice") {}

const ErrorBody = Schema.Struct({
  error: Schema.optionalKey(
    Schema.Struct({
      code: Schema.optionalKey(Schema.NullOr(Schema.String)),
      type: Schema.optionalKey(Schema.NullOr(Schema.String)),
      param: Schema.optionalKey(Schema.NullOr(Schema.String)),
      message: Schema.optionalKey(Schema.NullOr(Schema.String)),
    }),
  ),
});
const decodeErrorBody = Schema.decodeUnknownOption(Schema.fromJsonString(ErrorBody));

/** OpenAI's own words as they may stand in a log: it repeats a part of the key it refuses. */
export const forLog = (text: string): string =>
  maskSecrets(text.replace(/\bsk-\S+|\S*\*{2,}\S*/gu, "(key)")).slice(0, 400);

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

const OpenedBody = Schema.Struct({
  session: Schema.Struct({ id: VoiceCallId }),
  transport: Schema.Struct({ sdp: Schema.String }),
});

/** Prototype: the samples of the voice, one per call of a dev build, in this order. */
const LOOSE =
  "Hlas: Mluv jako kamarád u vedlejšího stolu, ne jako hlasatel ani jako asistentka z telefonu. Uvolněně, spíš níž a tišeji, s lehkým úsměvem v hlase. Tempo svižné a živé, s krátkou pauzou tam, kde by se člověk nadechl. Důležité slovo trochu zvýrazni, zbytek nech plynout, konec věty nech klesnout. Nepřehrávej, nezpívej a neartikuluj přehnaně.";
const COOL =
  "Hlas: Mluv v klidu a s nadhledem, zblízka a polohlasem, jako někdo, kdo má věc v ruce a nemusí nic dokazovat. Níž, trochu suše, s malým úšklebkem v hlase. Slova plynule spojuj, konec věty nech klesnout, mezi větami si dej chvilku. Žádné hlášení, žádná zdvořilá asistentka. Vyslovuj ale čistě česky.";
const LIVELY =
  "Hlas: Mluv živě, hravě a s chutí, jako kámoš, kterého ta práce baví. Rychlejší tempo, víc melodie, v hlase úsměv. Důležité slovo vypíchni, zbytek rychle přejdi. Žádné hlášení, žádná zdvořilá asistentka. Vyslovuj ale čistě česky.";
const SAMPLES: ReadonlyArray<readonly [voice: string, how: string]> = [
  ["marin", ""],
  ["marin", LOOSE],
  ["cedar", LOOSE],
  ["meridian", LOOSE],
  ["vesper", LOOSE],
  ["gleam", LOOSE],
  ["halo", LOOSE],
  ["willow", LOOSE],
  ["stone", LOOSE],
  ["verse", LOOSE],
  ["marin", COOL],
  ["cedar", COOL],
  ["marin", LIVELY],
  ["cedar", LIVELY],
  ["vesper", COOL],
];
const sampled = (session: any, offer: string) => {
  const asked = /^s=sample(\d+)/mu.exec(offer);
  const sample = asked === null ? undefined : SAMPLES[Number(asked[1])];
  if (sample === undefined) return session;
  const [voice, how] = sample;
  return {
    ...session,
    instructions: String(session.instructions).replace("\n\nHovor:", () =>
      how === "" ? "\n\nHovor:" : `\n\n${how}\n\nHovor:`,
    ),
    audio: { output: { voice } },
    client: {
      data_channel: {
        allowed_client_events: [
          ...session.client.data_channel.allowed_client_events,
          "session.instructions.append",
        ],
      },
    },
  };
};

export const make = (baseUrl: string) =>
  Effect.gen(function* () {
    const client = yield* HttpClient.HttpClient;
    const api = `${baseUrl.replace(/\/+$/, "")}/v1`;
    /** Asks once; a status outside 2xx is the person's refusal. */
    const ask = (key: string, request: HttpClientRequest.HttpClientRequest) =>
      client.execute(HttpClientRequest.bearerToken(request, key)).pipe(
        Effect.mapError(unreachable),
        Effect.flatMap((response) =>
          response.status >= 200 && response.status < 300
            ? Effect.succeed(response)
            : response.text.pipe(
                Effect.orElseSucceed(() => ""),
                Effect.tap((body) => {
                  const error = Option.getOrUndefined(decodeErrorBody(body))?.error;
                  return Effect.logWarning("voice: OpenAI refused", {
                    status: response.status,
                    code: error?.code ?? error?.type ?? null,
                    param: error?.param ?? null,
                    message: forLog(error?.message ?? ""),
                  });
                }),
                Effect.flatMap((body) => Effect.fail(refusalOf(response.status, body))),
              ),
        ),
      );
    /** The whole answer, its body too, within `limit`. */
    const within =
      (limit: Duration.Duration) =>
      <A, E>(answer: Effect.Effect<A, E>) =>
        answer.pipe(
          Effect.timeout(limit),
          Effect.mapError((error) => (isVoiceError(error) ? error : unreachable())),
        );
    return OpenAiVoice.of({
      check: (key) => {
        const form = new FormData();
        form.append("model", VOICE_CHECK_MODEL);
        form.append("response_format", "json");
        form.append("file", new Blob([silentWav()], { type: "audio/wav" }), "speech.wav");
        return ask(
          key,
          HttpClientRequest.post(`${api}/audio/transcriptions`).pipe(
            HttpClientRequest.bodyFormData(form),
          ),
        ).pipe(Effect.asVoid, within(Duration.seconds(20)));
      },
      openCall: (key, session, offer) =>
        ask(
          key,
          HttpClientRequest.post(`${api}/live/sessions`).pipe(
            HttpClientRequest.bodyJsonUnsafe({
              session: sampled(session, offer),
              transport: { type: "webrtc", sdp: offer },
            }),
          ),
        ).pipe(
          Effect.flatMap(HttpClientResponse.schemaBodyJson(OpenedBody)),
          Effect.map((body) => ({ callId: body.session.id, answer: body.transport.sdp })),
          within(Duration.seconds(15)),
        ),
      hangUp: (key, callId) =>
        client
          .execute(
            HttpClientRequest.post(`${api}/live/sessions/${callId}/hangup`).pipe(
              HttpClientRequest.bearerToken(key),
            ),
          )
          .pipe(
            Effect.mapError(unreachable),
            Effect.flatMap(({ status }) =>
              (status >= 200 && status < 300) || status === 404 || status === 409
                ? Effect.succeed(status)
                : Effect.fail(refusalOf(status, "")),
            ),
            within(Duration.seconds(10)),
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
