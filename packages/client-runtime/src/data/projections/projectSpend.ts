/**
 * The one owner of spend: what Zerops billed for a project's Zerops projects (compute), what its
 * automated Mates' models cost on the organization's key (model tokens), and the money words every
 * surface says them in. The project's Overview, its Board and Settings read their figures here:
 *
 * - a project's last 30 days, compute joined with tokens day by day (`spendState`), and what each
 *   of its places cost of them (`placeTotals`); a refused or failed read with nothing held is
 *   unknown, never zero, and a read held through a later failure stands;
 * - each automated Mate's spend this month (`automatedSpendByMate`);
 * - the organization's automated spend this month against its budget (`monthSpend`).
 *
 * Subscriptions (a person's Claude or Codex sign-in) bill no tokens and are in no figure.
 *
 * @module data/projections/projectSpend
 */
import {
  USAGE_AUTOMATED_OWNER,
  type EndedProject,
  type UsageReport,
  type UsageReportQuery,
} from "@t3tools/contracts";
import type { HqTaskLimitsRead, HqTaskLimitsView } from "@t3tools/shared/hqIntake";
import { formatCents, formatUsd } from "@t3tools/shared/usageFormat";
import { isMateKind, type RoleProjectKind } from "@t3tools/shared/zeropsRoles";

import {
  addDays,
  dayIn,
  projectSpendScope,
  spendMonthStart,
  SPEND_DAYS,
  type ProjectSpendValue,
  type SpendDay,
} from "../families/projectSpend.ts";
import { monthBefore, organizationMonthSpendScope } from "../families/organizationMonthSpend.ts";
import { organizationAddonSpendScope } from "../families/organizationAddonSpend.ts";
import type { Projection, ProjectionReads } from "../store.ts";
import type { AgentUsageRead } from "./agentUsage.ts";
import { sameValue } from "./equal.ts";
import { sharePercents, shareCents } from "./shares.ts";

interface ComputeSpendKey {
  readonly orgId: string;
  readonly projectIds: ReadonlyArray<string>;
}

export type ComputeSpendRead =
  | { readonly kind: "reading" }
  | { readonly kind: "unknown" }
  | {
      readonly kind: "read";
      /** The window's days, oldest first; the last is today as the newest read saw it. */
      readonly days: ReadonlyArray<SpendDay>;
      /** Each day's compute cost, in dollars, aligned with `days`. */
      readonly usd: ReadonlyArray<number>;
    };

/** A compute read of named Zerops projects, with what each of them cost over its days. */
export type ProjectsComputeRead =
  | Exclude<ComputeSpendRead, { readonly kind: "read" }>
  | (Extract<ComputeSpendRead, { readonly kind: "read" }> & {
      /** Each named project's cost over the window's days, in dollars, by its id. */
      readonly byProjectUsd: Readonly<Record<string, number>>;
    });

/**
 * What the named Zerops projects cost on Zerops each of the last 30 days: each project's own spend
 * read, added day by day. Unknown where one of them was refused or failed with nothing held, or
 * answered only part of its rows: the part is not the whole. No project named costs nothing.
 */
