import { expect, it } from "@effect/vitest";
import { SessionSubject, ZeropsUserId, zeropsSubjectOf } from "@t3tools/contracts";

import { BY_SERVER, type LoginAct, loginActRefusal } from "../loginActs.ts";

const ada = ZeropsUserId.make("u-ada");
const bob = ZeropsUserId.make("u-bob");
const signedByAdaStartedByBob = { signer: ada, starter: bob };

/** Whether `act` is refused, and with which words, to `asker` on a login holding `holders`. */
const refused = (
  act: LoginAct,
  holders: Parameters<typeof loginActRefusal>[1],
  asker: Parameters<typeof loginActRefusal>[2],
) => loginActRefusal(act, holders, asker)?.detail;

// witness: apps/server/src/zerops/loginActs.ts | cancel: { holder: "starter", → cancel: { holder: "signer",
it("ZS-LOGIN-ACTS: only the login's signer checks, signs out or removes it, and only the member who started its running sign-in cancels it or enters its code; a login naming nobody is every member's, a session that is no Zerops person is refused where someone is named, and the server itself is never refused; breaks: a member cancels or answers the sign-in another member started on a login they signed in", () => {
  const signerActs: ReadonlyArray<[LoginAct, string]> = [
    ["check", "Only the member who signed this login in can check or register it again."],
    ["sign-out", "Only the member who signed this login in can sign it out."],
    ["remove", "Only the member who signed this login in can remove it."],
  ];
  const starterActs: ReadonlyArray<[LoginAct, string]> = [
    ["cancel", "Only the member who started this sign-in can cancel it."],
    ["enter-code", "Only the member who started this sign-in can enter its code."],
  ];
  for (const [act, detail] of signerActs) {
    expect(refused(act, signedByAdaStartedByBob, zeropsSubjectOf(ada))).toBeUndefined();
    expect(refused(act, signedByAdaStartedByBob, zeropsSubjectOf(bob))).toBe(detail);
  }
  for (const [act, detail] of starterActs) {
    expect(refused(act, signedByAdaStartedByBob, zeropsSubjectOf(bob))).toBeUndefined();
    expect(refused(act, signedByAdaStartedByBob, zeropsSubjectOf(ada))).toBe(detail);
  }
  for (const [act, detail] of [...signerActs, ...starterActs]) {
    expect(refused(act, {}, zeropsSubjectOf(bob))).toBeUndefined();
    expect(refused(act, signedByAdaStartedByBob, BY_SERVER)).toBeUndefined();
    expect(refused(act, { signer: ada, starter: ada }, SessionSubject.make("local-owner"))).toBe(
      detail,
    );
  }
  expect(loginActRefusal("remove", { signer: ada }, zeropsSubjectOf(bob))?.reason).toBe(
    "invalid-login",
  );
});
