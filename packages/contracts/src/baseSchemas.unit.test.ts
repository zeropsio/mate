import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { ForwardCompatibleRecord } from "./baseSchemas.ts";

// witness: packages/contracts/src/baseSchemas.ts | entry.pipe(Schema.catchDecoding(() => Effect.succeedNone)) → entry
it("CT10: A saved map keeps each entry that decodes, even when another entry is unreadable", () => {
  const map = ForwardCompatibleRecord(Schema.Struct({ width: Schema.NumberFromString }));
  const decoded = Schema.decodeUnknownOption(map)({
    first: { width: "240" },
    stale: { width: 420 },
    last: { width: "80" },
  });
  expect(decoded).toEqual(Option.some({ first: { width: 240 }, last: { width: 80 } }));
});