export const computeSpend: Projection<ComputeSpendKey, ProjectsComputeRead> = {
  name: "computeSpend",
  keyOf: ({ orgId, projectIds }) => JSON.stringify([orgId, [...projectIds].sort()]),
  equals: sameValue,
  derive: (read, { orgId, projectIds }) => {
    const spends: Array<{ readonly id: string; readonly spend: ProjectSpendValue }> = [];
    let reading = false;
    for (const id of new Set(projectIds)) {
      const fact = read.fact("projectSpend", id);
      if (fact.kind !== "known") {
        if (fact.kind === "withheld" || read.fault(projectSpendScope(orgId, id)) !== null)
          return { kind: "unknown" };
        reading = true;
        continue;
      }
      if (!fact.value.complete) return { kind: "unknown" };
      spends.push({ id, spend: fact.value });
    }
    if (reading) return { kind: "reading" };
    if (spends.length === 0) return { kind: "read", days: [], usd: [], byProjectUsd: {} };
    const lastDay = spends.reduce(
      (last, { spend }) => (spend.lastDay > last ? spend.lastDay : last),
      "",
    );
    const days = Array.from({ length: SPEND_DAYS }, (_, at) =>
      addDays(lastDay, at + 1 - SPEND_DAYS),
    );
    return {
      kind: "read",
      days,
      usd: days.map((day) =>
        spends.reduce((sum, { id, spend }) => sum + (spend.byProject[id]?.[day] ?? 0), 0),
      ),
      byProjectUsd: Object.fromEntries(
        spends.map(({ id, spend }) => [
          id,
          days.reduce((sum, day) => sum + (spend.byProject[id]?.[day] ?? 0), 0),
        ]),
      ),
    };
  },
};

/**
 * The organization's Billing page's spending, every figure on the viewer's one clock: its last 30
 * days as bars, today the last (today, the last 7 and 30 days are those bars' sums; the rates, a
 * day's cost over the last 7 and 30 days, count only the whole days Zerops has billed, and the
 * balance lasts at the higher of the two), and this month and last, each
 * project's month apart, from the month read cut in the same zone. Unknown where a read failed
 * with nothing held, answered only part of its rows, or the two reads were made on either side of
 * a month's turn; refused where billing refuses the viewer.
 */
export type OrganizationSpending =
  | { readonly kind: "reading" }
  | { readonly kind: "unknown" }
  | { readonly kind: "refused" }
  | {
      readonly kind: "read";
      /** The window's days, oldest first, today last. */
      readonly days: ReadonlyArray<SpendDay>;
      /** Each day's cost, in dollars, aligned with `days`. */
      readonly usd: ReadonlyArray<number>;
      readonly today: number;
      readonly last7Days: number;
      readonly last30Days: number;
      /**
       * A day's cost over the window's whole days Zerops has billed: from the first day that cost
       * anything to the last, today left out. The dashed line and the 30 days' caption say it.
       */
      readonly perDay: number;
      /** The same over the last 7 of those days. */
      readonly weekPerDay: number;
      /** The last day the rates count; null where no whole day cost anything. */
      readonly ratesThrough: SpendDay | null;
      /** The higher of the two rates: what the balance's days are counted at. */
      readonly runwayPerDay: number;
      /** This month and the one before, by their first days. */
      readonly month: SpendDay;
      readonly previousMonth: SpendDay;
      readonly thisMonth: number;
      readonly lastMonth: number;
      /** What each project the month read names cost this month, by its id. */
      readonly projects: Readonly<Record<string, number>>;
      /** What cost this month outside any project: the organization's own charges. */
      readonly outsideProjects: number;
      /**
       * Each project's whole percent of this month, by its id, and the outside's: shared once by
       * largest remainder, so the shares said add up to 100.
       */
      readonly shares: Readonly<Record<string, number>>;
      readonly outsideShare: number;
      /**
       * What the project add-ons (a project's core, its IPv4) charged over the same periods, net of
       * refunds: billed apart, and in none of the figures above.
       */
      readonly addons: {
        readonly today: number;
        readonly last7Days: number;
        readonly last30Days: number;
        readonly thisMonth: number;
        readonly lastMonth: number;
      };
      /** Each of those projects' names as billing wrote them: what names one no longer listed. */
      readonly names: Readonly<Record<string, string>>;
      /**
       * When billing answered the oldest of its three reads, where each names it: the figures are
       * as of then, never later.
       */
      readonly readAt: number | null;
    };

