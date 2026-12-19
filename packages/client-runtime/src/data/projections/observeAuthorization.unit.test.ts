import { expect, it } from "vite-plus/test";
import type { ObserveCredentialRead } from "./observeCredential.ts";
import { authorizesObserveByItself, observeMissing } from "./observeAuthorization.ts";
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
// witness: packages/client-runtime/src/data/projections/observeAuthorization.ts |   return { ownerChanged: metadata.value.stopped === "owner_changed" }; →   return { ownerChanged: metadata.value.stopped !== undefined };
it("PJ-OBSERVE-MISSING: A Mate's page says its access to Stage and Production is missing only to a viewer who operates it while it reads not authorized, and names an owner change only where HQ gave that reason; breaks: the line stands on every Mate's page while all is well, or blames an owner change for an end HQ gave another reason for", () => {
  const decode = Schema.decodeUnknownSync(ObserveCredential);
  const table = [
    [true, known(NONE), { ownerChanged: false }],
    [true, known(decode(STOPPED)), { ownerChanged: true }],
    [true, known(decode({ ...STOPPED, stopped: "org_left" })), { ownerChanged: false }],
    [true, known(AUTH), undefined],
    [false, known(NONE), undefined],
    [true, { state: "reading" }, undefined],
  ] as const;
  for (const [operates, metadata, missing] of table)
    expect(observeMissing({ operates, metadata })).toEqual(missing);
});
