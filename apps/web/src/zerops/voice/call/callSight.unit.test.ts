import { describe, expect, it } from "vite-plus/test";

import { giveSound, readSightSwitch, seeingSession } from "./callSight";

const SESSION = JSON.stringify({
  model: "voice",
  instructions: "Jsi Nova.",
  delegation: { type: "responses", responses: { model: "head", instructions: "Pošli." } },
});

describe("a call that sees a shared window", () => {
  // witness: apps/web/src/zerops/voice/call/callSight.ts | url.searchParams.delete(PARAM); →
  it("VCH-ADDRESS: An address turns it on or off and is cleaned of it alone; any other says nothing", () => {
    expect(readSightSwitch("https://mate.test/a?b=1&call-sees=on#c")).toEqual({
      asked: "on",
      cleaned: "/a?b=1#c",
    });
    expect(readSightSwitch("https://mate.test/?call-sees=off")).toEqual({
      asked: "off",
      cleaned: "/",
    });
    const nothing = { asked: null, cleaned: null };
    expect(readSightSwitch("https://mate.test/?call-sees=yes")).toEqual(nothing);
    expect(readSightSwitch("https://mate.test/?b=1")).toEqual(nothing);
  });

  // witness: apps/web/src/zerops/voice/call/callSight.ts | words.head} → words.voice}
  it("VCH-WORDS: Its words stand after the Mate's own, in the call's language, and change nothing else of the session", () => {
    const czech = JSON.parse(seeingSession(SESSION, true));
    expect(czech.instructions).toMatch(/^Jsi Nova\.\n\nSdílená obrazovka: On ti může/u);
    expect(czech.delegation.responses.instructions).toMatch(
      /^Pošli\.\n\nSdílená obrazovka: On může v hovoru/u,
    );
    expect({
      ...czech,
      instructions: "Jsi Nova.",
      delegation: {
        ...czech.delegation,
        responses: { ...czech.delegation.responses, instructions: "Pošli." },
      },
    }).toEqual(JSON.parse(SESSION));
    expect(JSON.parse(seeingSession(SESSION, false)).instructions).toContain("Shared screen:");
    expect(() => seeingSession("{}", true)).toThrow();
  });

  // witness: apps/web/src/zerops/voice/call/callSight.ts | sender !== picture && →
  it("VCH-SOUND: The microphone goes to the sound's sender and never to the picture's", async () => {
    const given: string[] = [];
    const sender = (name: string) => ({
      track: null,
      replaceTrack: async () => void given.push(name),
    });
    const [sound, picture] = [sender("sound"), sender("picture")];
    await giveSound([sound, picture], picture, {} as MediaStreamTrack);
    expect(given).toEqual(["sound"]);
  });
});
