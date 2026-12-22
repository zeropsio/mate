import { expect, it } from "@effect/vitest";
import { VoiceError, ZeropsUserId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";

import {
  OPENAI_URL,
  OpenAiVoice,
  heardText,
  openAiUrlFor,
  refusalOf,
  transcriptionFields,
} from "./OpenAiVoice.ts";
import { make as makeVoice } from "./Voice.ts";
import {
  make as makeKeys,
  type StoredVoiceKey,
  type VoiceKeyOwner,
  type VoiceKeyStore,
  VoiceKeys,
} from "./VoiceKeys.ts";

const THEO = "zerops-user:theo";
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
  const act = (what: string) => Ref.update(acts, (now) => [...now, what]);
  const answer = Effect.flatMap(Ref.get(refusing), (error) =>
    error === undefined ? Effect.void : Effect.fail(error),
  );
  const openai = OpenAiVoice.of({
    check: (key) => Effect.andThen(act(`check ${key}`), answer),
    transcribe: (key, recording) =>
      Effect.andThen(
        act(`transcribe ${key} ${recording.language} ${recording.names.join(",")}`),
        Effect.as(answer, "dobrý den"),
      ),
  });
  return { acts, refusing, openai };
});

const setUp = (initial?: StoredVoiceKey, mateOwner?: VoiceKeyOwner) =>
  Effect.gen(function* () {
    const { kept, store } = yield* memoryStore(initial);
    const keys = yield* makeKeys(store, mateOwner);
    const scripted = yield* scriptedOpenAi;
    const voice = yield* makeVoice.pipe(
      Effect.provideService(VoiceKeys, keys),
      Effect.provideService(OpenAiVoice, scripted.openai),
    );
    return { kept, keys, voice, ...scripted };
  });

const theosKey: StoredVoiceKey = {
  key: KEY,
  addedBy: THEO,
  addedAt: "2026-12-21T20:00:00.000Z",
  language: "cs",
};
const said = { audio: "AAAA", type: "audio/webm", names: ["zerops-api"] } as const;

// witness: apps/server/src/voice/Voice.ts | hint: stored.key.slice(-4), → hint: stored.key,
it.effect(
  "VC-UNSEEN: A client learns only that a key is added, whether it is its own and the key's last four characters, never the key",
  () =>
    Effect.gen(function* () {
      const { voice } = yield* setUp(theosKey);
      const mine = yield* voice.state(THEO).pipe(Stream.runHead);
      const theirs = yield* voice.state(EVA).pipe(Stream.runHead);
      expect(Option.getOrThrow(mine).key).toEqual({
        mine: true,
        hint: "abcd",
        addedAt: theosKey.addedAt,
        addedBy: "theo",
        language: "cs",
      });
      expect(Option.getOrThrow(theirs).key?.mine).toBe(false);
      expect(JSON.stringify([mine, theirs])).not.toContain(KEY);
    }),
);

// witness: apps/server/src/voice/OpenAiVoice.ts | if (!version.includes("-dev.")) return OPENAI_URL; → if (false) return OPENAI_URL;
it("VC-DEVPEER: Only a dev build talks to a scripted OpenAI, and only on a loopback port", () => {
  expect(openAiUrlFor("0.16.821", "http://127.0.0.1:18890")).toBe(OPENAI_URL);
  expect(openAiUrlFor("0.16.822-dev.4448a809aa.q1", "http://127.0.0.1:18890\n")).toBe(
    "http://127.0.0.1:18890",
  );
  expect(openAiUrlFor("0.16.822-dev.4448a809aa.q1", "https://evil.example")).toBe(OPENAI_URL);
  expect(openAiUrlFor("0.16.822-dev.4448a809aa.q1", undefined)).toBe(OPENAI_URL);
});

