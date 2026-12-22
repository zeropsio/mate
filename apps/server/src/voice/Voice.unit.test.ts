import { expect, it } from "@effect/vitest";
import { VoiceError, type VoiceCallEvent } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Option from "effect/Option";
import * as Queue from "effect/Queue";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";

import {
  OPENAI_URL,
  OpenAiVoice,
  openAiUrlFor,
  refusalOf,
  voiceCallSession,
} from "./OpenAiVoice.ts";
import { make as makeVoice, Voice } from "./Voice.ts";
import {
  make as makeKeys,
  type StoredVoiceKey,
  type VoiceKeyStore,
  VoiceKeys,
} from "./VoiceKeys.ts";

const KAREL = "zerops-user:karel";
const EVA = "zerops-user:eva";
const KEY = "sk-test-key-abcd";

const memoryStore = (initial?: StoredVoiceKey) =>
  Effect.gen(function* () {
    const kept = yield* Ref.make(Option.fromNullishOr(initial));
    const store: VoiceKeyStore = {
      read: Ref.get(kept),
      write: (stored) => Ref.set(kept, Option.some(stored)),
      remove: Ref.set(kept, Option.none()),
    };
    return { kept, store };
  });

/** OpenAI as the tests script it: every act recorded, refusals by key. */
const scriptedOpenAi = Effect.gen(function* () {
  const acts = yield* Ref.make<ReadonlyArray<string>>([]);
  const refusing = yield* Ref.make<VoiceError | undefined>(undefined);
  let calls = 0;
  const act = (what: string) => Ref.update(acts, (now) => [...now, what]);
  const answer = Effect.flatMap(Ref.get(refusing), (error) =>
    error === undefined ? Effect.void : Effect.fail(error),
  );
  const openai = OpenAiVoice.of({
    check: (key) => Effect.andThen(act(`check ${key}`), answer),
    transcribe: (key, _audio, _type, language) =>
      Effect.andThen(act(`transcribe ${key} ${language}`), Effect.as(answer, "dobrý den")),
    openCall: (key, _offer, language) =>
      Effect.andThen(
        act(`open ${key} ${language}`),
        Effect.andThen(
          answer,
          Effect.sync(() => ({ sdp: "v=0 answer", callId: `call-${++calls}` })),
        ),
      ),
    hangUp: (_key, callId) => act(`hangup ${callId}`),
  });
  return { acts, refusing, openai };
});

const setUp = (initial?: StoredVoiceKey) =>
  Effect.gen(function* () {
    const { kept, store } = yield* memoryStore(initial);
    const keys = yield* makeKeys(store);
    const scripted = yield* scriptedOpenAi;
    const voice = yield* makeVoice.pipe(
      Effect.provideService(VoiceKeys, keys),
      Effect.provideService(OpenAiVoice, scripted.openai),
    );
    return { kept, keys, voice, ...scripted };
  });

const karelsKey: StoredVoiceKey = { key: KEY, addedBy: KAREL, addedAt: "2026-12-21T20:00:00.000Z" };

/** A call's events as they come, on a fiber of its own. */
const openCall = (voice: Voice["Service"], subject: string) =>
  Effect.gen(function* () {
    const events = yield* Queue.unbounded<VoiceCallEvent>();
    const fiber = yield* voice.call(subject, { sdp: "v=0 offer" }).pipe(
      Stream.runForEach((event) => Queue.offer(events, event)),
      Effect.forkChild,
    );
    return { events, fiber };
  });

// witness: apps/server/src/voice/Voice.ts | hint: stored.key.slice(-4), → hint: stored.key,
it.effect(
  "VC-UNSEEN: A client learns only that a key is added, whether it is its own and the key's last four characters, never the key",
  () =>
    Effect.gen(function* () {
      const { voice } = yield* setUp(karelsKey);
      const mine = yield* voice.state(KAREL).pipe(Stream.runHead);
      const theirs = yield* voice.state(EVA).pipe(Stream.runHead);
      expect(Option.getOrThrow(mine).key).toEqual({
        mine: true,
        hint: "abcd",
        addedAt: karelsKey.addedAt,
      });
      expect(Option.getOrThrow(theirs).key?.mine).toBe(false);
      expect(JSON.stringify([mine, theirs])).not.toContain(KEY);
    }),
);

