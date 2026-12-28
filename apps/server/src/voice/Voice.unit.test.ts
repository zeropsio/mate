import { expect, it } from "@effect/vitest";
import { maskSecrets } from "@t3tools/shared/messagePreview";
import * as Effect from "effect/Effect";
import * as Fiber from "effect/Fiber";
import * as Logger from "effect/Logger";
import { HttpClient, HttpClientResponse } from "effect/http";
import * as TestClock from "effect/testing/TestClock";

import { ProcessRunner } from "../processRunner.ts";
import * as ServerSettings from "../serverSettings.ts";
import { snapshotOnlyReader, ZeropsMateKey } from "../zerops/ZeropsMateKey.ts";
import { callSessionBody } from "./callPrompts.ts";
import { callSession } from "./registerVoiceRpc.ts";
import { moveVoiceKey } from "./VoiceKeyMove.ts";

const calling = { mateName: "Mia", names: ["zerops-api"], messages: [] } as const;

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

// witness: apps/server/src/voice/callPrompts.ts | name !== "show" || shows → true
it("VC-SHOWS: A call from a page that can show is offered every word of it, the same in each call, and one from an older page is told nothing of it; breaks: the Mate promises to open what the page cannot", () => {
  const words = [
    ...["change", "merged", "stage", "production", "code", "files", "data", "vault", "services"],
    ...["design", "tools", "helpers", "crew", "computers", "persona", "projects"],
    ...["review", "release", "close"],
  ];
  for (const language of ["cs", "en"] as const) {
    const told = (shows?: boolean) =>
      callSessionBody({
        input: { ...calling, ...(shows === undefined ? {} : { shows }) },
        language,
        sound: "marin",
        persona: undefined,
      });
    const some = told(true);
    expect(some.delegation.responses.tools).toHaveLength(6);
    const show = some.delegation.responses.tools.find(({ name }) => name === "show");
    expect(show?.parameters).toMatchObject({
      properties: { what: { enum: words } },
      required: ["what", "which"],
    });
    expect(some.instructions).toContain("- show:");
    expect(some.delegation.responses.instructions).toMatch(/UKÁZAT|SHOWING/u);
    expect(JSON.stringify(some)).not.toMatch(/\{\p{Ll}+\}/u);
    for (const none of [told(), told(false)]) {
      expect(none.delegation.responses.tools).toHaveLength(5);
      expect(none.instructions).not.toContain("show:");
      expect(none.delegation.responses.instructions).not.toMatch(/UKÁZAT|SHOWING/u);
      expect(JSON.stringify(none)).not.toMatch(/\{\p{Ll}+\}/u);
    }
  }
});

// witness: apps/server/src/voice/callWords.ts | - When they let you click and type on their computer while they are at it, → - When they let you click and type on their computer,
it("VC-CLICKS: Told by voice that it may click while the person uses their computer, a call says what works now and which button lets it; breaks: the Mate promises clicks that do not come, or the person hunts for the button", () => {
  for (const language of ["cs", "en"] as const) {
    const { delegation } = callSessionBody({
      input: { ...calling, shows: true },
      language,
      sound: "marin",
      persona: undefined,
    });
    const [line, asked] = delegation.responses.instructions
      .split("\n")
      .filter((one) => one.includes("Let it click now"));
    expect(asked).toMatch(
      /send a hned po něm show s computers|send, and right after it show with/u,
    );
    expect(line).toMatch(/i když u něj sedí|while they are at it, or ask/u);
    expect(line).toMatch(/dívat se tam můžeš hned|you can look there right away/u);
    expect(line).toMatch(/show s computers|show with computers/u);
  }
});

// witness: apps/server/src/voice/callPrompts.ts | shows ? signs.opened : signs.own → signs.own
it("VC-SIGNS: Asked to accept, merge or release, a call opens what holds the button and may do no more, and one from an older page says it is done on the screen; breaks: a call signs for its person, or says it did", () => {
  for (const language of ["cs", "en"] as const) {
    const told = (shows: boolean) => {
      const { instructions, delegation } = callSessionBody({
        input: { ...calling, shows },
        language,
        sound: "marin",
        persona: undefined,
      });
      return { voice: instructions, ...delegation.responses };
    };
    const [some, older] = [told(true), told(false)];
    expect(some.tools.map(({ name }) => name)).toEqual([
      ...["send", "stop", "answer", "here", "show", "hang_up"],
    ]);
    const byPress = /svým stiskem|by their own press/u;
    const never = /vydat na web, přijmout změnu|releasing to the web, accepting a change/u;
    for (const words of [some.voice, some.instructions]) expect(words).toMatch(byPress);
    expect(some.voice).not.toMatch(never);
    for (const words of [older.voice, older.instructions]) expect(words).not.toMatch(byPress);
    expect(older.voice).toMatch(never);
  }
});