// witness: apps/server/src/voice/Voice.ts | : stored.addedBy !== subject → : false
it.effect(
  "VC-HOLDER: Dictation refuses with no key, on another person's key and before a language is chosen, and OpenAI is not asked; another person neither replaces nor removes the key",
  () =>
    Effect.gen(function* () {
      const none = yield* setUp();
      expect((yield* Effect.flip(none.voice.transcribe(THEO, said))).refusal).toBe("no-key");
      const { language: _unsaid, ...older } = theosKey;
      const unsaid = yield* setUp(older);
      expect((yield* Effect.flip(unsaid.voice.transcribe(THEO, said))).refusal).toBe("no-language");
      expect(yield* Ref.get(unsaid.acts)).toEqual([]);
      const { voice, acts, kept } = yield* setUp(theosKey);
      expect((yield* Effect.flip(voice.transcribe(EVA, said))).refusal).toBe("not-yours");
      const replaced = yield* Effect.flip(voice.setKey(EVA, { key: "sk-eva", language: "en" }));
      expect(replaced.refusal).toBe("not-yours");
      expect((yield* Effect.flip(voice.removeKey(EVA))).refusal).toBe("not-yours");
      expect(yield* Ref.get(acts)).toEqual([]);
      expect(Option.getOrThrow(yield* Ref.get(kept))).toEqual(theosKey);
      expect((yield* voice.transcribe(THEO, said)).text).toBe("dobrý den");
      yield* voice.removeKey(THEO);
      expect(Option.isNone(yield* Ref.get(kept))).toBe(true);
    }),
);

// witness: apps/server/src/voice/VoiceKeys.ts | (yield* keepsFor(now.stored.value.addedBy)) ? now : NO_KEY → now
it.effect(
  "VC-OWNER: A key is there only while its person owns the Mate: one whose save lands after a hand-over is never used or shown, does not stop the new owner's, and nobody but the owner adds one",
  () =>
    Effect.gen(function* () {
      const theo = ZeropsUserId.make("theo");
      const eva = ZeropsUserId.make("eva");
      const owner = yield* SubscriptionRef.make<ZeropsUserId | null | undefined>(theo);
      const { voice, keys, acts, kept } = yield* setUp(theosKey, {
        owner: SubscriptionRef.get(owner),
        changes: Stream.map(SubscriptionRef.changes(owner), () => undefined),
      });
      const shown = (subject: string) =>
        Effect.map(voice.state(subject).pipe(Stream.runHead), (now) => Option.getOrThrow(now).key);
      expect((yield* shown(THEO))?.mine).toBe(true);
      for (const next of [eva, null, undefined]) {
        yield* SubscriptionRef.set(owner, next);
        // Theo's save lands only now.
        yield* keys.set(THEO, KEY, "cs");
        expect(yield* shown(THEO)).toBeNull();
        expect(yield* shown(EVA)).toBeNull();
        expect((yield* Effect.flip(voice.transcribe(THEO, said))).refusal).toBe("no-key");
        const again = yield* Effect.flip(voice.setKey(THEO, { key: KEY, language: "cs" }));
        expect(again.refusal).toBe("not-yours");
        expect(yield* keys.keptFor).toBe(THEO);
      }
      expect(yield* Ref.get(acts)).toEqual([]);
      yield* SubscriptionRef.set(owner, eva);
      yield* voice.setKey(EVA, { key: "sk-eva", language: "en" });
      expect(Option.getOrThrow(yield* Ref.get(kept)).addedBy).toBe(EVA);
      expect((yield* voice.transcribe(EVA, said)).text).toBe("dobrý den");
    }),
);

// witness: apps/server/src/voice/Voice.ts | ? keys.heard(key, error.refusal) → ? Effect.void
it.effect(
  "VC-REFUSED: A key OpenAI refuses on use shows as refused until OpenAI hears a recording on it, even an empty one; a key OpenAI refuses is never kept",
  () =>
    Effect.gen(function* () {
      const { voice, refusing, kept } = yield* setUp(theosKey);
      const refused = Effect.map(
        voice.state(THEO).pipe(Stream.runHead),
        (state) => Option.getOrThrow(state).key?.refused,
      );
      yield* Ref.set(refusing, new VoiceError({ refusal: "no-credit", detail: "no credit" }));
      yield* Effect.flip(voice.transcribe(THEO, said));
      expect(yield* refused).toBe("no-credit");
      yield* Ref.set(refusing, new VoiceError({ refusal: "openai-failed", detail: "down" }));
      yield* Effect.flip(voice.transcribe(THEO, said));
      expect(yield* refused).toBe("no-credit");
      yield* Ref.set(refusing, new VoiceError({ refusal: "nothing-heard", detail: "silence" }));
      yield* Effect.flip(voice.transcribe(THEO, said));
      expect(yield* refused).toBeUndefined();
      yield* Ref.set(refusing, new VoiceError({ refusal: "key-refused", detail: "refused" }));
      const next = yield* Effect.flip(voice.setKey(THEO, { key: " sk-other ", language: "cs" }));
      expect(next.refusal).toBe("key-refused");
      expect(Option.getOrThrow(yield* Ref.get(kept))).toEqual(theosKey);
    }),
);