/** The organization's spending as its Billing page says it (`OrganizationBilling`'s `spending`). */
export function organizationSpendingOf(read: ProjectionReads, orgId: string): OrganizationSpending {
  const scopes = [
    projectSpendScope(orgId, orgId),
    organizationMonthSpendScope(orgId),
    organizationAddonSpendScope(orgId),
  ];
  if (scopes.some((scope) => read.phase(scope) === "refused")) return { kind: "refused" };
  const daily = read.fact("projectSpend", orgId);
  const months = read.fact("organizationMonthSpend", orgId);
  const addonCharges = read.fact("organizationAddonSpend", orgId);
  if (daily.kind !== "known" || months.kind !== "known" || addonCharges.kind !== "known") {
    return daily.kind === "withheld" ||
      months.kind === "withheld" ||
      addonCharges.kind === "withheld" ||
      scopes.some((scope) => read.fault(scope) !== null)
      ? { kind: "unknown" }
      : { kind: "reading" };
  }
  const spend = daily.value;
  const { month } = months.value;
  if (
    !spend.complete ||
    !months.value.complete ||
    !addonCharges.value.complete ||
    spendMonthStart(spend.lastDay) !== month
  )
    return { kind: "unknown" };
  const days = Array.from({ length: SPEND_DAYS }, (_, at) =>
    addDays(spend.lastDay, at + 1 - SPEND_DAYS),
  );
  // Every project's days, and what cost something outside any project.
  const sources = [...Object.values(spend.byProject), spend.outsideProjects];
  const usd = days.map((day) => sources.reduce((sum, byDay) => sum + (byDay[day] ?? 0), 0));
  const last = (count: number) => usd.slice(-count).reduce((sum, day) => sum + day, 0);
  const monthSources = [...Object.values(months.value.byProject), months.value.outsideProjects];
  const monthOf = (first: SpendDay) =>
    monthSources.reduce((sum, byMonth) => sum + (byMonth[first] ?? 0), 0);
  // Rates count whole days Zerops has billed: today is still running, the latest days can stay
  // unbilled for over a day (measured 2026-12-11 at 06:35 Prague: the 10th still read 0), and an
  // organization younger than the window has no days before its first.
  const whole = usd.slice(0, -1);
  const firstBilled = whole.findIndex((day) => day > 0);
  const lastBilled = whole.length - 1 - [...whole].reverse().findIndex((day) => day > 0);
  const billed = firstBilled < 0 ? [] : whole.slice(firstBilled, lastBilled + 1);
  const rateOf = (span: ReadonlyArray<number>) =>
    span.length === 0 ? 0 : span.reduce((sum, day) => sum + day, 0) / span.length;
  const perDay = rateOf(billed);
  const weekPerDay = rateOf(billed.slice(-7));
  const previousMonth = monthBefore(month);
  const projects = Object.fromEntries(
    Object.entries(months.value.byProject).map(([id, byMonth]) => [id, byMonth[month] ?? 0]),
  );
  const outsideProjects = months.value.outsideProjects[month] ?? 0;
  const ids = Object.keys(projects);
  const percents = sharePercents([...ids.map((id) => projects[id] ?? 0), outsideProjects]);
  const readAts = scopes.map((scope) => read.stream(scope).readAt);
  const addonsOn = (counted: (day: SpendDay) => boolean) =>
    addonCharges.value.charges.reduce((sum, { day, usd }) => (counted(day) ? sum + usd : sum), 0);
  return {
    kind: "read",
    days,
    usd,
    today: usd.at(-1) ?? 0,
    last7Days: last(7),
    last30Days: last(SPEND_DAYS),
    perDay,
    weekPerDay,
    ratesThrough: firstBilled < 0 ? null : (days[lastBilled] ?? null),
    runwayPerDay: Math.max(perDay, weekPerDay),
    month,
    previousMonth,
    thisMonth: monthOf(month),
    lastMonth: monthOf(previousMonth),
    projects,
    outsideProjects,
    shares: Object.fromEntries(ids.map((id, at) => [id, percents[at] ?? 0])),
    outsideShare: percents.at(-1) ?? 0,
    addons: {
      today: addonsOn((day) => day === days.at(-1)),
      last7Days: addonsOn((day) => days.slice(-7).includes(day)),
      last30Days: addonsOn((day) => days.includes(day)),
      thisMonth: addonsOn((day) => spendMonthStart(day) === month),
      lastMonth: addonsOn((day) => spendMonthStart(day) === previousMonth),
    },
    names: months.value.names,
    readAt: readAts.some((at) => at === undefined) ? null : Math.min(...readAts.map(Number)),
  };
}