// witness: apps/server/src/voice/callPrompts.ts | const asks = pictures ? "" : picture.asks; → const asks = picture.asks;
it("VC-PICTURES: A call from a page that tells what stands around is told to answer from it and not to ask how the work stands, and one from an older page is told to ask, and nothing of a picture; breaks: the voice waits for an answer it already has, or trusts a picture nobody sends", () => {
  for (const language of ["cs", "en"] as const) {
    const told = (pictures?: boolean) =>
      callSessionBody({
        input: { ...calling, ...(pictures === undefined ? {} : { pictures }) },
        language,
        sound: "marin",
        persona: undefined,
      }).instructions;
    const asks = /- ptá se, jak práce stojí, proč|- they ask how the work stands, why/u;
    expect(told(true)).toMatch(/v obraze od aplikace|the picture from the app/u);
    expect(told(true)).not.toMatch(asks);
    expect(told(true)).not.toMatch(/\{\p{Ll}+\}/u);
    for (const older of [told(), told(false)]) {
      expect(older).toMatch(asks);
      expect(older).not.toMatch(/v obraze|in the picture/u);
      expect(older).not.toMatch(/\{\p{Ll}+\}/u);
    }
  }
});

// witness: apps/server/src/voice/callWords.ts | TENHLE HOVOR → TENHLE HOVOR password: Zx81marker
it("VC-RULES-PASS: What the head decides by goes through the page's mask of credentials to the letter, as the page gives it to the head over the call's line; breaks: a rule reaches the head with a hole in it", () => {
  for (const language of ["cs", "en"] as const) {
    const { instructions } = callSessionBody({
      input: { ...calling, shows: true, pictures: true },
      language,
      sound: "marin",
      persona: undefined,
    }).delegation.responses;
    expect(maskSecrets(instructions)).toBe(instructions);
  }
});

// witness: apps/server/src/voice/callPrompts.ts | service_tier: "default", → service_tier: "priority",
it("VC-CHEAP: The one behind the voice runs at the ordinary price, and what it is told begins the same whatever the work and its names; breaks: a call's thinking costs double", () => {
  for (const language of ["cs", "en"] as const) {
    const told = (names: ReadonlyArray<string>, lastResult: string) =>
      callSessionBody({
        input: { ...calling, names, lastResult },
        language,
        sound: "marin",
        persona: undefined,
      }).delegation.responses;
    const [one, other] = [told(["apidev"], "Form"), told(["webstage", "olddb"], "Logo")];
    expect(one.service_tier).toBe("default");
    expect(one.tools).toEqual(other.tools);
    const differs = [...one.instructions].findIndex((sign, at) => sign !== other.instructions[at]);
    expect(differs / one.instructions.length).toBeGreaterThan(0.9);
  }
});

// witness: apps/server/src/voice/registerVoiceRpc.ts | sound: voiceSound ?? DEFAULT_VOICE_SOUND, → sound: DEFAULT_VOICE_SOUND,
it.effect(
  "VC-SPEECH: A call is in its person's language, in the voice picked for the Mate, vesper while none is, and with the Mate's persona",
  () =>
    Effect.gen(function* () {
      const settings = yield* ServerSettings.ServerSettingsService;
      const said = Effect.map(
        callSession(settings, { ...calling, language: "sk" }),
        ({ session }) => JSON.parse(session) as ReturnType<typeof callSessionBody>,
      );
      const first = yield* said;
      expect(first.audio).toEqual({ output: { voice: "vesper" } });
      expect(first.instructions).toContain("Speak Slovak");
      yield* settings.updateSettings({ voiceSound: "cedar" });
      expect((yield* said).audio).toEqual({ output: { voice: "cedar" } });
    }).pipe(Effect.provide(ServerSettings.layerTest())),
);

const KEY = "sk-made-up-abcd";
const EVAS = {
  key: KEY,
  addedBy: "zerops-user:eva",
  addedAt: "2026-12-21T20:00:00.000Z",
  language: "cs",
  sound: "cedar",
};

