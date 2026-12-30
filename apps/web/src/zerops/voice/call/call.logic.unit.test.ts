import { describe, expect, it } from "vite-plus/test";

import { type Call, callAfter, lineAtBox, NEW_CALL, voiceCallLine } from "./call.logic";

describe("The line over the box", () => {
  // witness: apps/web/src/zerops/voice/call/call.logic.ts | === null ? call.sight : "ready" → === null ? call.sight : call.sight
  it("VCH-REFUSEDREAD: How to allow a screen stands until the person has spoken again, then the Mate's words do", () => {
    const refused = callAfter({ ...NEW_CALL, link: "live" }, { kind: "sight", now: "refused" });
    expect(JSON.stringify(voiceCallLine(refused, { mateName: "Mate" }))).toContain(
      "Allow screen recording",
    );
    // They spoke as it came: only what they say after it lets it go.
    expect(callAfter(refused, { kind: "you-spoke" }).sight).toBe("refused");
    const spoken = [
      { kind: "you-speak" },
      { kind: "you-spoke" },
      { kind: "mate-says", id: "a", words: ["Dobře."] },
      { kind: "mate-said", cut: false },
    ] as const;
    expect(voiceCallLine(spoken.reduce(callAfter, refused), { mateName: "Mate" })?.kind).toBe(
      "words",
    );
  });

  // witness: apps/web/src/zerops/voice/call/call.logic.ts | (call.said === null || call.said.quiet) → call.said === null
  it("VCH-NOANSWER: That no window came stands until the browser answers, and gives way only while the Mate speaks", () => {
    const text = (call: Call) => JSON.stringify(voiceCallLine(call, { mateName: "Mate" }));
    const after = (from: Call, ...changes: ReadonlyArray<Parameters<typeof callAfter>[1]>) =>
      changes.reduce(callAfter, from);
    const asking = after({ ...NEW_CALL, link: "live" }, { kind: "sight", now: "asking" });
    expect(text(asking)).toContain("waiting for the window");
    const unanswered = after(asking, { kind: "sight", now: "unanswered" }, { kind: "you-speak" });
    expect(text(unanswered)).toContain("Quit and reopen");
    const speaks = after(unanswered, { kind: "mate-says", id: "a", words: ["Nevidím."] });
    expect(text(speaks)).toContain("Nevidím.");
    const said = after(speaks, { kind: "mate-said", cut: false }, { kind: "said-quiet", id: "a" });
    expect(text(said)).toContain("Quit and reopen");
    expect(voiceCallLine(said, { mateName: "Mate" })?.kind).toBe("line");
  });

  // witness: apps/web/src/zerops/voice/call/call.logic.ts | status: shareWarning → status: ""
  it("VCH-SHARESTATUS: Spoken replies keep the unanswered Share warning in the live status so a screen reader need not repeat it", () => {
    const who = { mateName: "Voice" };
    const waiting = callAfter({ ...NEW_CALL, link: "live" }, { kind: "sight", now: "unanswered" });
    const warning = voiceCallLine(waiting, who);
    if (warning?.kind !== "line") throw new Error("Missing Share warning");
    const speaking = callAfter(waiting, { kind: "mate-says", id: "a", words: ["Yes."] });
    const spoken = callAfter(speaking, { kind: "mate-said", cut: false });
    const answered = callAfter(spoken, { kind: "sight", now: "opening" });
    for (const [call, status] of [
      [speaking, warning.words.text],
      [spoken, warning.words.text],
      [answered, ""],
    ] as const) {
      expect(voiceCallLine(call, who)).toMatchObject({ kind: "words", status });
    }
  });

  // witness: apps/web/src/zerops/voice/call/call.logic.ts | said: quietSaid(call.said), → said: call.said,
  it("VCH-SHARERETURN: If the line drops mid-sentence, the Share instructions return as soon as the call reconnects", () => {
    const changes = [
      { kind: "connected" },
      { kind: "sight", now: "unanswered" },
      { kind: "mate-says", id: "a", words: ["Still", "waiting"] },
      { kind: "dropped" },
      { kind: "connected" },
    ] as const;
    const reconnected = changes.reduce(callAfter, NEW_CALL);
    expect(voiceCallLine(reconnected, { mateName: "Voice" })).toMatchObject({
      words: { text: expect.stringContaining("Quit and reopen") },
      veiled: true,
    });
  });

  // witness: apps/web/src/zerops/voice/call/call.logic.ts | veiled(`${muted} ${unanswered}`) → line(muted)
  it("VCH-SHAREMUTED: If you speak while muted, the mute warning keeps the Share instructions until the browser answers", () => {
    const muted = callAfter({ ...NEW_CALL, link: "live" }, { kind: "mute", muted: true });
    const waiting = callAfter(muted, { kind: "sight", now: "unanswered" });
    const talking = callAfter(waiting, { kind: "you-speak" });
    const answered = callAfter(talking, { kind: "sight", now: "opening" });
    for (const [call, expected] of [
      [talking, /You’re muted.*Quit and reopen/],
      [answered, /^You’re muted\.$/],
    ] as const) {
      expect(voiceCallLine(call, { mateName: "Voice" })).toMatchObject({
        words: { text: expect.stringMatching(expected) },
      });
    }
  });

  // witness: apps/web/src/zerops/voice/call/call.logic.ts | return onItsKey && troubled ? "standing" : "call"; → return "call";
  it("VCH-ONELINE: A call that ended on its key says so by itself until HQ says it too, then the standing line alone does", () => {
    const ended = { link: "ended", ending: "spent-credit" } as const;
    expect(lineAtBox(ended, false)).toBe("call");
    expect(lineAtBox(ended, true)).toBe("standing");
  });

  // witness: apps/web/src/zerops/voice/call/call.logic.ts | return onItsKey && troubled ? → return troubled ?
  it("VCH-ITSOWN: A call that runs, or ended on something else, keeps its own line, whatever the key is in", () => {
    expect(lineAtBox({ link: "live", ending: null }, true)).toBe("call");
    expect(lineAtBox({ link: "ended", ending: "not-restored" }, true)).toBe("call");
    expect(lineAtBox(null, true)).toBe("standing");
  });
});