interface SpendDayRow {
  readonly day: SpendDay;
  readonly computeAmount: string;
  readonly tokensAmount: string;
  readonly computeUsd: number;
  readonly tokensUsd: number;
  /** Some of the day's tokens have no price in HQ: its tokens' cost is a floor. */
  readonly tokensUnpriced: boolean;
  readonly totalUsd: number;
}

const displayedCents = Symbol("displayedCents");

export interface SpendSeries {
  /** Oldest first, 30 of them; missing days cost nothing. */
  readonly days: ReadonlyArray<SpendDayRow>;
  readonly computeUsd: number;
  readonly tokensUsd: number;
  /** Whether model tokens were read: where they were not, no figure names them, not even $0.00. */
  readonly tokensRead: boolean;
  /** Some tokens read have no price in HQ: the totals are a floor, said "at least". */
  readonly tokensUnpriced: boolean;
  readonly totalUsd: number;
  /** The total's whole cents, which the places' split shares out. */
  readonly [displayedCents]: number;
  /** The total and its two halves in money words; the halves add up to the total to the cent. */
  readonly amount: string;
  readonly computeAmount: string;
  /** Said "at least" where some tokens have no price. */
  readonly tokensAmount: string;
  /** Every cost was read and priced, and it came to zero. */
  readonly nothingSpent: boolean;
  /** The total over the window's days. */
  readonly averageUsd: number;
  /** The tallest day's total: what a bar's height is measured against. */
  readonly maxUsd: number;
  /** Today's place in `days`; -1 when the read's window ended before today. */
  readonly todayIndex: number;
}

/**
 * `unknown`: billing refused, a read failed, or HQ cannot report the tokens — nothing is shown and
 * no room is kept, since a figure missing either half would claim to be the whole.
 */
export type SpendState =
  | { readonly kind: "loading" }
  | { readonly kind: "unknown" }
  | { readonly kind: "loaded"; readonly series: SpendSeries };

/** HQ omits nativeCosts when it withholds the report's prices. */
export function usageCostsHidden(report: UsageReport | null): boolean {
  return report !== null && report.nativeCosts === undefined;
}

/**
 * The report of a project's model tokens on the organization's key, by day, over the same 30
 * calendar days as the compute read (HQ keeps tokens by UTC day: each joins the compute day of
 * the same date).
 */
export function tokenSpendQuery(
  appId: string,
  today: SpendDay,
  timeZone: string,
): UsageReportQuery {
  return {
    since: `${addDays(today, 1 - SPEND_DAYS)}T00:00:00.000Z`,
    until: `${addDays(today, 1)}T00:00:00.000Z`,
    mode: "utc-days",
    timezone: timeZone,
    projectId: null,
    appId,
    mateId: null,
    ownerUserId: USAGE_AUTOMATED_OWNER,
    provider: null,
    model: null,
    groupBy: "day",
  };
}

/**
 * Whether a report line holds tokens HQ has no price for: its cost is then a floor, never the
 * whole, and a figure made from it says "at least".
 */
const unpriced = (group: UsageReport["groups"][number]): boolean =>
  group.costUsdNanos === null || Number(group.unpricedModelEntries ?? 0) > 0;

/** A report's priced cost by day, every provider of a day added; an unpriced line adds nothing. */
function tokensByDay(report: UsageReport): ReadonlyMap<SpendDay, number> {
  const byDay = new Map<SpendDay, number>();
  for (const group of report.groups) {
    if (group.period === undefined) continue;
    const day = group.period.slice(0, 10);
    byDay.set(day, (byDay.get(day) ?? 0) + Number(group.costUsdNanos ?? 0) / 1e9);
  }
  return byDay;
}

