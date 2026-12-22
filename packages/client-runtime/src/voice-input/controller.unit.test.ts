import { beforeEach, describe, expect, it } from "vite-plus/test";

import {
  VoiceInputController,
  VoiceInputFailure,
  type VoiceDraft,
  type VoiceInputFailureCode,
  type VoiceInputState,
} from "./controller.ts";
import { spokenInsertion } from "./spokenText.ts";

const put = (text: string, spoken: string) => {
  const cursor = text.indexOf("|");
  const whole = text.replace("|", "");
  const at = spokenInsertion(whole, cursor, spoken);
  return at === undefined ? whole : whole.slice(0, cursor) + at.insertion + whole.slice(cursor);
};

// witness: packages/client-runtime/src/voice-input/spokenText.ts | const after = closesBefore(text, cursor) ? "" : " "; → const after = "";
it("VI-SPACES: Dictated words are spaced from the text around them in any language", () => {
  for (const [text, spoken, expected] of [
    ["|", "Ahoj.", "Ahoj."],
    ["Podívej se na to.|", "Nasaď zerops-api.", "Podívej se na to. Nasaď zerops-api."],
    ["Už|", "běží", "Už běží"],
    ["Prosím |pak mi napiš.", "Oprav deploy.", "Prosím Oprav deploy. pak mi napiš."],
    ["Prosím| pak", "oprav to", "Prosím oprav to pak"],
    ["před|žluťoučký", "kůň", "před kůň žluťoučký"],
    ["(|)", "viz log", "(viz log)"],
    ["Oprav |, pak spusť.", "build.", "Oprav build, pak spusť."],
    ['Řekl "|" a šel', "hotovo", 'Řekl "hotovo" a šel'],
    ["První řádek\n|", "druhý", "První řádek\ndruhý"],
    ["Nic|", "  ", "Nic"],
  ] as const)
    expect(put(text, spoken)).toBe(expected);
  expect(spokenInsertion("ab", 1, " c ")).toEqual({
    insertion: " c ",
    words: { start: 2, end: 3 },
  });
});

describe("a dictation", () => {
  let draft: VoiceDraft | null;
  let states: Array<VoiceInputState>;
  let sent: Array<string>;
  let answer: (recording: string) => Promise<string>;
  let blocked: VoiceInputFailureCode | null;
  let discarded: number;
  let ended: () => void;

  const make = () =>
    new VoiceInputController<string>({
      recorder: {
        start: async ({ onEnded }) => {
          ended = onEnded;
          if (blocked !== null) throw new VoiceInputFailure(blocked);
        },
        stop: async () => "recording",
        discard: () => {
          discarded += 1;
        },
      },
      transcribe: (recording) => {
        sent.push(recording);
        return answer(recording);
      },
      readDraft: () => draft,
      insert: (at, { insertion }) => {
        if (draft === null) return;
        const text = draft.text.slice(0, at) + insertion + draft.text.slice(at);
        draft = { ...draft, text, cursor: at + insertion.length };
      },
      onChange: (state) => states.push(state),
    });

  beforeEach(() => {
    draft = { owner: "thread-1", text: "Prosím , díky.", cursor: 7 };
    states = [];
    sent = [];
    blocked = null;
    discarded = 0;
    answer = async () => "nasaď web";
  });

  // witness: packages/client-runtime/src/voice-input/controller.ts | const spoken = spokenInsertion(draft.text, draft.cursor, text); → const spoken = spokenInsertion(draft.text, 0, text);
  it("VI-CURSOR: The words land at the cursor as it is when they arrive, and what was typed meanwhile stays", async () => {
    const voice = make();
    await voice.start();
    draft = { owner: "thread-1", text: "Prosím tě, díky.", cursor: 9 };
    await voice.finish();
    expect(draft?.text).toBe("Prosím tě nasaď web, díky.");
    expect(states.map((state) => state.phase)).toEqual([
      "preparing",
      "recording",
      "writing",
      "idle",
    ]);
  });

  // witness: packages/client-runtime/src/voice-input/controller.ts | this.kept = recording; → this.kept = null;
  it("VI-KEPT: After a failed attempt the recording is kept and trying again sends it; one with no speech is not sent again", async () => {
    const voice = make();
    await voice.start();
    answer = async () => {
      throw new VoiceInputFailure("too-busy");
    };
    await voice.finish();
    expect(voice.state).toEqual({ phase: "failed", code: "too-busy", kept: true });
    answer = async () => "nasaď web";
    await voice.retry();
    expect(sent).toEqual(["recording", "recording"]);
    expect(draft?.text).toBe("Prosím nasaď web, díky.");

    answer = async () => "  ";
    await voice.start();
    await voice.finish();
    expect(voice.state).toEqual({ phase: "failed", code: "nothing-heard", kept: false });
    await voice.retry();
    expect(voice.state).toEqual({ phase: "recording" });
    voice.cancel();
  });

  // witness: packages/client-runtime/src/voice-input/controller.ts | if (draft === null || draft.owner !== this.owner) return this.cancel(); → if (draft === null) return this.cancel();
  it("VI-OWNER: Words never land in another conversation, nor after the dictation was cancelled", async () => {
    const voice = make();
    await voice.start();
    const answered = Promise.withResolvers<string>();
    answer = () => answered.promise;
    const finishing = voice.finish();
    draft = { owner: "thread-2", text: "jiné", cursor: 4 };
    answered.resolve("nasaď web");
    await finishing;
    expect(draft?.text).toBe("jiné");
    expect(voice.state).toEqual({ phase: "idle" });

    await voice.start();
    const late = Promise.withResolvers<string>();
    answer = () => late.promise;
    const cancelled = voice.finish();
    voice.cancel();
    late.resolve("pozdě");
    await cancelled;
    expect(draft?.text).toBe("jiné");
  });

  // witness: packages/client-runtime/src/voice-input/controller.ts | if (listening !== null && listening !== this) await listening.finish(); → if (false) await listening?.finish();
  it("VI-ONEMIC: A second box starting writes down what the first one heard", async () => {
    const first = make();
    await first.start();
    const second = make();
    await second.start();
    expect(sent).toEqual(["recording"]);
    expect(first.state).toEqual({ phase: "idle" });
    expect(second.state).toEqual({ phase: "recording" });
    second.cancel();
    expect(discarded).toBe(1);
  });

  // witness: packages/client-runtime/src/voice-input/controller.ts | if (run === this.run) void this.finish(); → if (run === this.run) void 0;
  it("VI-ENDS: A blocked microphone fails with its reason, and a recording that ends by itself is written down", async () => {
    const voice = make();
    blocked = "microphone-blocked";
    await voice.start();
    expect(voice.state).toEqual({ phase: "failed", code: "microphone-blocked", kept: false });
    blocked = null;
    await voice.retry();
    ended();
    await expect.poll(() => voice.state.phase).toBe("idle");
    expect(sent).toEqual(["recording"]);
  });
});