/** The move over a Mate whose root file holds `kept`, against an HQ answering `answers` in turn. */
const moving = (kept: string, answers: ReadonlyArray<number | "unreachable">) =>
  Effect.gen(function* () {
    const disk = { file: kept };
    const asked: Array<{ url: string; authorization: string | undefined; body: unknown }> = [];
    const logged: Array<string> = [];
    const runner = ProcessRunner.of({
      run: ({ args }) =>
        Effect.sync(() => {
          const out = (args[3] ?? "").includes("cat") ? disk.file : "";
          if (out === "" && (args[3] ?? "").startsWith('rm -f "$1" ')) disk.file = "";
          return { stdout: out, stderr: "", code: 0 } as never;
        }),
    });
    const http = HttpClient.make((request) =>
      Effect.suspend(() => {
        const answer = answers[asked.length] ?? 500;
        const body = request.body._tag === "Uint8Array" ? request.body.body : new Uint8Array();
        asked.push({
          url: request.url,
          authorization: request.headers.authorization,
          body: JSON.parse(new TextDecoder().decode(body)),
        });
        return answer === "unreachable"
          ? Effect.die(new Error("offline"))
          : Effect.succeed(
              HttpClientResponse.fromWeb(request, Response.json({}, { status: answer })),
            );
      }),
    );
    const settings = yield* ServerSettings.ServerSettingsService;
    const run = moveVoiceKey("/secrets/voice-openai.json", "https://hq.test").pipe(
      Effect.provideService(ProcessRunner, runner),
      Effect.provideService(ZeropsMateKey, snapshotOnlyReader("mate-key")),
      Effect.provideService(HttpClient.HttpClient, http),
      Effect.provide(
        Logger.layer([Logger.make(({ message }) => void logged.push(JSON.stringify(message)))]),
      ),
    );
    return { disk, asked, logged, settings, run };
  });

// witness: apps/server/src/voice/VoiceKeyMove.ts | if (response?.status !== 200) → if (response === undefined)
it.effect(
  "VC-MOVE: The key a Mate kept goes to HQ as its person's and leaves the Mate only once HQ answered that it has it; a refusing HQ is asked again, the picked voice stays the Mate's, and no log carries the key",
  () =>
    Effect.gen(function* () {
      const { disk, asked, logged, settings, run } = yield* moving(
        JSON.stringify(EVAS),
        [503, 500, 200],
      );
      const move = yield* Effect.forkChild(run);
      yield* TestClock.adjust("1 second");
      expect(asked).toHaveLength(1);
      expect(disk.file).toContain(KEY);
      yield* TestClock.adjust("2 minutes");
      yield* Fiber.join(move);
      expect(asked).toHaveLength(3);
      expect(asked[2]).toEqual({
        url: "https://hq.test/api/mate/voice-key",
        authorization: "Project mate-key",
        body: { key: KEY, addedBy: "eva", addedAt: EVAS.addedAt, language: "cs" },
      });
      expect(disk.file).toBe("");
      expect((yield* settings.getSettings).voiceSound).toBe("cedar");
      expect(logged.length).toBeGreaterThan(0);
      expect(logged.join()).not.toContain(KEY);
    }).pipe(Effect.provide(ServerSettings.layerTest())),
);

// witness: apps/server/src/voice/VoiceKeyMove.ts | if (person === undefined) { → if (false) {
it.effect(
  "VC-MOVENOBODY: A Mate that kept no key asks HQ nothing; a key nobody with a Zerops account added is forgotten without asking; a file that cannot be read stays",
  () =>
    Effect.gen(function* () {
      const none = yield* moving("", []);
      yield* none.run;
      expect(none.asked).toEqual([]);
      const nobodys = yield* moving(JSON.stringify({ ...EVAS, addedBy: "local" }), []);
      const move = yield* Effect.forkChild(nobodys.run);
      yield* TestClock.adjust("1 second");
      expect([nobodys.asked, nobodys.disk.file]).toEqual([[], ""]);
      yield* Fiber.join(move);
      const torn = yield* moving(`{"key":"${KEY}`, []);
      yield* torn.run;
      expect(torn.disk.file).not.toBe("");
      expect(torn.logged.join()).not.toContain(KEY);
    }).pipe(Effect.provide(ServerSettings.layerTest())),
);