/**
 * The report of what each automated Mate of a project spent this calendar month on the
 * organization's key, by its project: the month (UTC) HQ holds what they may spend against
 * (`HqTaskLimitsView.monthlyBudgetUsd`), from its first day to the end of today, UTC.
 */
export function automatedMonthQuery(
  appId: string,
  nowMs: number,
  timeZone: string,
): UsageReportQuery {
  const today = dayIn(nowMs, "UTC");
  return {
    since: `${spendMonthStart(today)}T00:00:00.000Z`,
    until: `${addDays(today, 1)}T00:00:00.000Z`,
    mode: "utc-days",
    timezone: timeZone,
    projectId: null,
    appId,
    mateId: null,
    ownerUserId: USAGE_AUTOMATED_OWNER,
    provider: null,
    model: null,
    groupBy: "project",
  };
}

/**
 * What each automated Mate spent, by its project, from `automatedMonthQuery`'s report; `undefined`
 * while it reads, where it cannot be read, or where HQ hides costs from this reader: no figure is
 * then shown, never a zero. A Mate whose tokens HQ cannot all price is `null`: its figure is unknown.
 */
export function automatedSpendByMate(
  read: AgentUsageRead,
): ReadonlyMap<string, number | null> | undefined {
  if (read.kind !== "read" || usageCostsHidden(read.report)) return undefined;
  return new Map(
    read.report.groups.map(
      (group) =>
        [group.key, unpriced(group) ? null : Number(group.costUsdNanos ?? 0) / 1e9] as const,
    ),
  );
}

/** A figure of a shared total in words; a part under a cent, or a total under one, says "<$0.01". */
function sharedFigure(usd: number, cents: number, totalUsd: number, atLeast = false): string {
  const amount = totalUsd < 0.01 || cents === 0 ? formatUsd(usd) : formatCents(cents);
  return `${atLeast ? "at least " : ""}${amount}`;
}

/** The two halves joined on the compute read's days; `null` tokens are compute alone, tokens unread. */
export function joinSpend(
  compute: { readonly days: ReadonlyArray<SpendDay>; readonly usd: ReadonlyArray<number> },
  tokens: ReadonlyMap<SpendDay, number> | null,
  today: SpendDay,
  /** The days with tokens HQ has no price for. */
  unpricedDays: ReadonlySet<SpendDay> = new Set(),
): SpendSeries {
  const tokensUnpriced = unpricedDays.size > 0;
  const days = compute.days.map((day, at) => {
    const computeUsd = compute.usd[at] ?? 0;
    const tokensUsd = tokens?.get(day) ?? 0;
    return {
      day,
      computeUsd,
      tokensUsd,
      tokensUnpriced: unpricedDays.has(day),
      totalUsd: computeUsd + tokensUsd,
    };
  });
  const sum = (pick: (row: (typeof days)[number]) => number) =>
    days.reduce((total, row) => total + pick(row), 0);
  const totalUsd = sum((row) => row.totalUsd);
  const computeUsd = sum((row) => row.computeUsd);
  const tokensUsd = sum((row) => row.tokensUsd);
  const { total, parts } = shareCents([computeUsd, tokensUsd]);
  const computeCents = shareCents(
    days.map((row) => row.computeUsd),
    parts[0],
  );
  const tokensCents = shareCents(
    days.map((row) => row.tokensUsd),
    parts[1],
  );
  const amount = sharedFigure(totalUsd, total, totalUsd);
  return {
    days: days.map((row, at) => ({
      ...row,
      computeAmount: sharedFigure(row.computeUsd, computeCents.parts[at] ?? 0, totalUsd),
      tokensAmount: sharedFigure(
        row.tokensUsd,
        tokensCents.parts[at] ?? 0,
        totalUsd,
        row.tokensUnpriced,
      ),
    })),
    computeUsd,
    tokensUsd,
    [displayedCents]: total,
    amount,
    computeAmount: sharedFigure(computeUsd, parts[0] ?? 0, totalUsd),
    tokensAmount: sharedFigure(tokensUsd, parts[1] ?? 0, totalUsd, tokensUnpriced),
    tokensRead: tokens !== null,
    tokensUnpriced,
    totalUsd,
    nothingSpent: totalUsd === 0 && tokens !== null && !tokensUnpriced,
    averageUsd: days.length === 0 ? 0 : totalUsd / days.length,
    maxUsd: days.reduce((max, row) => Math.max(max, row.totalUsd), 0),
    todayIndex: compute.days.indexOf(today),
  };
}