// witness: apps/server/src/voice/Voice.ts | : stored.addedBy !== subject → : false
it.effect(
  "VC-HOLDER: Dictation and a call refuse with no key and on another person's key, and OpenAI is not asked",
  () =>
    Effect.gen(function* () {
      const none = yield* setUp();
      const noKey = yield* Effect.flip(
        none.voice.transcribe(KAREL, { audio: "AAAA", type: "audio/webm" }),
      );
      expect(noKey.refusal).toBe("no-key");
      const { voice, acts } = yield* setUp(karelsKey);
      const notYours = yield* Effect.flip(
        voice.transcribe(EVA, { audio: "AAAA", type: "audio/webm" }),
      );
      expect(notYours.refusal).toBe("not-yours");
      const call = yield* Effect.flip(voice.call(EVA, { sdp: "v=0 offer" }).pipe(Stream.runDrain));
      expect(call.refusal).toBe("not-yours");
      expect(yield* Ref.get(acts)).toEqual([]);
      expect((yield* voice.transcribe(KAREL, { audio: "AAAA", type: "audio/webm" })).text).toBe(
        "dobrý den",
      );
    }),
);

// witness: apps/server/src/voice/Voice.ts | if (previous !== undefined) yield* Deferred.succeed(previous, "moved"); → if (false) yield* Deferred.succeed(previous, "moved");
it.effect(
  "VC-ONECALL: One call per Mate: a second call ends the first as moved and OpenAI hangs it up; a call whose page leaves is hung up too",
  () =>
    Effect.gen(function* () {
      const { voice, acts } = yield* setUp(karelsKey);
      const first = yield* openCall(voice, KAREL);
      expect((yield* Queue.take(first.events)).type).toBe("answer");
      const second = yield* openCall(voice, KAREL);
      expect((yield* Queue.take(second.events)).type).toBe("answer");
      expect(yield* Queue.take(first.events)).toEqual({ type: "ended", reason: "moved" });
      yield* Fiber.join(first.fiber);
      expect(yield* Ref.get(acts)).toContain("hangup call-1");
      expect((yield* voice.state(KAREL).pipe(Stream.runHead)).pipe(Option.getOrThrow).calling).toBe(
        true,
      );
      yield* Fiber.interrupt(second.fiber);
      expect(yield* Ref.get(acts)).toContain("hangup call-2");
      expect((yield* voice.state(KAREL).pipe(Stream.runHead)).pipe(Option.getOrThrow).calling).toBe(
        false,
      );
    }),
);

// witness: apps/server/src/voice/Voice.ts | Stream.filter((now) => Option.getOrUndefined(now.stored)?.key !== key), → Stream.filter(() => false),
it.effect("VC-KEYGONE: Removing the key ends an open call as key-gone and hangs it up", () =>
  Effect.gen(function* () {
    const { voice, acts, kept } = yield* setUp(karelsKey);
    const call = yield* openCall(voice, KAREL);
    expect((yield* Queue.take(call.events)).type).toBe("answer");
    yield* voice.removeKey;
    expect(yield* Queue.take(call.events)).toEqual({ type: "ended", reason: "key-gone" });
    yield* Fiber.join(call.fiber);
    expect(yield* Ref.get(acts)).toContain("hangup call-1");
    expect(Option.isNone(yield* Ref.get(kept))).toBe(true);
  }),
);

