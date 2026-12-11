// @effect-diagnostics globalDate:off -- calendar days of a time zone, and the read's window built when the sampled read runs, are wall-clock arithmetic.
/**
 * What a Zerops project cost, day by day over the last 30 days, as billing answers it
 * (`POST /transaction-debit/group-by-search`, by the day in the viewer's time zone). Its owner is
 * what the read covers: a Zerops project's id reads that project alone, grouped by service, so the
 * one read answers both the project's days and each service's share (a place in Settings, a Mate's
 * card); the organization's own id reads every project of it grouped by project, which only the
 * organization's Billing page shows (its daily total). Billing takes at most one id filter, `eq`
 * only (measured 2026-12-08), so a project page reads each of its Zerops projects on its own; one
 * organization-wide read grouped by service is no shortcut (KRLS 2026-12-10: 12.3 MB in 13.8 s,
 * against 0.1-0.3 s for one project's). Billing names no service reliably (its `stackName` may be
 * empty): names come from the service owner.
 * Cost moves by the hour, so a new demand reads it again only once the last read is an hour old,
 * and a screen holding it reads nothing more often than that. A viewer billing refuses holds no
 * figure: unknown, never zero.
 *
 * @module data/families/projectSpend
 */
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";

import type { ScopeKey } from "../model.ts";
import { balanceMoved } from "./clientStatus.ts";
import { scopeOf, type FamilySpec, type SampledSource } from "./spec.ts";

/** A calendar day, `YYYY-MM-DD`, in the time zone the read asked for. */
export type SpendDay = string;

export interface ProjectSpendValue {
  /** The window's last day (today, when it was read), in the read's time zone. */
  readonly lastDay: SpendDay;
  /** Each project's cost by day, in dollars; a day it has no row for cost nothing. */
  readonly byProject: Readonly<Record<string, Readonly<Record<SpendDay, number>>>>;
  /**
   * What cost something outside any project, by day: a resource of the organization's own, such
   * as an object storage (measured 2026-11-11: rows with a null `projectId`, cents a month).
   */
  readonly outsideProjects: Readonly<Record<SpendDay, number>>;
  /**
   * A project's own read: each service's cost over the window, in dollars, by its id; a service with
   * no row cost nothing. An organization's read, grouped by project, has none.
   */
  readonly byService: Readonly<Record<string, number>>;
  /** A project's own read: what it cost outside any service (a row with no service), in dollars. */
  readonly outsideServices: number;
  /**
   * Each project's name as billing wrote it, by its id: what names a project the person no longer
   * sees, or one deleted since, which still cost what it cost.
   */
  readonly names: Readonly<Record<string, string>>;
  /**
   * Whether the answer held every row it counted (`totalHits`): a project missing from a partial
   * answer is unknown, never free.
   */
  readonly complete: boolean;
}

declare module "../model.ts" {
  interface FamilyValues {
    readonly projectSpend: ProjectSpendValue;
  }
}

/** The rolling chart's window: 30 days, today the last of them. */
export const SPEND_DAYS = 30;
/** Cost moves by the hour: a read younger than this answers a new demand. */
export const SPEND_FRESH_MS = 3_600_000;

const DAY = /^\d{4}-\d{2}-\d{2}/u;
const DAY_MS = 86_400_000;

/** The calendar day an instant falls on in a time zone. */
export function dayIn(at: number, timeZone: string): SpendDay {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(at);
}

/** A day `count` days after (or before) another. */
export function addDays(day: SpendDay, count: number): SpendDay {
  return new Date(Date.parse(`${day}T00:00:00.000Z`) + count * DAY_MS).toISOString().slice(0, 10);
}

/** How far a time zone's clock runs ahead of UTC at an instant, in milliseconds. */
function offsetAt(at: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(at);
  const part = (type: string) => Number(parts.find((entry) => entry.type === type)?.value);
  const wall = Date.UTC(
    part("year"),
    part("month") - 1,
    part("day"),
    part("hour"),
    part("minute"),
    part("second"),
  );
  return wall - (at - (at % 1000));
}

/** The instant a day begins in a time zone (its midnight, across a daylight-saving change too). */
export function midnightIn(day: SpendDay, timeZone: string): number {
  const wall = Date.parse(`${day}T00:00:00.000Z`);
  const first = wall - offsetAt(wall, timeZone);
  return wall - offsetAt(first, timeZone);
}

export const spendMonthStart = (day: SpendDay): SpendDay => `${day.slice(0, 7)}-01`;

/** Billing answers today's partial bucket when the window reaches the start of tomorrow. */
function spendWindow(now: number, timeZone: string): SpendWindow {
  const today = dayIn(now, timeZone);
  return {
    from: new Date(midnightIn(addDays(today, 1 - SPEND_DAYS), timeZone)).toISOString(),
    till: new Date(midnightIn(addDays(today, 1), timeZone)).toISOString(),
  };
}

/** The window's last day: a `till` at midnight ends the day before it. */
const lastDayOf = (till: string): SpendDay =>
  /^\d{4}-\d{2}-\d{2}T00:00:00(?:\.0+)?(?:Z|[+-]\d{2}:\d{2})$/u.test(till)
    ? addDays(till.slice(0, 10), -1)
    : till.slice(0, 10);

