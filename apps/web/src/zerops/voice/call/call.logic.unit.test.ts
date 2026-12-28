import { describe, expect, it } from "vite-plus/test";

import { callAfter, lineAtBox, NEW_CALL, voiceCallLine } from "./call.logic";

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
