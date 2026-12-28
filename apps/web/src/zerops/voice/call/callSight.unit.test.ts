import { describe, expect, it } from "vite-plus/test";

import {
  answerForPicture,
  askWindow,
  giveSound,
  readSightSwitch,
  seeingSession,
} from "./callSight";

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

  // witness: apps/web/src/zerops/voice/call/callSight.ts | width: { max: LONGEST_SIDE }, →
  it("VCH-BOUND: A window is asked for no larger than an H.264 encoder takes", async () => {
    let asked: DisplayMediaStreamOptions | undefined;
    Object.assign(navigator, {
      mediaDevices: {
        getDisplayMedia: async (options: DisplayMediaStreamOptions) => {
          asked = options;
          return { getVideoTracks: () => [{ contentHint: "" }] };
        },
      },
    });
    await askWindow();
    expect(asked?.video).toMatchObject({ width: { max: 1920 }, height: { max: 1920 } });
  });

  // witness: apps/web/src/zerops/voice/call/callSight.ts | gmu)].reduce( → gmu)].slice(9).reduce(
  it("VCH-QUICK: OpenAI's answer is applied with a faster start for H.264 alone", () => {
    const answer = [
      "a=rtpmap:111 opus/48000/2",
      "a=fmtp:111 minptime=10",
      "a=rtpmap:102 H264/90000",
      "a=fmtp:102 packetization-mode=1;profile-level-id=42e01f",
      "",
    ].join("\r\n");
    expect(answerForPicture(answer)).toBe(
      answer.replace("42e01f", "42e01f;x-google-start-bitrate=2000"),
    );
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
