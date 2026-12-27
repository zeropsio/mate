/**
 * VoiceKeyMove — the OpenAI key this Mate kept before HQ kept voice's keys, handed to HQ once.
 *
 * HQ keeps it as its person's own (`POST /api/mate/voice-key`) or passes it by: the Mate is not
 * theirs any more, or they already have a key there. Either answer ends the Mate's copy. Until HQ
 * answers so, the copy stays and the hand-over is tried again, each time later, at most an hour
 * apart. The voice the person picked for the Mate moves to the Mate's settings.
 *
 * The key is a root-only file, read and removed through `sudo`; it is never in a log.
 *
 * TODO: delete this once no Mate older than HQ's voice keys is left.
 *
 * @module voice/VoiceKeyMove
 */
import { SessionSubject, VoiceLanguage, VoiceSound, zeropsUserIdOf } from "@t3tools/contracts";
import type { HqMateVoiceKey } from "@t3tools/shared/hqVoice";
import * as Duration from "effect/Duration";
import * as Effect from "effect/Effect";
import * as Layer from "effect/Layer";
import * as Option from "effect/Option";
import * as Schedule from "effect/Schedule";
import * as Schema from "effect/Schema";
import { HttpClient, HttpClientRequest } from "effect/http";

import { ServerConfig } from "../config.ts";
import * as ProcessRunnerModule from "../processRunner.ts";
import { ServerSettingsService } from "../serverSettings.ts";
import { requestWithMateKey, untilContainerKey, ZeropsMateKey } from "../zerops/ZeropsMateKey.ts";

const KeptKey = Schema.fromJsonString(
  Schema.Struct({
    key: Schema.String,
    /** The session subject of the person who added it. */
    addedBy: Schema.String,
    addedAt: Schema.String,
    language: Schema.optionalKey(VoiceLanguage),
    sound: Schema.optionalKey(VoiceSound),
  }),
);
const decodeKept = Schema.decodeUnknownOption(KeptKey);

/** Why the copy stays for now; never what it holds. */
class NotMoved extends Schema.TaggedError<NotMoved>()("VoiceKeyNotMoved", {
  why: Schema.String,
}) {}

const again = Schedule.exponential("10 seconds").pipe(
  Schedule.modifyDelay(({ duration }) => Effect.succeed(Duration.min(duration, Duration.hours(1)))),
);

export const moveVoiceKey = (path: string, hqOrigin: string) =>
  Effect.gen(function* () {
    const runner = yield* ProcessRunnerModule.ProcessRunner;
    const mateKey = yield* ZeropsMateKey;
    const settings = yield* ServerSettingsService;
    const http = yield* HttpClient.HttpClient;
    const sudo = (script: string) =>
      runner
        .run({
          command: "sudo",
          args: ["-n", "sh", "-c", script, "sh", path],
          timeout: "15 seconds",
          maxOutputBytes: 8192,
        })
        .pipe(
          Effect.mapError(() => new NotMoved({ why: "sudo did not run" })),
          Effect.filterOrFail(
            (out) => out.code === 0,
            () => new NotMoved({ why: "sudo failed" }),
          ),
          Effect.map((out) => out.stdout),
        );
    // The `.new` one a save cut off half way left.
    const forget = sudo('rm -f "$1" "$1.new"');

    const move = Effect.gen(function* () {
      const text = yield* sudo('rm -f "$1.new"; if [ -e "$1" ]; then cat "$1"; fi');
      if (text.trim() === "") return;
      const kept = Option.getOrUndefined(decodeKept(text));
      if (kept === undefined) {
        yield* Effect.logWarning("voice: the kept key's file could not be read, it stays");
        return;
      }
      const { sound, language } = kept;
      if (sound !== undefined && (yield* settings.getSettings).voiceSound === undefined)
        yield* settings.updateSettings({ voiceSound: sound });
      const person = zeropsUserIdOf(SessionSubject.make(kept.addedBy));
      if (person === undefined) {
        yield* forget;
        return;
      }
      const body: HqMateVoiceKey = {
        key: kept.key,
        addedBy: person,
        addedAt: kept.addedAt,
        ...(language === undefined ? {} : { language }),
      };
      yield* untilContainerKey(mateKey);
      const { response } = yield* requestWithMateKey(mateKey, (token) =>
        http.execute(
          HttpClientRequest.post(`${hqOrigin}/api/mate/voice-key`).pipe(
            HttpClientRequest.setHeaders({
              authorization: `Project ${token}`,
              accept: "application/json",
            }),
            HttpClientRequest.bodyJsonUnsafe(body),
          ),
        ),
      ).pipe(
        Effect.timeout("20 seconds"),
        Effect.mapError(() => new NotMoved({ why: "HQ did not answer" })),
      );
      if (response?.status !== 200)
        return yield* new NotMoved({ why: `HQ answered ${response?.status ?? "nothing"}` });
      yield* forget;
      yield* Effect.logInfo("voice: the key moved to HQ");
    });
    yield* move.pipe(
      Effect.tapError((error) =>
        Effect.logWarning("voice: the key has not moved to HQ yet", {
          why: error._tag === "VoiceKeyNotMoved" ? error.why : error._tag,
        }),
      ),
      Effect.retry(again),
    );
  });

export const layer = Layer.effectDiscard(
  Effect.gen(function* () {
    const { zerops, secretsDir } = yield* ServerConfig;
    if (zerops === undefined) return;
    yield* Effect.forkScoped(moveVoiceKey(`${secretsDir}/voice-openai.json`, zerops.hqOrigin));
  }),
).pipe(Layer.provide(ProcessRunnerModule.layer));
