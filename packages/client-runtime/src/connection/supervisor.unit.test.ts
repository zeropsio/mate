import { Option } from "effect";
import { expect, it } from "vite-plus/test";
import type { PreparedConnection } from "./model.ts";
import { engineNamedBy } from "./supervisor.ts";

const ticketed = (mateEngine?: number) =>
  ({ ...(mateEngine === undefined ? {} : { mateEngine }) }) as PreparedConnection;

// witness: packages/client-runtime/src/connection/supervisor.ts | return "prepared" in progress && progress.prepared.mateEngine !== undefined → return "session" in progress && progress.prepared.mateEngine !== undefined
it("CN-TICKETENGINE: A Mate's ticket names its engine protocol before its socket opens", () => {
  expect(engineNamedBy({ stage: "opening", prepared: ticketed(1) })).toEqual(
    Option.some({ mateEngine: 1 }),
  );
  expect(engineNamedBy({ stage: "opening", prepared: ticketed() })).toEqual(Option.none());
  expect(engineNamedBy({ stage: "preparing" })).toEqual(Option.none());
});