/** A project's 30 days of spend from its compute read and its tokens' report (`tokenSpendQuery`). */
export function spendState(
  compute: ComputeSpendRead,
  tokens: AgentUsageRead,
  today: SpendDay,
): SpendState {
  if (compute.kind === "unknown" || tokens.kind === "unavailable") return { kind: "unknown" };
  if (compute.kind === "reading" || tokens.kind === "reading") return { kind: "loading" };
  // Token costs HQ hides from this reader are no zero: the spend is not known to them.
  if (usageCostsHidden(tokens.report)) return { kind: "unknown" };
  const series = joinSpend(
    compute,
    tokensByDay(tokens.report),
    today,
    new Set(tokens.report.groups.filter(unpriced).map(({ period }) => period?.slice(0, 10) ?? "")),
  );
  return { kind: "loaded", series };
}

/** The Zerops projects a project is made of, by what each is: its production, its stages, its Mates'. */
export interface SpendParts {
  readonly production: ReadonlyArray<string>;
  readonly stages: ReadonlyArray<string>;
  readonly mates: ReadonlyArray<string>;
}

/**
 * What a project's spend sums: the projects HQ places in it (`ZeropsRegistryGroup.projects`) and
 * those Zerops deleted while they stood there (`ended`, the usage report's), whose cost was spent
 * all the same, by what each is; `undefined` while HQ has not named them, which is no project with
 * no spend.
 */
export function spendPartsOf(
  projects:
    | ReadonlyArray<{ readonly projectId: string; readonly kind: RoleProjectKind }>
    | undefined,
  ended: ReadonlyArray<EndedProject> = [],
): SpendParts | undefined {
  if (projects === undefined) return undefined;
  const all = [
    ...projects,
    ...ended.filter(({ projectId }) => !projects.some((placed) => placed.projectId === projectId)),
  ];
  const of = (wanted: (kind: RoleProjectKind) => boolean) =>
    all.flatMap(({ projectId, kind }) => (wanted(kind) ? [projectId] : []));
  return {
    production: of((kind) => kind === "production"),
    stages: of((kind) => kind === "stage"),
    mates: of(isMateKind),
  };
}

/** Every project of the parts, as one list: what the whole figure sums. */
export function spendProjectIdsOf({
  production,
  stages,
  mates,
}: SpendParts): ReadonlyArray<string> {
  return [...mates, ...stages, ...production];
}

/** What each place cost over the last 30 days. */
export interface PlaceTotals {
  /**
   * Dev's figure as Places says it, in whole cents: its Mates' computers and the model tokens,
   * shared once from the total by largest remainder, so the parts shown add up to the total shown,
   * neither is below nothing, and tokens nobody spent are no cent.
   */
  readonly devCents: {
    readonly total: number;
    readonly computers: number;
    readonly tokens: number;
  };
  /** Where the spend went, as the Spend panel names it; none where only the Mates spent. */
  readonly split: ReadonlyArray<{ readonly label: string; readonly amount: string }> | undefined;
}

