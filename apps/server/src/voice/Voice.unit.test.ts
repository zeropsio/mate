import { expect, it } from "@effect/vitest";
import { type VoiceCallTrace, VoiceError, ZeropsUserId } from "@t3tools/contracts";
import * as Effect from "effect/Effect";
import * as Logger from "effect/Logger";
import * as Option from "effect/Option";
import * as Ref from "effect/Ref";
import * as Fiber from "effect/Fiber";
import * as Stream from "effect/Stream";
import * as SubscriptionRef from "effect/SubscriptionRef";
import * as TestClock from "effect/testing/TestClock";

import * as ServerSettings from "../serverSettings.ts";
import { callSessionBody } from "./callPrompts.ts";
import { forLog, OPENAI_URL, OpenAiVoice, openAiUrlFor, refusalOf } from "./OpenAiVoice.ts";
import { make as makeVoice } from "./Voice.ts";
import { make as makeCalls, VoiceCalls } from "./VoiceCalls.ts";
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
      tidy: Effect.void,
    };
    return { kept, store };
  });

/** OpenAI as the tests script it: every act recorded, refusals by key. */
const scriptedOpenAi = Effect.gen(function* () {
  const acts = yield* Ref.make<ReadonlyArray<string>>([]);
  const refusing = yield* Ref.make<VoiceError | undefined>(undefined);
  const asked: Array<Readonly<Record<string, unknown>>> = [];
  const act = (what: string) => Ref.update(acts, (now) => [...now, what]);
  const answer = Effect.flatMap(Ref.get(refusing), (error) =>
    error === undefined ? Effect.void : Effect.fail(error),
  );
  const openai = OpenAiVoice.of({
    check: (key) => Effect.andThen(act(`check ${key}`), answer),
    openCall: (key, session, offer) =>
      Effect.gen(function* () {
        yield* act(`open ${key}`);
        yield* answer;
        asked.push(session);
        return { callId: `call-${asked.length}`, answer: `answer to ${offer}` };
      }),
    hangUp: (_key, callId) => Effect.as(act(`hang up ${callId}`), 200),
  });
  return { acts, refusing, openai, asked };
});

const setUp = (initial?: StoredVoiceKey, mateOwner?: VoiceKeyOwner) =>
  Effect.gen(function* () {
    const { kept, store } = yield* memoryStore(initial);
    const keys = yield* makeKeys(store, mateOwner);
    const scripted = yield* scriptedOpenAi;
    const calls = yield* makeCalls.pipe(
      Effect.provideService(VoiceKeys, keys),
      Effect.provideService(OpenAiVoice, scripted.openai),
    );
    const voice = yield* makeVoice.pipe(
      Effect.provideService(VoiceKeys, keys),
      Effect.provideService(OpenAiVoice, scripted.openai),
      Effect.provideService(VoiceCalls, calls),
      Effect.provide(ServerSettings.ServerSettingsService.layerTest()),
    );
    return { kept, keys, voice, ...scripted };
  });

const theosKey: StoredVoiceKey = {
  key: KEY,
  addedBy: THEO,
  addedAt: "2026-12-21T20:00:00.000Z",
  language: "cs",
};
const calling = { offer: "offer", mateName: "Mia", names: ["zerops-api"], messages: [] } as const;

// witness: apps/server/src/voice/Voice.ts | stored.addedBy === subject ? { hint: → true ? { hint:
it.effect(
  "VC-UNSEEN: A client learns only that a key is added, whether it is its own and, of its own, the last four characters, never the key",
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
        sound: "vesper",
      });
      expect(Option.getOrThrow(theirs).key).not.toHaveProperty("hint");
      expect(Option.getOrThrow(theirs).key?.mine).toBe(false);
      expect(JSON.stringify([mine, theirs])).not.toContain(KEY);
    }),
);

