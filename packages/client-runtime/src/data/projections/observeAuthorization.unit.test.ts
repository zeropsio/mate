import { expect, it } from "vite-plus/test";
import type { ObserveCredentialRead } from "./observeCredential.ts";
import { authorizesObserveByItself } from "./observeAuthorization.ts";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { ObserveCredential } from "../../zerops/hq/observeCredential.ts";
const NONE = { authorized: false, userId: null, expiresAt: null };
const AUTH = { authorized: true, userId: "person", expiresAt: "2026-11-28T10:00:00Z" };
const known = (value: ObserveCredential, stale = false) =>
  ({ state: "known", value, stale }) satisfies ObserveCredentialRead["metadata"];
// witness: packages/client-runtime/src/data/projections/observeAuthorization.ts | !metadata.stale → metadata.stale
it("PJ65: A Mate's own person opening it authorizes observation by itself only when the Mate is read as not authorized: never when already authorized, from a last known state, or before the authorization is read", () => {
  expect(authorizesObserveByItself({ mine: true, metadata: known(NONE), asked: false })).toBe(true);
  expect(authorizesObserveByItself({ mine: true, metadata: known(AUTH), asked: false })).toBe(
    false,
  );
  expect(authorizesObserveByItself({ mine: true, metadata: known(NONE, true), asked: false })).toBe(
    false,
  );
  expect(
    authorizesObserveByItself({ mine: true, metadata: { state: "reading" }, asked: false }),
  ).toBe(false);
});

// HQ's observe-credential answers after a hand-over (mate-hq spec/observe.md, its test O-STOPPED).
const STOPPED = { authorized: false, userId: null, expiresAt: null, stopped: "owner_changed" };
// witness: packages/client-runtime/src/data/projections/observeAuthorization.ts |     metadata.value.stopped === undefined && →     true &&
it("PJ-OBSERVE-STOPPED-ASKS: Observe HQ stopped when the Mate changed owner is never started again by the new owner's opening it, only by a press; breaks: the owner never learns Observe stopped", () => {
  expect(
    authorizesObserveByItself({
      mine: true,
      metadata: known(Schema.decodeUnknownSync(ObserveCredential)(STOPPED)),
      asked: false,
    }),
  ).toBe(false);
});
// witness: packages/client-runtime/src/zerops/hq/observeCredential.ts | export const ObserveStopped = openLiterals(["owner_changed"]); → export const ObserveStopped = Schema.Literals(["owner_changed"]);
it("PJ-OBSERVE-STOPPED-OPEN: Observe metadata reads why HQ stopped it, absent while not stopped, and a reason this client does not know keeps the record as an unknown word; breaks: a new HQ reason fails the whole Observe read", () => {
  const decode = Schema.decodeUnknownSync(ObserveCredential);
  expect(decode(STOPPED).stopped).toBe("owner_changed");
  expect(decode(NONE).stopped).toBeUndefined();
  expect(
    Schema.decodeUnknownOption(ObserveCredential)({ ...STOPPED, stopped: "org_left" }),
  ).toEqual(Option.some({ ...NONE, stopped: { unknown: "org_left" } }));
});
