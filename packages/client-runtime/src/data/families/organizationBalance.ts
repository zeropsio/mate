/**
 * An organization's balance as Zerops' billing answers it (`GET /billing/client/{id}/status`):
 * its topped-up `credit` and `promoCredit`, which Zerops spends alike, its automatic top-up, and
 * its status. The organization's one answer, keyed by it: the `client-status` rows the Zerops
 * GUI lists are more than one per organization (`clientStatus`), and only say when to read this
 * again — a charge, a top-up, a promo code — and the attempt that registers them again reads it
 * again too, for what was pushed while no socket was registered. Never on a cadence. A member
 * Zerops shows no finances to is refused it (`403 insufficientPermissions`), and sees no figure.
 * Measured 2026-12-11: `{credit, promoCredit, autoTopUp, clientInfo: {id, status, …}}`, amounts
 * as numbers, `credit` below zero where spent past it, `autoTopUp`'s amounts as decimal strings.
 *
 * @module data/families/organizationBalance
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { PublicRead, ScopeKey } from "../model.ts";
import type { ProjectionReads } from "../store.ts";
import { balanceMoved } from "./clientStatus.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

/** Below `threshold`, Zerops charges `amount`, at most `monthlyLimit` a calendar month (UTC). */
export interface AutoTopUp {
  readonly threshold: number;
  readonly amount: number;
  readonly monthlyLimit: number;
}

export interface OrganizationBalanceValue {
  /** Credit the organization topped up; below zero once spent past it. */
  readonly credit: number;
  /** Credit Zerops granted it: Zerops spends it like topped-up credit. */
  readonly promoCredit: number;
  /** `null`: no automatic top-up is set. */
  readonly autoTopUp: AutoTopUp | null;
  /** The organization's status as billing says it, e.g. `ACTIVE`; `null` where unstated. */
  readonly status: string | null;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly organizationBalance: OrganizationBalanceValue;
  }
}

const Decimal = Schema.Union([Schema.String, Schema.Finite]);
const Answer = Schema.Struct({
  credit: Schema.Finite,
  promoCredit: Schema.Finite,
  autoTopUp: Schema.optionalKey(
    Schema.NullOr(
      Schema.Struct({ threshold: Decimal, amount: Decimal, calendarMonthlyLimit: Decimal }),
    ),
  ),
  clientInfo: Schema.optionalKey(
    Schema.NullOr(Schema.Struct({ status: Schema.optionalKey(Schema.NullOr(Schema.String)) })),
  ),
});
const decodeAnswer = Schema.decodeUnknownOption(Answer);

const amountOf = (value: string | number): number | null => {
  const amount = typeof value === "number" ? value : Number(value);
  return Number.isFinite(amount) ? amount : null;
};

function readAutoTopUp(
  value:
    | {
        readonly threshold: string | number;
        readonly amount: string | number;
        readonly calendarMonthlyLimit: string | number;
      }
    | null
    | undefined,
): AutoTopUp | null {
  if (value == null) return null;
  const threshold = amountOf(value.threshold);
  const amount = amountOf(value.amount);
  const monthlyLimit = amountOf(value.calendarMonthlyLimit);
  return threshold === null || amount === null || monthlyLimit === null
    ? null
    : { threshold, amount, monthlyLimit };
}

export const organizationBalanceFamily: FamilySpec<"organizationBalance"> = {
  family: "organizationBalance",
  authority: "zerops",
  scope: { source: "zerops", suffix: "balance", leaving: "removed", demand: "detail" },
  sampled: {
    path: ({ ownerId }) => `/billing/client/${encodeURIComponent(ownerId)}/status`,
    decode: (answer) =>
      Option.match(decodeAnswer(answer), {
        onNone: () => null,
        onSome: ({ credit, promoCredit, autoTopUp, clientInfo }) => ({
          credit,
          promoCredit,
          autoTopUp: readAutoTopUp(autoTopUp),
          status: clientInfo?.status ?? null,
        }),
      }),
    freshMs: null,
    refreshOn: ({ orgId }, row) => balanceMoved(orgId, row),
  },
};

export const balanceScope = (orgId: string): ScopeKey =>
  scopeOf(organizationBalanceFamily, orgId, orgId);

/** The organization's balance: unknown until billing answered it. */
export function balanceOf(
  read: ProjectionReads,
  orgId: string,
): PublicRead<OrganizationBalanceValue> {
  return read.fact("organizationBalance", orgId);
}
