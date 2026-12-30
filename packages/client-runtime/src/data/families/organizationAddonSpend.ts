// @effect-diagnostics globalDate:off -- the read's window is built from the wall clock when the sampled read runs.
/**
 * What the organization's project add-ons charged since the first of last month in the viewer's
 * time zone, or since the 30 days began where that is earlier, as on 1 March (`POST /transaction-debit/search` of the debits whose metric is a project's core or its
 * IPv4): charges billing's spend reads leave out (measured 2026-12-11: a $10 core charge was in no
 * day bucket and in no month figure) and Zerops' GUI lists apart. Each charge counts net of its
 * refund: a refunded debit carries its refund (one organization's $230 of November core charges were refunded
 * within hours, $0.32 net). Read with the spend's clock and cadence, and again when the balance
 * moves. A viewer billing refuses holds no figure: unknown, never zero.
 *
 * @module data/families/organizationAddonSpend
 */
import { hostTimeZone } from "@t3tools/shared/dateWords";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import { balanceMoved } from "./clientStatus.ts";
import type { ScopeKey } from "../model.ts";
import { monthWindow } from "./organizationMonthSpend.ts";
import { dayIn, SPEND_FRESH_MS, spendWindow, type SpendDay } from "./projectSpend.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

/** One add-on charge, net of its refund, on the day it was charged in the viewer's time zone. */
interface AddonCharge {
  readonly day: SpendDay;
  readonly usd: number;
}

export interface OrganizationAddonSpendValue {
  readonly charges: ReadonlyArray<AddonCharge>;
  /** Whether the answer held every charge it counted: a partial answer is unknown, never free. */
  readonly complete: boolean;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly organizationAddonSpend: OrganizationAddonSpendValue;
  }
}

/** The metrics billing charges a project's add-ons under (read 2026-12-11). */
const ADDON_METRICS = ["PROJECT_CORE", "PROJECT_IPV4"];
/** More than two months of an organization's add-on charges (one measured had 24 since November 1). */
const ADDON_LIMIT = 1000;

const Debit = Schema.Struct({
  totalPrice: Schema.Finite,
  chargedDate: Schema.NullOr(Schema.String),
  cancelledDate: Schema.optionalKey(Schema.NullOr(Schema.String)),
  refundedTransaction: Schema.optionalKey(Schema.NullOr(Schema.Struct({ amount: Schema.Finite }))),
});
const Answer = Schema.Struct({
  items: Schema.Array(Schema.Unknown),
  totalHits: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
});
const decodeAnswer = Schema.decodeUnknownOption(Answer);
const decodeDebit = Schema.decodeUnknownOption(Debit);

const viewerZone = hostTimeZone;

/** The answer as the Billing page needs it: each charge that stands, net of its refund, by day. */
export function decodeAddonSpend(
  answer: unknown,
  timeZone: string = viewerZone(),
): OrganizationAddonSpendValue | null {
  return Option.match(decodeAnswer(answer), {
    onNone: () => null,
    onSome: ({ items, totalHits }) => {
      const charges: Array<AddonCharge> = [];
      let read = 0;
      for (const raw of items) {
        const debit = Option.getOrNull(decodeDebit(raw));
        if (debit === null) continue;
        read += 1;
        const at = debit.chargedDate === null ? Number.NaN : Date.parse(debit.chargedDate);
        // A charge not made, or called off, took nothing from the balance.
        if (Number.isNaN(at) || debit.cancelledDate != null) continue;
        charges.push({
          day: dayIn(at, timeZone),
          usd: debit.totalPrice - (debit.refundedTransaction?.amount ?? 0),
        });
      }
      return {
        charges,
        complete: read === items.length && (totalHits == null || totalHits <= items.length),
      };
    },
  });
}

/** The first instant any period of Spending counts: last month's, or the rolling 30 days'. */
export function addonsFrom(now: number, timeZone: string): string {
  const [month, days] = [monthWindow(now, timeZone).from, spendWindow(now, timeZone).from];
  return days < month ? days : month;
}

export const organizationAddonSpendFamily: FamilySpec<"organizationAddonSpend"> = {
  family: "organizationAddonSpend",
  authority: "zerops",
  scope: { source: "zerops", suffix: "addon-spend", leaving: "removed", demand: "detail" },
  sampled: {
    path: () => "/transaction-debit/search",
    search: ({ orgId }) => ({
      search: [
        { name: "clientId", operator: "eq", value: orgId },
        { name: "metricId", operator: "in", value: ADDON_METRICS },
        { name: "chargedDate", operator: "gte", value: addonsFrom(Date.now(), viewerZone()) },
      ],
      limit: ADDON_LIMIT,
    }),
    decode: (answer) => decodeAddonSpend(answer),
    freshMs: SPEND_FRESH_MS,
    // An add-on charge moves the balance: Zerops' word that it moved reads the charges again.
    refreshOn: ({ orgId }, row) => balanceMoved(orgId, row),
  },
};

/** The organization's add-on charges, demanded with the organization's id as its owner. */
export const organizationAddonSpendScope = (orgId: string): ScopeKey =>
  scopeOf(organizationAddonSpendFamily, orgId, orgId);
