import { Option } from "effect";
import { expect, it } from "vite-plus/test";
import { engineProtocolEvidence, type PreparedConnection } from "./model.ts";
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

// witness: packages/client-runtime/src/connection/model.ts | ...(sendInto === true ? { sendInto } : {}), → ...(sendInto === true ? {} : {}),
it("CN-ENGINECAN: An open connection says what its Mate's engine can do, and nothing an older Mate did not say; breaks: a message goes to a new Mate by the old way of two ids", () => {
  const says = (capabilities: object) =>
    engineProtocolEvidence({ capabilities } as Parameters<typeof engineProtocolEvidence>[0]);
  expect(
    says({ mateEngine: { protocol: 1 }, sendInto: true, settle: true, crewPressIds: true }),
  ).toEqual({
    mateEngine: 1,
    sendInto: true,
    settle: true,
    crewPressIds: true,
  });
  expect(says({ mateEngine: { protocol: 1 }, sendInto: false })).toEqual({ mateEngine: 1 });
});
