// @effect-diagnostics globalDate:off -- the read's window is built from the wall clock when the sampled read runs.
/**
 * What the organization cost this calendar month and last, each project apart, as billing answers
 * it (`POST /transaction-debit/group-by-search` grouped by project, by calendar month in the
 * viewer's time zone): the Billing page's months, cut on the same clock as its daily bars, so a
 * month and the days in it agree to the cent (measured 2026-12-11: the months' buckets equal the
 * sums of the day buckets inside them). By month, two months of an organization's projects are
 * 0.4 MB in 0.6 s, where the same months by day are 8.6 MB in 3-5 s. Cost moves by the hour: a new
 * demand reads it again only once the last read is an hour old. A viewer billing refuses holds no
 * figure: unknown, never zero.
 *
 * @module data/families/organizationMonthSpend
 */
import type { ScopeKey } from "../model.ts";
import {
  addDays,
  dayIn,
  decodeProjectSpend,
  midnightIn,
  spendMonthStart,
  spendSource,
  type SpendDay,
  type SpendWindow,
} from "./projectSpend.ts";
import { scopeOf, type FamilySpec } from "./spec.ts";

export interface OrganizationMonthSpendValue {
  /** The month the read was made in, by its first day in the read's time zone. */
  readonly month: SpendDay;
  /** Each project's cost by month (its first day), in dollars; a month with no row cost nothing. */
  readonly byProject: Readonly<Record<string, Readonly<Record<SpendDay, number>>>>;
  /** What cost something outside any project, by month. */
  readonly outsideProjects: Readonly<Record<SpendDay, number>>;
  /** Each project's name as billing wrote it, by its id. */
  readonly names: Readonly<Record<string, string>>;
  /** Whether the answer held every row it counted: a partial answer is unknown, never free. */
  readonly complete: boolean;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly organizationMonthSpend: OrganizationMonthSpendValue;
  }
}

/** The month before a month, by first days. */
export const monthBefore = (month: SpendDay): SpendDay => spendMonthStart(addDays(month, -1));

/** Last month and this one, from the first of last month to the first of next, midnight each. */
export function monthWindow(now: number, timeZone: string): SpendWindow {
  const month = spendMonthStart(dayIn(now, timeZone));
  // The first of a month and 31 days fall in the next month, whatever this one's length.
  const next = spendMonthStart(addDays(month, 31));
  return {
    from: new Date(midnightIn(monthBefore(month), timeZone)).toISOString(),
    till: new Date(midnightIn(next, timeZone)).toISOString(),
  };
}

function decodeMonths(answer: unknown): OrganizationMonthSpendValue | null {
  const spend = decodeProjectSpend(answer);
  return spend === null
    ? null
    : {
        month: spendMonthStart(spend.lastDay),
        byProject: spend.byProject,
        outsideProjects: spend.outsideProjects,
        names: spend.names,
        complete: spend.complete,
      };
}

export const organizationMonthSpendFamily: FamilySpec<"organizationMonthSpend"> = {
  family: "organizationMonthSpend",
  authority: "zerops",
  scope: { source: "zerops", suffix: "month-spend", leaving: "removed", demand: "detail" },
  sampled: spendSource({
    subscriptionName: "month-spend",
    timeGroupBy: "1M",
    window: monthWindow,
    decode: decodeMonths,
  }),
};

/** The organization's months, demanded with the organization's id as its owner. */
export const organizationMonthSpendScope = (orgId: string): ScopeKey =>
  scopeOf(organizationMonthSpendFamily, orgId, orgId);
