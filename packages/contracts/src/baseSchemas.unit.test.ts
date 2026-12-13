import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { expect, it } from "vite-plus/test";

import { ForwardCompatibleRecord } from "./baseSchemas.ts";
import { ZeropsLease } from "./zerops.ts";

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

const decodeLease = Schema.decodeUnknownSync(ZeropsLease);
const encodeLeaseJson = Schema.encodeUnknownSync(Schema.toCodecJson(ZeropsLease));

// witness: packages/contracts/src/baseSchemas.ts | : Option.none(), → : Option.some(undefined),
it("CT-DROPKEY: A lease field this build cannot read, as a newer zcp may send `start` or `activity`, decodes as no key at all, so the lease still encodes to JSON for the browser; breaks: one unreadable field fails every push of the Mate's copies", () => {
  const lease = decodeLease({
    alias: "app1",
    pool: "pool",
    state: "held",
    start: { without: "all" },
    activity: { readAt: 5 },
  });
  expect(lease).toStrictEqual({ alias: "app1", pool: "pool", state: "held" });
  expect(encodeLeaseJson(lease)).toStrictEqual({
    alias: "app1",
    pool: "pool",
    state: "held",
  });
});