/**
 * What each place of a project cost over the 30 days its Spend panel says (`spendState`), from the
 * same compute read and tokens: Production's projects, the Stages', and the Mates' compute with
 * every model token. The panel's total is shared among them once, and Places splits the Mates'
 * share between computers and tokens, so every figure adds up to the one above it. Nothing until
 * the panel's figure is known: a viewer billing or HQ refuses sees no place's cost, never a zero.
 */
export function placeTotals(
  parts: SpendParts,
  compute: ProjectsComputeRead,
  state: SpendState,
): PlaceTotals | undefined {
  if (compute.kind !== "read" || state.kind !== "loaded") return undefined;
  const usdOf = (id: string) => compute.byProjectUsd[id] ?? 0;
  const sumUsd = (ids: ReadonlyArray<string>) => ids.reduce((sum, id) => sum + usdOf(id), 0);
  const computersUsd = sumUsd(parts.mates);
  const devUsd = computersUsd + state.series.tokensUsd;
  const named = [
    { label: "Production", usd: sumUsd(parts.production) },
    { label: "Stages", usd: sumUsd(parts.stages) },
  ].filter((part) => part.usd > 0);
  const mates = { label: "Mates", usd: devUsd };
  const all = [...named, mates];
  const { parts: cents } = shareCents(
    all.map((part) => part.usd),
    state.series[displayedCents],
  );
  const dev = shareCents([computersUsd, state.series.tokensUsd], cents.at(-1));
  return {
    split:
      named.length === 0
        ? undefined
        : all.map((part, at) => ({
            label: part.label,
            amount: sharedFigure(
              part.usd,
              cents[at] ?? 0,
              state.series.totalUsd,
              part === mates && state.series.tokensUnpriced,
            ),
          })),
    devCents: { total: dev.total, computers: dev.parts[0] ?? 0, tokens: dev.parts[1] ?? 0 },
  };
}

/** The organization's automated spend this month against its budget, in money words. */
export interface MonthSpend {
  /** What its automated Mates spent this month: "$9.12", "<$0.01". */
  readonly spent: string | null;
  /** Its monthly budget, whole dollars without cents ("$50"); `null` where none is set. */
  readonly budget: string | null;
  /** The share of the budget spent, past 1 once over it; `undefined` where none is set. */
  readonly share: number | undefined;
  /** What is left of the budget, never below nothing: "$40.88"; `null` where none is set. */
  readonly left: string | null;
  /** The budget is spent: HQ starts no automated task until next month or a higher budget. */
  readonly reached: boolean;
}

/** What one task may take and the month's budget, as HQ tells its reader: in prices, or as facts alone. */
export type TaskLimits = HqTaskLimitsRead;

export const MONTHLY_BUDGET_STOP =
  "Monthly budget reached. No task starts until next month or a higher budget.";

const WHOLE_DOLLARS = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  maximumFractionDigits: 0,
});

/**
 * The month's automated spend against the budget, from HQ's limits. HQ admits only a budget above
 * nothing, so none set is the only way to have none.
 */
export function monthSpend(
  limits: TaskLimits | Pick<HqTaskLimitsView, "spentThisMonthUsd" | "monthlyBudgetUsd">,
): MonthSpend {
  if ("budgetReached" in limits)
    return {
      spent: null,
      budget: null,
      share: undefined,
      left: null,
      reached: limits.budgetReached,
    };
  const spentUsd = limits.spentThisMonthUsd;
  const budgetUsd = limits.monthlyBudgetUsd;
  const spent = formatUsd(spentUsd);
  if (budgetUsd === null)
    return { spent, budget: null, share: undefined, left: null, reached: false };
  return {
    spent,
    budget: Number.isInteger(budgetUsd) ? WHOLE_DOLLARS.format(budgetUsd) : formatUsd(budgetUsd),
    share: spentUsd / budgetUsd,
    left: formatUsd(Math.max(0, budgetUsd - spentUsd)),
    reached: spentUsd >= budgetUsd,
  };
}