// witness: apps/server/src/voice/OpenAiVoice.ts | [...new Set([language, "en"])] → ["en"]
it.effect(
  "VC-LANGUAGE: What the key's person speaks goes to OpenAI with English beside it and the names said, each on one line without angle brackets, and only they set it",
  () =>
    Effect.gen(function* () {
      const { voice, acts, kept } = yield* setUp(theosKey);
      expect((yield* Effect.flip(voice.setLanguage(EVA, "de"))).refusal).toBe("not-yours");
      yield* voice.setLanguage(THEO, "sk");
      expect(Option.getOrThrow(yield* Ref.get(kept))).toEqual({ ...theosKey, language: "sk" });
      yield* voice.transcribe(THEO, said);
      expect(yield* Ref.get(acts)).toEqual([`transcribe ${KEY} sk zerops-api`]);
      const fields = transcriptionFields("cs", ["zerops-api", "<b>\nweb", " ", "zerops-api"]);
      const all = (name: string) => fields.filter(([field]) => field === name).map(([, v]) => v);
      expect(all("languages[]")).toEqual(["cs", "en"]);
      expect(all("language")).toEqual([]);
      expect(all("keywords[]")).toContain("zerops-api");
      expect(all("keywords[]")).toContain("b web");
      expect(new Set(all("keywords[]")).size).toBe(all("keywords[]").length);
      expect(all("prompt")[0]).toContain("česky");
      expect(transcriptionFields("en", []).filter(([name]) => name === "languages[]")).toEqual([
        ["languages[]", "en"],
      ]);
    }),
);

// witness: apps/server/src/voice/OpenAiVoice.ts | if (body.languages?.length === 0) → if (false)
it.effect(
  "VC-UNSURE: Silence and speech in no language OpenAI is sure of give no text, each with its own reason",
  () =>
    Effect.gen(function* () {
      expect((yield* Effect.flip(heardText({ text: " ", languages: [] }))).refusal).toBe(
        "nothing-heard",
      );
      expect((yield* Effect.flip(heardText({ text: "Дякую", languages: [] }))).refusal).toBe(
        "language-unclear",
      );
      expect(yield* heardText({ text: " Ahoj ", languages: [{ code: "cs" }] })).toBe("Ahoj");
    }),
);

// witness: apps/server/src/voice/OpenAiVoice.ts | if (status === 401) → if (status === 499)
it("VC-BLAME: OpenAI's refusal names the person's key, what the key may use, their credit, a busy OpenAI, or OpenAI itself", () => {
  const coded = (status: number, code: string) =>
    refusalOf(status, JSON.stringify({ error: { code } })).refusal;
  expect(refusalOf(401, "").refusal).toBe("key-refused");
  expect(coded(401, "invalid_api_key")).toBe("key-refused");
  expect(coded(401, "missing_scope")).toBe("model-refused");
  expect(refusalOf(403, "").refusal).toBe("model-refused");
  expect(coded(404, "model_not_found")).toBe("model-refused");
  expect(coded(429, "insufficient_quota")).toBe("no-credit");
  expect(coded(429, "rate_limit_exceeded")).toBe("too-busy");
  expect(refusalOf(503, "").refusal).toBe("too-busy");
  expect(refusalOf(500, "boom").refusal).toBe("openai-failed");
});