const Item = Schema.Struct({
  projectId: Schema.NullOr(Schema.String),
  projectName: Schema.optionalKey(Schema.NullOr(Schema.String)),
  stackId: Schema.optionalKey(Schema.NullOr(Schema.String)),
  from: Schema.String.check(Schema.isPattern(DAY)),
  sumTotalPrice: Schema.Finite,
});
const Answer = Schema.Struct({
  items: Schema.Array(Schema.Unknown),
  groupBy: Schema.optionalKey(Schema.String),
  totalHits: Schema.optionalKey(Schema.NullOr(Schema.Finite)),
  from: Schema.String.check(Schema.isPattern(DAY)),
  till: Schema.String.check(Schema.isPattern(DAY)),
});
const decodeAnswer = Schema.decodeUnknownOption(Answer);
const decodeItem = Schema.decodeUnknownOption(Item);

/**
 * The answer as a screen needs it. A bucket's day is the date its `from` names as Zerops wrote it,
 * in the zone asked (`2026-09-18T00:00:00+02:00` is the 18th), never that instant's UTC date.
 */
export function decodeProjectSpend(answer: unknown): ProjectSpendValue | null {
  return Option.match(decodeAnswer(answer), {
    onNone: () => null,
    onSome: (listing) => {
      const byProject: Record<string, Record<SpendDay, number>> = {};
      const outsideProjects: Record<SpendDay, number> = {};
      const byService: Record<string, number> = {};
      const names: Record<string, string> = {};
      let outsideServices = 0;
      const byStack = listing.groupBy === "stackId";
      let read = 0;
      for (const raw of listing.items) {
        const item = Option.getOrNull(decodeItem(raw));
        if (item === null) continue;
        read += 1;
        const day = item.from.slice(0, 10);
        const days =
          item.projectId === null || item.projectId === ""
            ? outsideProjects
            : (byProject[item.projectId] ??= {});
        days[day] = (days[day] ?? 0) + item.sumTotalPrice;
        if (item.projectId !== null && item.projectId !== "" && item.projectName)
          names[item.projectId] = item.projectName;
        if (!byStack) continue;
        if (item.stackId == null || item.stackId === "") outsideServices += item.sumTotalPrice;
        else byService[item.stackId] = (byService[item.stackId] ?? 0) + item.sumTotalPrice;
      }
      return {
        lastDay: lastDayOf(listing.till),
        byProject,
        outsideProjects,
        byService,
        outsideServices,
        names,
        complete:
          read === listing.items.length &&
          (listing.totalHits == null || listing.totalHits <= listing.items.length),
      };
    },
  });
}

/** A read's instants, `from` the first bucket's start `till` the last one's end. */
export interface SpendWindow {
  readonly from: string;
  readonly till: string;
}

/**
 * A billing spend read cut in the viewer's time zone (`clientId` is required), by day or by
 * calendar month over the window it names: of the one Zerops project its owner names, grouped by
 * service, or of the whole organization grouped by project where the owner is the organization
 * itself.
 */
export function spendSource<Value>(read: {
  readonly subscriptionName: string;
  readonly timeGroupBy: "1d" | "1M";
  readonly window: (now: number, timeZone: string) => SpendWindow;
  readonly decode: (answer: unknown) => Value | null;
}): SampledSource<Value> {
  return {
    path: () => "/transaction-debit/group-by-search",
    search: ({ orgId, ownerId }) => {
      const timeZone = new Intl.DateTimeFormat().resolvedOptions().timeZone;
      return {
        search: [
          { name: "clientId", operator: "eq", value: orgId },
          ...(ownerId === orgId ? [] : [{ name: "projectId", operator: "eq", value: ownerId }]),
        ],
        receiverId: orgId,
        subscriptionName: read.subscriptionName,
        groupBy: ownerId === orgId ? "projectId" : "stackId",
        timeGroupBy: read.timeGroupBy,
        timeZone,
        ...read.window(Date.now(), timeZone),
      };
    },
    decode: read.decode,
    freshMs: SPEND_FRESH_MS,
    // A debit moves the balance and the spend together: Zerops' word that the balance moved reads
    // the spend again, so the two figures on one page are of one moment, not an hour apart.
    refreshOn: ({ orgId }, row) => balanceMoved(orgId, row),
  };
}

export const projectSpendFamily: FamilySpec<"projectSpend"> = {
  family: "projectSpend",
  authority: "zerops",
  scope: { source: "zerops", suffix: "project-spend", leaving: "removed", demand: "detail" },
  sampled: spendSource({
    subscriptionName: "project-spend",
    timeGroupBy: "1d",
    window: spendWindow,
    decode: decodeProjectSpend,
  }),
};

/** A Zerops project's spend, or the whole organization's where `ownerId` is `orgId`. */
export const projectSpendScope = (orgId: string, ownerId: string): ScopeKey =>
  scopeOf(projectSpendFamily, orgId, ownerId);
