/**
 * Whether an organization is verified (`GET /client/{id}`, its `verifiedByTopUp` and
 * `verifiedManually`): Zerops lets an unverified organization hold 2 projects and refuses any after
 * them until a first top-up — or Zerops itself — verifies it (`creditForecast`): the free tier, which
 * that top-up unlocks into the paid tier (`freeTier`). Read while a create dialog, the Billing page
 * or a first run's menu is open, again once an hour old and at once when the balance moves (a top-up
 * is what verifies it), never on a 30-second cadence; a viewer Zerops refuses the record reads
 * nothing.
 *
 * @module data/families/organizationCredit
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { balanceMoved } from "./clientStatus.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

interface OrganizationCreditValue {
  /** A top-up or Zerops verified it: it may hold more than 2 projects. */
  readonly verified: boolean;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly organizationCredit: OrganizationCreditValue;
  }
}

const Answer = Schema.Struct({
  verifiedByTopUp: Schema.Boolean,
  verifiedManually: Schema.optionalKey(Schema.NullOr(Schema.Boolean)),
});
const decodeAnswer = Schema.decodeUnknownOption(Answer);

/** A verification moves with a top-up or Zerops' hand, not by the minute: an hour-old read stands. */
export const VERIFIED_FRESH_MS = 3_600_000;

export const organizationCreditFamily: FamilySpec<"organizationCredit"> = {
  family: "organizationCredit",
  authority: "zerops",
  scope: { source: "zerops", suffix: "credit", leaving: "removed", demand: "detail" },
  sampled: {
    path: ({ ownerId }) => `/client/${encodeURIComponent(ownerId)}`,
    decode: (answer) =>
      Option.match(decodeAnswer(answer), {
        onNone: () => null,
        onSome: ({ verifiedByTopUp, verifiedManually }) => ({
          verified: verifiedByTopUp || verifiedManually === true,
        }),
      }),
    freshMs: VERIFIED_FRESH_MS,
    // A top-up moves the balance: Zerops' word that it moved asks whether it verified too.
    refreshOn: ({ orgId }, row) => balanceMoved(orgId, row),
  },
};

export const creditScope = (orgId: string): ScopeKey =>
  scopeOf(organizationCreditFamily, orgId, orgId);