// witness: apps/server/src/voice/Voice.ts | ...(stored.addedBy !== subject || → ...(false ||
it.effect(
  "VC-UNSEENLIMIT: Which limit of its account a key reached is told to its own person; another reader learns only that the key is out of credit",
  () =>
    Effect.gen(function* () {
      const { voice, refusing } = yield* setUp(theosKey);
      yield* Ref.set(
        refusing,
        new VoiceError({ refusal: "no-credit", limit: "organization", detail: "Limit reached." }),
      );
      yield* Effect.flip(voice.openCall(THEO, calling));
      const mine = Option.getOrThrow(yield* voice.state(THEO).pipe(Stream.runHead));
      const theirs = Option.getOrThrow(yield* voice.state(EVA).pipe(Stream.runHead));
      expect(mine.key).toMatchObject({ refused: "no-credit", limit: "organization" });
      expect(theirs.key).toMatchObject({ refused: "no-credit" });
      expect(theirs.key).not.toHaveProperty("limit");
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
  "VC-HOLDER: A call refuses with no key, on another person's key and before a language is chosen, and OpenAI is not asked; another person neither replaces nor removes the key",
  () =>
    Effect.gen(function* () {
      const none = yield* setUp();
      expect((yield* Effect.flip(none.voice.openCall(THEO, calling))).refusal).toBe("no-key");
      const { language: _unsaid, ...older } = theosKey;
      const unsaid = yield* setUp(older);
      expect((yield* Effect.flip(unsaid.voice.openCall(THEO, calling))).refusal).toBe(
        "no-language",
      );
      expect(yield* Ref.get(unsaid.acts)).toEqual([]);
      const { voice, acts, kept } = yield* setUp(theosKey);
      const evas = yield* Effect.match(voice.openCall(EVA, calling), {
        onFailure: ({ refusal }) => refusal,
        onSuccess: () => "opened",
      });
      expect(evas).toBe("not-yours");
      const replaced = yield* Effect.flip(voice.setKey(EVA, { key: "sk-eva", language: "en" }));
      expect(replaced.refusal).toBe("not-yours");
      expect((yield* Effect.flip(voice.removeKey(EVA))).refusal).toBe("not-yours");
      expect(yield* Ref.get(acts)).toEqual([]);
      expect(Option.getOrThrow(yield* Ref.get(kept))).toEqual(theosKey);
      expect((yield* voice.openCall(THEO, calling)).answer).toBe("answer to offer");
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
        expect((yield* Effect.flip(voice.openCall(THEO, calling))).refusal).toBe("no-key");
        const again = yield* Effect.flip(voice.setKey(THEO, { key: KEY, language: "cs" }));
        expect(again.refusal).toBe("not-yours");
        expect(yield* keys.keptFor).toBe(THEO);
      }
      expect(yield* Ref.get(acts)).toEqual([]);
      yield* SubscriptionRef.set(owner, eva);
      yield* voice.setKey(EVA, { key: "sk-eva", language: "en" });
      expect(Option.getOrThrow(yield* Ref.get(kept)).addedBy).toBe(EVA);
      expect((yield* voice.openCall(EVA, calling)).answer).toBe("answer to offer");
    }),
);

// witness: apps/server/src/voice/Voice.ts | ? keys.heard(key, error) → ? Effect.void
it.effect(
  "VC-REFUSED: A key OpenAI refuses on use shows as refused until OpenAI opens a call on it; a key OpenAI refuses is never kept",
  () =>
    Effect.gen(function* () {
      const { voice, refusing, kept } = yield* setUp(theosKey);
      const refused = Effect.map(
        voice.state(THEO).pipe(Stream.runHead),
        (state) => Option.getOrThrow(state).key?.refused,
      );
      yield* Ref.set(refusing, new VoiceError({ refusal: "no-credit", detail: "no credit" }));
      yield* Effect.flip(voice.openCall(THEO, calling));
      expect(yield* refused).toBe("no-credit");
      yield* Ref.set(refusing, new VoiceError({ refusal: "openai-failed", detail: "down" }));
      yield* Effect.flip(voice.openCall(THEO, calling));
      expect(yield* refused).toBe("no-credit");
      const limit = Effect.map(
        voice.state(THEO).pipe(Stream.runHead),
        (state) => Option.getOrThrow(state).key?.limit,
      );
      yield* Ref.set(
        refusing,
        new VoiceError({ refusal: "no-credit", limit: "key", detail: "limit reached" }),
      );
      yield* Effect.flip(voice.openCall(THEO, calling));
      expect(yield* limit).toBe("key");
      yield* Ref.set(refusing, undefined);
      yield* voice.openCall(THEO, calling);
      expect([yield* refused, yield* limit]).toEqual([undefined, undefined]);
      yield* Ref.set(refusing, new VoiceError({ refusal: "key-refused", detail: "refused" }));
      const next = yield* Effect.flip(voice.setKey(THEO, { key: " sk-other ", language: "cs" }));
      expect(next.refusal).toBe("key-refused");
      expect(Option.getOrThrow(yield* Ref.get(kept))).toEqual(theosKey);
    }),
);

// witness: apps/server/src/voice/Voice.ts | stored.sound ?? "vesper"; → "vesper";
it.effect(
  "VC-SPEECH: A call is in the language and the voice its key's person picked, the page names the voice that speaks, only the key's person picks them, and a replaced key keeps the voice",
  () =>
    Effect.gen(function* () {
      const { voice, asked, kept } = yield* setUp(theosKey);
      expect((yield* Effect.flip(voice.setSpeech(EVA, { language: "de" }))).refusal).toBe(
        "not-yours",
      );
      yield* voice.openCall(THEO, calling);
      const named = Effect.map(
        voice.state(THEO).pipe(Stream.runHead),
        (state) => Option.getOrThrow(state).key?.sound,
      );
      expect(yield* named).toBe("vesper");
      yield* voice.setSpeech(THEO, { sound: "cedar" });
      expect(yield* named).toBe("cedar");
      yield* voice.openCall(THEO, calling);
      yield* voice.setSpeech(THEO, { language: "sk" });
      yield* voice.openCall(THEO, calling);
      expect(asked.map((session) => session.audio)).toEqual([
        { output: { voice: "vesper" } },
        { output: { voice: "cedar" } },
        { output: { voice: "cedar" } },
      ]);
      expect(asked[0]!.instructions).toContain("v mužském rodě");
      expect(asked[2]!.instructions).toContain("Speak Slovak");
      yield* voice.setKey(THEO, { key: "sk-next", language: "sk" });
      expect(Option.getOrThrow(yield* Ref.get(kept)).sound).toBe("cedar");
    }),
);

// witness: apps/server/src/voice/VoiceKeys.ts | remove: SubscriptionRef.updateEffect(state, () => Effect.as(store.remove, NO_KEY)), → remove: Effect.andThen(store.remove, SubscriptionRef.set(state, NO_KEY)),
it.effect(
  "VC-GONE: A key removed while its voice is being saved stays removed; breaks: the save that ends last brings the removed key back",
  () =>
    Effect.gen(function* () {
      const { kept, store } = yield* memoryStore(theosKey);
      const slow: VoiceKeyStore = {
        ...store,
        write: (stored) => Effect.andThen(Effect.sleep("1 second"), store.write(stored)),
      };
      const keys = yield* makeKeys(slow);
      const saves = yield* Effect.forkChild(keys.speaks({ sound: "cedar" }));
      yield* TestClock.adjust("100 millis");
      const removes = yield* Effect.forkChild(keys.remove);
      yield* TestClock.adjust("5 seconds");
      yield* Fiber.join(saves);
      yield* Fiber.join(removes);
      expect(Option.isNone(yield* Ref.get(kept))).toBe(true);
      expect(Option.isNone((yield* keys.current).stored)).toBe(true);
    }),
);

// witness: apps/server/src/voice/callPrompts.ts | maskSecrets(text ?? "") → (text ?? "")
it("VC-FACTS: What the page tells a call stands in it on one line and without credentials, in what the voice and the one behind it are told, and the page chooses neither the model nor what the call may do", () => {
  const secret = `sk-proj-${"a1B2".repeat(12)}`;
  const body = callSessionBody({
    input: {
      ...calling,
      personName: "Theo",
      lastResult: `Form\nis done ${secret}`,
      messages: [{ by: "person", text: "Fix\n\nthe form" }],
    },
    language: "en",
    sound: "marin",
    persona: undefined,
  });
  const words = JSON.stringify(body);
  expect(words).not.toContain(secret);
  expect(body.input[0]!.content[0]!.text).toContain("they: Fix the form");
  expect(body.delegation.responses.instructions).toContain("Last finished: Form is done");
  expect(body.delegation.responses.tools.map(({ name }) => name)).toEqual([
    "send",
    "stop",
    "answer",
    "here",
    "hang_up",
  ]);
  expect(words).not.toMatch(/\{\p{Ll}+\}/u);
  expect(body.client.data_channel.allowed_client_events).not.toContain("session.update");
});

const endOf = (states: Stream.Stream<{ readonly ended: string | null }, VoiceError>) =>
  states.pipe(
    Stream.runLast,
    Effect.map((last) => Option.getOrThrow(last).ended),
  );

// witness: apps/server/src/voice/VoiceCalls.ts | (call.takenUp ? Effect.void : end(call, "left")) → end(call, "left")
it.effect(
  "VC-LINKLOST: A call whose page lost its link to the Mate goes on and is held again when the page is back; one no page ever took up is hung up; breaks: a good call dies because the page's link was gone",
  () =>
    Effect.gen(function* () {
      const { voice, acts } = yield* setUp(theosKey);
      const { callId } = yield* voice.openCall(THEO, calling);
      const first = yield* Effect.forkChild(endOf(voice.watchCall(THEO, callId)));
      yield* TestClock.adjust("60 seconds");
      yield* Fiber.interrupt(first);
      yield* TestClock.adjust("10 minutes");
      expect(yield* Ref.get(acts)).toEqual([`open ${KEY}`]);
      const again = yield* Effect.forkChild(endOf(voice.watchCall(THEO, callId)));
      yield* TestClock.adjust("1 second");
      const next = yield* voice.openCall(THEO, calling);
      yield* TestClock.adjust("1 second");
      expect(yield* Fiber.join(again)).toBe("moved");
      yield* TestClock.adjust("2 minutes");
      expect(yield* Ref.get(acts)).toContain(`hang up ${next.callId}`);
      expect(yield* endOf(voice.watchCall(THEO, next.callId))).toBe("left");
    }),
);

// witness: apps/server/src/voice/VoiceCalls.ts | if (why === "longest" || why === "moved") return why; → if (why === "longest") return why;
it.effect(
  "VC-TAKESOVER: A page whose line was lost goes on with its call, also after a try whose answer it never got, and not once the person called from another window, before or after that call ends",
  () =>
    Effect.gen(function* () {
      const { voice } = yield* setUp(theosKey);
      const goesOn = (takesOver: string) =>
        Effect.match(voice.openCall(THEO, { ...calling, takesOver }), {
          onFailure: ({ refusal }) => refusal as string,
          onSuccess: ({ callId }) => callId as string,
        });
      const one = yield* voice.openCall(THEO, calling);
      expect(yield* goesOn(one.callId)).toBe("call-2");
      expect(yield* goesOn(one.callId)).toBe("call-3");
      const elsewhere = yield* voice.openCall(THEO, calling);
      expect(yield* goesOn("call-before")).toBe("moved");
      expect(yield* goesOn("call-3")).toBe("moved");
      yield* voice.callEnded(THEO, elsewhere.callId, TRACE);
      expect(yield* goesOn("call-3")).toBe("moved");
    }),
);

// witness: apps/server/src/voice/VoiceCalls.ts | if (why === "key-removed") return "no-key"; →
it.effect("VC-SAMECALL: A call ended with its key does not begin anew on the next key", () =>
  Effect.gen(function* () {
    const { voice } = yield* setUp(theosKey);
    const { callId } = yield* voice.openCall(THEO, calling);
    yield* TestClock.adjust("1 second");
    yield* voice.removeKey(THEO);
    yield* TestClock.adjust("1 second");
    yield* voice.setKey(THEO, { key: `${KEY}-next`, language: "cs" });
    const after = yield* Effect.match(voice.openCall(THEO, { ...calling, takesOver: callId }), {
      onFailure: ({ refusal }) => refusal as string,
      onSuccess: () => "opened",
    });
    expect(after).toBe("no-key");
  }),
);

// witness: apps/server/src/voice/VoiceCalls.ts | if (before !== null) yield* end(before, "moved"); → if (before !== null) yield* Effect.void;
it.effect(
  "VC-ONE: A newer call ends the older once it stands, one OpenAI refuses leaves the older on, and a key removed ends the call",
  () =>
    Effect.gen(function* () {
      const { voice, acts, refusing } = yield* setUp(theosKey);
      const one = yield* voice.openCall(THEO, calling);
      const firstEnd = yield* Effect.forkChild(endOf(voice.watchCall(THEO, one.callId)));
      yield* TestClock.adjust("1 second");
      yield* Ref.set(refusing, new VoiceError({ refusal: "too-busy", detail: "busy" }));
      yield* Effect.flip(voice.openCall(THEO, calling));
      expect(yield* Ref.get(acts)).not.toContain("hang up call-1");
      yield* Ref.set(refusing, undefined);
      const two = yield* voice.openCall(THEO, calling);
      yield* TestClock.adjust("1 second");
      expect(yield* Ref.get(acts)).toContain("hang up call-1");
      expect(yield* Fiber.join(firstEnd)).toBe("moved");
      const secondEnd = yield* Effect.forkChild(endOf(voice.watchCall(THEO, two.callId)));
      yield* TestClock.adjust("1 second");
      yield* voice.removeKey(THEO);
      expect(yield* Fiber.join(secondEnd)).toBe("key-removed");
      yield* TestClock.adjust("1 second");
      expect(yield* Ref.get(acts)).toEqual(
        expect.arrayContaining(["hang up call-1", "hang up call-2"]),
      );
    }),
);

const TRACE: VoiceCallTrace = {
  why: "openai-failed",
  connectedMs: 900,
  firstSoundMs: null,
  seconds: 3,
  orders: [],
  handOvers: 0,
  sent: 0,
  turnedBack: 0,
  alreadySent: 0,
  secondLooks: 0,
  failed: 0,
  takenUp: 0,
  said: 0,
  known: 0,
  tokensIn: 0,
  tokensCached: 0,
  tokensOut: 0,
  error: { code: "responses_validation_failed", message: `Bad tool for ${KEY}` },
};

// witness: apps/server/src/voice/VoiceCalls.ts | if (call.subject !== subject) return; → if (call.callId !== callId) return;
it.effect(
  "VC-TRACE: A call its page ended is hung up at once and leaves one line in the log, with the error it ended on and never the key; nobody else ends it so",
  () => {
    const lines: string[] = [];
    const log = Logger.make(({ message }) => {
      lines.push(JSON.stringify(message));
    });
    return Effect.gen(function* () {
      const { voice, acts } = yield* setUp(theosKey);
      const { callId } = yield* voice.openCall(THEO, calling);
      yield* voice.callEnded(EVA, callId, TRACE);
      yield* TestClock.adjust("1 second");
      expect(lines).toEqual([]);
      yield* voice.callEnded(THEO, callId, TRACE);
      yield* voice.callEnded(THEO, callId, TRACE);
      yield* TestClock.adjust("20 seconds");
      expect(yield* Ref.get(acts)).toEqual([`open ${KEY}`, `hang up ${callId}`]);
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain("responses_validation_failed");
      expect(lines[0]).toContain('"hungUp":200');
      expect(lines[0]).not.toContain(KEY);
    }).pipe(Effect.provide(Logger.layer([log])));
  },
);

// witness: apps/server/src/voice/VoiceCalls.ts | past.subject !== subject || past.told → past.subject !== subject
it.effect(
  "VC-LATE: A page whose link was gone when its call ended still tells how it went, once and only its own person; breaks: a dropped call leaves nothing to read",
  () => {
    const lines: string[] = [];
    const log = Logger.make(({ message }) => {
      lines.push(JSON.stringify(message));
    });
    return Effect.gen(function* () {
      const { voice } = yield* setUp(theosKey);
      const { callId } = yield* voice.openCall(THEO, calling);
      yield* TestClock.adjust("3 minutes");
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain('"why":null');
      const link = { losses: 1, hiddenAtEnd: true, lostAtMs: 9000, lostHidden: true, goneMs: null };
      yield* voice.callEnded(EVA, callId, { ...TRACE, link });
      yield* voice.callEnded(THEO, callId, { ...TRACE, link });
      yield* voice.callEnded(THEO, callId, { ...TRACE, link });
      expect(lines).toHaveLength(2);
      expect(lines[1]).toContain('"server":"left"');
      expect(lines[1]).toContain('"lostHidden":true');
      expect(lines[1]).not.toContain(KEY);
    }).pipe(Effect.provide(Logger.layer([log])));
  },
);

// witness: apps/server/src/voice/VoiceCalls.ts | if (held == null && Option.isNone(key)) return; → if (held == null) return;
it.effect(
  "VC-ANEW: A call its page ends at a server that began anew under it is hung up on its person's key, once, and a person without a key hangs nothing up",
  () =>
    Effect.gen(function* () {
      const { voice, acts } = yield* setUp(theosKey);
      yield* voice.callEnded(EVA, "call-before", TRACE);
      yield* voice.callEnded(THEO, "call-before", TRACE);
      yield* voice.callEnded(THEO, "call-before", TRACE);
      yield* TestClock.adjust("20 seconds");
      expect(yield* Ref.get(acts)).toEqual(["hang up call-before"]);
    }),
);

// witness: apps/server/src/voice/OpenAiVoice.ts | |\S*\*{2,}\S* →
it("VC-MASKED: What OpenAI repeats of a key it refuses never stands in the log", () => {
  expect(forLog("Incorrect key: sk-proj-ab12, or org*******wxyz. Try another.")).toBe(
    "Incorrect key: (key) or (key) Try another.",
  );
});

// witness: packages/shared/src/openAiRefusal.ts | api_key_spend_limit_exceeded: spent("key"), →
it("VC-SPENT: Each limit or credit OpenAI documents is told as which one is spent, never as a busy OpenAI, beside its real rate limits", () => {
  const told = (status: number, code: string | null, type?: string) => {
    const { refusal, limit } = refusalOf(status, JSON.stringify({ error: { code, type } }));
    return [refusal, limit];
  };
  expect(told(429, "credit_balance_exhausted", "insufficient_quota")).toEqual([
    "no-credit",
    "credit",
  ]);
  expect(told(429, "api_key_spend_limit_exceeded", "insufficient_quota")).toEqual([
    "no-credit",
    "key",
  ]);
  expect(told(429, "project_spend_limit_exceeded")).toEqual(["no-credit", "project"]);
  expect(told(429, "organization_spend_limit_exceeded")).toEqual(["no-credit", "organization"]);
  expect(told(429, "organization_usage_limit_exceeded")).toEqual(["no-credit", "assigned"]);
  expect(told(429, "insufficient_quota")).toEqual(["no-credit", undefined]);
  expect(told(429, null, "insufficient_quota")).toEqual(["no-credit", undefined]);
  expect(told(429, "billing_not_active")).toEqual(["no-credit", undefined]);
  expect(told(429, "rate_limit_exceeded", "requests")).toEqual(["too-busy", undefined]);
  expect(told(429, "slow_down", "rate_limit_error")).toEqual(["too-busy", undefined]);
  expect(told(503, "server_is_overloaded")).toEqual(["too-busy", undefined]);
  expect(told(429, "one_not_known_yet")).toEqual(["too-busy", undefined]);
});

// witness: packages/shared/src/openAiRefusal.ts | if (status === 401) → if (status === 499)
it("VC-BLAME: OpenAI's refusal names the person's key, what the key may use, their credit, a busy OpenAI, or OpenAI itself", () => {
  const coded = (status: number, code: string) =>
    refusalOf(status, JSON.stringify({ error: { code } })).refusal;
  expect(refusalOf(401, "").refusal).toBe("key-refused");
  expect(coded(401, "invalid_api_key")).toBe("key-refused");
  expect(coded(401, "missing_scope")).toBe("model-refused");
  expect(refusalOf(403, "").refusal).toBe("model-refused");
  expect(coded(404, "model_not_found")).toBe("model-refused");
  expect(coded(429, "rate_limit_exceeded")).toBe("too-busy");
  expect(refusalOf(503, "").refusal).toBe("too-busy");
  expect(refusalOf(500, "boom").refusal).toBe("openai-failed");
});
