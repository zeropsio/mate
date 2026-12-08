// @effect-diagnostics globalDate:off -- the read's window is built from the wall clock when the sampled read runs.
/**
 * What each service of one place (a Zerops project) cost over the last 30 days, as billing answers
 * it (`POST /transaction-debit/group-by-search`, grouped by service, by the day in the viewer's time
 * zone, filtered to the project). One read per place, only while a screen demands it; cost moves by
 * the hour, so it is read again only once the last read is `SPEND_FRESH_MS` old. Billing names no
 * service reliably (its `stackName` may be empty): names come from the service owner. A refused or
 * failed read holds no figure, and a partial one says so: unknown, never zero.
 *
 * Not `organizationCost`'s `stack[]`: it read $0 for services created this month.
 *
 * @module data/families/placeSpend
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { addDays, lastDayOf, SPEND_DAYS, SPEND_FRESH_MS, spendWindow } from "./projectSpend.ts";
import type { SpendDay } from "./projectSpend.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

export interface PlaceSpendValue {
  /** The window's first and last day (today, when it was read), in the read's time zone. */
  readonly firstDay: SpendDay;
  readonly lastDay: SpendDay;
  /** Each service's cost over the window, in dollars, by its id; a service with no row cost nothing. */
  readonly byService: Readonly<Record<string, number>>;
  /** What the place cost outside any service (a row with no service), in dollars. */
  readonly outsideServices: number;
  /** Whether the answer held every row it counted (`totalHits`): a partial one is unknown. */
  readonly complete: boolean;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly placeSpend: PlaceSpendValue;
  }
}

const DAY = /^\d{4}-\d{2}-\d{2}/u;

const Item = Schema.Struct({
  stackId: Schema.NullOr(Schema.String),
  sumTotalPrice: Schema.Finite,
});
const Answer = Schema.Struct({
  items: Schema.Array(Schema.Unknown),
  totalHits: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
  from: Schema.String.check(Schema.isPattern(DAY)),
  till: Schema.String.check(Schema.isPattern(DAY)),
});
const decodeAnswer = Schema.decodeUnknownOption(Answer);
const decodeItem = Schema.decodeUnknownOption(Item);

function decodePlaceSpend(answer: unknown): PlaceSpendValue | null {
  return Option.match(decodeAnswer(answer), {
    onNone: () => null,
    onSome: (listing) => {
      const byService: Record<string, number> = {};
      let outsideServices = 0;
      let read = 0;
      for (const raw of listing.items) {
        const item = Option.getOrNull(decodeItem(raw));
        if (item === null) continue;
        read += 1;
        if (item.stackId === null || item.stackId === "") outsideServices += item.sumTotalPrice;
        else byService[item.stackId] = (byService[item.stackId] ?? 0) + item.sumTotalPrice;
      }
      return {
        firstDay: listing.from.slice(0, 10),
        lastDay: lastDayOf(listing.till),
        byService,
        outsideServices,
        complete:
          read === listing.items.length &&
          (listing.totalHits == null || listing.totalHits <= listing.items.length),
      };
    },
  });
}

/** The search: one place's spend over the last 30 days, by service and day. */
export function placeSpendSearch(orgId: string, projectId: string, now: number, timeZone: string) {
  return {
    search: [
      { name: "clientId", operator: "eq", value: orgId },
      { name: "projectId", operator: "eq", value: projectId },
    ],
    receiverId: orgId,
    subscriptionName: "place-spend",
    groupBy: "stackId",
    timeGroupBy: "1d",
    timeZone,
    ...spendWindow(now, timeZone, (today) => addDays(today, 1 - SPEND_DAYS)),
  };
}

export const placeSpendFamily: FamilySpec<"placeSpend"> = {
  family: "placeSpend",
  authority: "zerops",
  scope: { source: "zerops", suffix: "place-spend", leaving: "removed", demand: "detail" },
  sampled: {
    path: () => "/transaction-debit/group-by-search",
    search: ({ orgId, ownerId }) =>
      placeSpendSearch(
        orgId,
        ownerId,
        Date.now(),
        new Intl.DateTimeFormat().resolvedOptions().timeZone,
      ),
    decode: decodePlaceSpend,
    freshMs: SPEND_FRESH_MS,
  },
};

/** One place's spend, demanded with its Zerops project's id as its owner. */
export const placeSpendScope = (orgId: string, projectId: string): ScopeKey =>
  scopeOf(placeSpendFamily, orgId, projectId);
