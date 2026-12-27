import { describe, expect, it } from "vite-plus/test";

import { voiceTroubleWords, voicePayer, type VoiceStanding, voiceTrouble } from "./voiceStanding";

const acme: VoiceStanding = {
  organization: "Acme",
  admins: ["Jana", "Petr"],
  admin: false,
  alone: false,
  shared: { by: "Jana", on: "Dec 1" },
  own: null,
};

describe("whose key a call runs on", () => {
  // witness: apps/web/src/components/voice/voiceStanding.ts | own !== null ? "own" : shared !== null ? "shared" : null; → shared !== null ? "shared" : own !== null ? "own" : null;
  it("VFE-OWNFIRST: A call runs on the person's own key before the organization's", () => {
    expect(voicePayer({ ...acme, shared: null })).toBeNull();
    expect(voicePayer(acme)).toBe("shared");
    expect(voicePayer({ ...acme, own: {} })).toBe("own");
  });

  // witness: apps/web/src/components/voice/voiceStanding.ts | own !== null ? "own" → own !== null && own.trouble === undefined ? "own"
  it("VFE-BILLSTAYS: A call stays on the person's own key when OpenAI refuses it, with the organization's beside it", () => {
    const refused: VoiceStanding = { ...acme, own: { trouble: "refused" } };
    expect(voicePayer(refused)).toBe("own");
    expect(voiceTrouble(refused)).toBe("refused");
    expect(voiceTroubleWords(refused, "refused")).toBe("OpenAI refused your key.");
  });

  // witness: apps/web/src/components/voice/voiceStanding.ts | (own ?? shared)?.trouble; → (own?.trouble ?? shared?.trouble);
  it("VFE-NOTMYTROUBLE: Nothing is said of the organization's trouble to a person on their own key", () => {
    const own: VoiceStanding = {
      ...acme,
      own: {},
      shared: { by: "Jana", on: "Dec 1", trouble: "limit" },
    };
    expect(voiceTrouble(own)).toBeUndefined();
  });
});
