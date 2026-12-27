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
  it("is the person's own before the organization's", () => {
    expect(voicePayer({ ...acme, shared: null })).toBeNull();
    expect(voicePayer(acme)).toBe("shared");
    expect(voicePayer({ ...acme, own: {} })).toBe("own");
  });

  it("stays the person's own when OpenAI refuses it, with the organization's beside it", () => {
    const refused: VoiceStanding = { ...acme, own: { trouble: "refused" } };
    expect(voicePayer(refused)).toBe("own");
    expect(voiceTrouble(refused)).toBe("refused");
    expect(voiceTroubleWords(refused, "refused")).toBe("OpenAI refused your key.");
  });

  it("says nothing of the organization's trouble to a person on their own key", () => {
    const own: VoiceStanding = {
      ...acme,
      own: {},
      shared: { by: "Jana", on: "Dec 1", trouble: "limit" },
    };
    expect(voiceTrouble(own)).toBeUndefined();
  });
});
