import { VoiceLimit } from "@t3tools/contracts";
import { expect, it } from "vite-plus/test";

import { endingOf, mayPass } from "./callEngine";

// witness: apps/web/src/zerops/voice/call/callEngine.ts | refusal === "no-credit" && limit !== undefined ? → false ?
it("VCH-NOCALLBACK: A dropped call is called again while OpenAI is busy, and ends on the limit it names instead of calling into it", () => {
  expect(mayPass(endingOf({ refusal: "too-busy" }))).toBe(true);
  expect(mayPass(endingOf({ refusal: "no-credit" }))).toBe(false);
  for (const limit of VoiceLimit.literals) {
    const why = endingOf({ refusal: "no-credit", limit });
    expect(why).toBe(`spent-${limit}`);
    expect(mayPass(why)).toBe(false);
  }
});
