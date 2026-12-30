import { describe, expect, it } from "vite-plus/test";

import {
  knowsTheCall,
  voiceTroubleWords,
  voicePayer,
  type VoiceStanding,
  voiceTrouble,
} from "./voiceStanding";

const acme: VoiceStanding = {
  organization: "Acme",
  admins: ["Jana", "Petr"],
  admin: false,
  alone: false,
  shared: { by: "Jana", on: "Dec 1" },
  own: null,
};

describe("whose key a call runs on", () => {
  // witness: apps/web/src/zerops/voice/voiceStanding.ts | own !== null ? "own" : shared !== null ? "shared" : null; → shared !== null ? "shared" : own !== null ? "own" : null;
  it("VW-OWNFIRST: A call runs on the person's own key before the organization's", () => {
    expect(voicePayer({ ...acme, shared: null })).toBeNull();
    expect(voicePayer(acme)).toBe("shared");
    expect(voicePayer({ ...acme, own: {} })).toBe("own");
  });

  // witness: apps/web/src/zerops/voice/voiceStanding.ts | own !== null ? "own" → own !== null && own.trouble === undefined ? "own"
  it("VW-BILLSTAYS: A call stays on the person's own key when OpenAI refuses it, with the organization's beside it", () => {
    const trouble = { reason: "key-refused" } as const;
    const refused: VoiceStanding = { ...acme, own: { trouble } };
    expect(voicePayer(refused)).toBe("own");
    expect(voiceTrouble(refused)).toBe(trouble);
    expect(voiceTroubleWords(refused, trouble)).toBe("OpenAI refused your key.");
  });

  // witness: apps/web/src/zerops/voice/voiceStanding.ts | (own ?? shared)?.trouble; → (own?.trouble ?? shared?.trouble);
  it("VW-NOTMYTROUBLE: Nothing is said of the organization's trouble to a person on their own key", () => {
    const own: VoiceStanding = {
      ...acme,
      own: {},
      shared: { by: "Jana", on: "Dec 1", trouble: { reason: "no-credit" } },
    };
    expect(voiceTrouble(own)).toBeUndefined();
  });

  // witness: apps/web/src/zerops/voice/voiceStanding.ts | language !== null && (own !== null || called); → language !== null;
  it("VW-FIRSTSAID: A language chosen on a page never stands for the first call on the organization's key, which says who pays", () => {
    const key = {
      provider: "openai",
      pays: ["calls"],
      setBy: "jana",
      setAt: "2026-12-01T10:00:00.000Z",
    } as const;
    const chose = {
      language: "cs",
      called: false,
      own: null,
      shared: key,
      ask: null,
      calls: [],
    } as const;
    expect(knowsTheCall(chose)).toBe(false);
    expect(knowsTheCall({ ...chose, called: true })).toBe(true);
    expect(knowsTheCall({ ...chose, called: true, language: null })).toBe(false);
    expect(knowsTheCall({ ...chose, own: key })).toBe(true);
    expect(knowsTheCall({ ...chose, own: key, language: null })).toBe(false);
  });
});
