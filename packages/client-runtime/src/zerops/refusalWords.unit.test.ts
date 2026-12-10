import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";
import { recordedValue } from "../data/__fixtures__/recorded.ts";
import { knownRefusalWords } from "./hq/refusals.ts";
import unworded from "./refusalWords.unworded.json" with { type: "json" };

const Refusals = Schema.Struct({
  refusals: Schema.Record(Schema.String, Schema.Array(Schema.String)),
});

// witness: packages/client-runtime/src/zerops/hq/refusals.ts | mate_not_found: "HQ has no such Mate.", → mate_missing: "HQ has no such Mate.",
it("ZV+1: Every code and reason the pinned HQ refuses with (mate-hq's recorded refusals) has words, save the pairs refusalWords.unworded.json still holds, and that list holds no pair that has words or that HQ no longer sends; breaks: a reason HQ added reaches a person as a bare code", () => {
  const pinned = Schema.decodeUnknownSync(Refusals)(recordedValue("refusals", "mate-hq/refusals"));
  const unsaid: Record<string, Array<string>> = {};
  for (const [code, reasons] of Object.entries(pinned.refusals)) {
    const none = reasons.filter(
      (reason) =>
        knownRefusalWords({ code, reason: reason === "" ? undefined : reason }) === undefined,
    );
    if (none.length > 0) unsaid[code] = none;
  }
  expect(unsaid).toEqual(unworded);
});
