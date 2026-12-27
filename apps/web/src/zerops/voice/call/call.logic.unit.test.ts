import { describe, expect, it } from "vite-plus/test";

import { lineAtBox } from "./call.logic";

describe("The line over the box", () => {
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
