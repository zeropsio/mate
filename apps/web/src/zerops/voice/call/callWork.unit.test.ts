import { describe, expect, it } from "vite-plus/test";

import { toldResult } from "./callWork";

describe("what a call may be told of a result", () => {
  // witness: apps/web/src/zerops/voice/call/callWork.ts | [...whole.matchAll(ASKED)].at(-1)?.index → undefined as number | undefined
  it("VCH-ASKSAFTERCUT: What its person has to do is told even past the cut", () => {
    const told = toldResult(
      `Hotovo. ${"Dlouhý popis. ".repeat(200)}\n\n> [!IMPORTANT]\n> Doplň klíč.`,
    );
    expect(told).toMatch(/^Hotovo\./u);
    expect(told).toMatch(/Doplň klíč\.$/u);
    expect(told.length).toBeLessThan(2100);
  });
});