// witness: apps/server/src/voice/Voice.ts | ? keys.heard(key, error.refusal) → ? Effect.void
it.effect(
  "VC-REFUSED: A key OpenAI refuses on use shows as refused until a use succeeds; a key OpenAI refuses is never kept",
  () =>
    Effect.gen(function* () {
      const { voice, refusing, kept } = yield* setUp(karelsKey);
      yield* Ref.set(refusing, new VoiceError({ refusal: "no-credit", detail: "no credit" }));
      yield* Effect.flip(voice.transcribe(KAREL, { audio: "AAAA", type: "audio/webm" }));
      expect(Option.getOrThrow(yield* voice.state(KAREL).pipe(Stream.runHead)).key?.refused).toBe(
        "no-credit",
      );
      yield* Ref.set(refusing, undefined);
      yield* voice.transcribe(KAREL, { audio: "AAAA", type: "audio/webm" });
      expect(
        Option.getOrThrow(yield* voice.state(KAREL).pipe(Stream.runHead)).key?.refused,
      ).toBeUndefined();
      yield* Ref.set(refusing, new VoiceError({ refusal: "key-refused", detail: "refused" }));
      const refused = yield* Effect.flip(voice.setKey(EVA, { key: " sk-other ", language: null }));
      expect(refused.refusal).toBe("key-refused");
      expect(Option.getOrThrow(yield* Ref.get(kept)).addedBy).toBe(KAREL);
    }),
);

// witness: apps/server/src/voice/Voice.ts | openai.openCall(key, input.sdp, language) → openai.openCall(key, input.sdp, undefined)
it.effect(
  "VC-LANGUAGE: What the key's person says they speak goes to OpenAI with their next call and dictation, and only they set it",
  () =>
    Effect.gen(function* () {
      const { voice, acts, kept } = yield* setUp(karelsKey);
      expect((yield* Effect.flip(voice.setLanguage(EVA, "de"))).refusal).toBe("not-yours");
      yield* voice.setLanguage(KAREL, "cs");
      expect(Option.getOrThrow(yield* Ref.get(kept))).toEqual({ ...karelsKey, language: "cs" });
      const call = yield* openCall(voice, KAREL);
      yield* Queue.take(call.events);
      yield* voice.transcribe(KAREL, { audio: "AAAA", type: "audio/webm" });
      expect(yield* Ref.get(acts)).toEqual([`open ${KEY} cs`, `transcribe ${KEY} cs`]);
      expect(voiceCallSession("cs").audio.input.transcription).toMatchObject({ languages: ["cs"] });
      yield* voice.setLanguage(KAREL, null);
      expect(Option.getOrThrow(yield* Ref.get(kept))).toEqual(karelsKey);
      yield* Fiber.interrupt(call.fiber);
    }),
);

// witness: apps/server/src/voice/OpenAiVoice.ts | if (status === 401 || status === 403) → if (status === 403)
it("VC-BLAME: OpenAI's refusal names the person's key, their credit, or OpenAI itself", () => {
  expect(refusalOf(401, "").refusal).toBe("key-refused");
  expect(refusalOf(429, JSON.stringify({ error: { code: "insufficient_quota" } })).refusal).toBe(
    "no-credit",
  );
  expect(refusalOf(429, JSON.stringify({ error: { code: "rate_limit_exceeded" } })).refusal).toBe(
    "openai-failed",
  );
  expect(refusalOf(500, "boom").refusal).toBe("openai-failed");
});

// witness: apps/server/src/voice/OpenAiVoice.ts | if (!version.includes("-dev.")) return OPENAI_URL; → if (false) return OPENAI_URL;
it("VC-DEVPEER: Only a dev build talks to a scripted OpenAI, and only on a loopback port", () => {
  expect(openAiUrlFor("0.16.821", "http://127.0.0.1:18890")).toBe(OPENAI_URL);
  expect(openAiUrlFor("0.16.822-dev.4448a809aa.q1", "http://127.0.0.1:18890\n")).toBe(
    "http://127.0.0.1:18890",
  );
  expect(openAiUrlFor("0.16.822-dev.4448a809aa.q1", "https://evil.example")).toBe(OPENAI_URL);
  expect(openAiUrlFor("0.16.822-dev.4448a809aa.q1", undefined)).toBe(OPENAI_URL);
});
