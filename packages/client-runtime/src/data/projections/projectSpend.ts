/**
 * The one owner of spend: what Zerops billed for a project's Zerops projects (compute), what its
 * automated Mates' models cost on the organization's key (model tokens), and the money words every
 * surface says them in. The project's Overview, its Board and Settings read their figures here:
 *
 * - a project's last 30 days, compute joined with tokens day by day (`spendState`), and what each
 *   of its places cost of them (`placeTotals`); a refused or failed read with nothing held is
 *   unknown, never zero, and a read held through a later failure stands;
 * - what each service of one place cost over the last 30 days (`placeSpend`), named by the service
 *   owner; unknown, never zero, where billing refused, failed or answered in part;
 * - each automated Mate's spend this month (`automatedSpendByMate`);
 * - the organization's automated spend this month against its budget (`monthSpend`).
 *
 * Subscriptions (a person's Claude or Codex sign-in) bill no tokens and are in no figure.
 *
 * @module data/projections/projectSpend
 */
import { USAGE_AUTOMATED_OWNER, type UsageReport, type UsageReportQuery } from "@t3tools/contracts";
import type { HqTaskLimitsView } from "@t3tools/shared/hqIntake";
import { formatUsd } from "@t3tools/shared/usageFormat";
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
import { placeSpendScope } from "../families/placeSpend.ts";
import type { Projection } from "../store.ts";
import type { AgentUsageRead } from "./agentUsage.ts";
import { sameValue } from "./equal.ts";
import type { ProjectKey } from "./processes.ts";
import { projectServices } from "./services.ts";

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
 * answered only part of its rows without that project; no project named costs nothing.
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
        if (fact.kind === "withheld" || read.stream(projectSpendScope(orgId, id)).fault !== null)
          return { kind: "unknown" };
        reading = true;
        continue;
      }
      if (!fact.value.complete && fact.value.byProject[id] === undefined)
        return { kind: "unknown" };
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
 * What the whole organization cost on Zerops each of the last 30 days: the organization's own spend
 * read (its Billing page's need) summed over every project it names. Unknown where the read was
 * refused or failed with nothing held, or answered only part of its rows.
 */
export const organizationComputeSpend: Projection<string, ComputeSpendRead> = {
  name: "organizationComputeSpend",
  keyOf: (orgId) => orgId,
  equals: sameValue,
  derive: (read, orgId) => {
    const fact = read.fact("projectSpend", orgId);
    if (fact.kind !== "known") {
      return fact.kind === "withheld" || read.stream(projectSpendScope(orgId, orgId)).fault !== null
        ? { kind: "unknown" }
        : { kind: "reading" };
    }
    const spend = fact.value;
    if (!spend.complete) return { kind: "unknown" };
    const days = Array.from({ length: SPEND_DAYS }, (_, at) =>
      addDays(spend.lastDay, at + 1 - SPEND_DAYS),
    );
    // Every project's days, and what cost something outside any project.
    const sources = [...Object.values(spend.byProject), spend.outsideProjects];
    return {
      kind: "read",
      days,
      usd: days.map((day) => sources.reduce((sum, byDay) => sum + (byDay[day] ?? 0), 0)),
    };
  },
};

/** One service of a place and what it cost over the last 30 days, in dollars. */
export interface ServiceSpend {
  readonly serviceId: string;
  /** The service owner's name for it; `null` for a service billed in the window but gone since. */
  readonly name: string | null;
  /** Whether it is the project's core, the system service the place's topology leaves out. */
  readonly core: boolean;
  readonly usd: number;
}

export type PlaceSpendRead =
  | { readonly kind: "reading" }
  | { readonly kind: "unknown" }
  | {
      readonly kind: "read";
      /** The place's services in the owner's order, then those billed but gone since. */
      readonly services: ReadonlyArray<ServiceSpend>;
      /** What the place cost outside any service, in dollars. */
      readonly outsideServicesUsd: number;
    };

/**
 * What each service of one place (a Zerops project) cost over the last 30 days: billing's read of
 * the place, grouped by service, joined with the service owner's names on the service id (billing
 * may leave a service's name empty). A service the owner lists with no billed row cost nothing.
 * Unknown where billing refused or failed with nothing held, answered only part of its rows, or the
 * owner withholds the place's services.
 */
export const placeSpend: Projection<ProjectKey, PlaceSpendRead> = {
  name: "placeSpend",
  keyOf: ({ orgId, projectId }) => `${orgId}/${projectId}`,
  equals: sameValue,
  derive: (read, key) => {
    const fact = read.fact("placeSpend", key.projectId);
    if (fact.kind !== "known") {
      return fact.kind === "withheld" ||
        read.stream(placeSpendScope(key.orgId, key.projectId)).fault !== null
        ? { kind: "unknown" }
        : { kind: "reading" };
    }
    const spend = fact.value;
    if (!spend.complete) return { kind: "unknown" };
    const { services, unavailableReason } = projectServices.derive(read, key);
    if (services === undefined)
      return unavailableReason === undefined ? { kind: "reading" } : { kind: "unknown" };
    const listed = new Set(services.map((service) => service.id));
    return {
      kind: "read",
      services: [
        ...services.map((service) => ({
          serviceId: service.id,
          name: service.name,
          core: service.isSystem === true,
          usd: spend.byService[service.id] ?? 0,
        })),
        ...Object.entries(spend.byService)
          .filter(([serviceId]) => !listed.has(serviceId))
          .map(([serviceId, usd]) => ({ serviceId, name: null, core: false, usd })),
      ],
      outsideServicesUsd: spend.outsideServices,
    };
  },
};

export interface SpendDayRow {
  readonly day: SpendDay;
  readonly computeUsd: number;
  readonly tokensUsd: number;
  readonly totalUsd: number;
}

export interface SpendSeries {
  /** Oldest first, 30 of them; missing days cost nothing. */
  readonly days: ReadonlyArray<SpendDayRow>;
  readonly computeUsd: number;
  readonly tokensUsd: number;
  readonly totalUsd: number;
  /** The total in money words, as every surface says a spend: "$64.30", "<$0.01". */
  readonly total: string;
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

/**
 * Whether HQ hides a usage report's costs from this reader (no finances view in Zerops): its costs
 * are then neither zero nor unpriced, and nothing derived from them is shown.
 */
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
 * then shown, never a zero.
 */
export function automatedSpendByMate(
  read: AgentUsageRead,
): ReadonlyMap<string, number> | undefined {
  if (read.kind !== "read" || usageCostsHidden(read.report)) return undefined;
  return new Map(
    read.report.groups.map((group) => [group.key, Number(group.costUsdNanos ?? 0) / 1e9] as const),
  );
}

/** The two halves joined on the compute read's days. */
export function joinSpend(
  compute: { readonly days: ReadonlyArray<SpendDay>; readonly usd: ReadonlyArray<number> },
  tokens: ReadonlyMap<SpendDay, number>,
  today: SpendDay,
): SpendSeries {
  const days = compute.days.map((day, at) => {
    const computeUsd = compute.usd[at] ?? 0;
    const tokensUsd = tokens.get(day) ?? 0;
    return { day, computeUsd, tokensUsd, totalUsd: computeUsd + tokensUsd };
  });
  const sum = (pick: (row: SpendDayRow) => number) =>
    days.reduce((total, row) => total + pick(row), 0);
  const totalUsd = sum((row) => row.totalUsd);
  return {
    days,
    computeUsd: sum((row) => row.computeUsd),
    tokensUsd: sum((row) => row.tokensUsd),
    totalUsd,
    total: formatUsd(totalUsd),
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
  return { kind: "loaded", series: joinSpend(compute, tokensByDay(tokens.report), today) };
}

/** The Zerops projects a project is made of, by what each is: its production, its stages, its Mates'. */
export interface SpendParts {
  readonly production: ReadonlyArray<string>;
  readonly stages: ReadonlyArray<string>;
  readonly mates: ReadonlyArray<string>;
}

/**
 * What a project's spend sums: the projects HQ places in it (`ZeropsRegistryGroup.projects`), by
 * what each is; `undefined` while HQ has not named them, which is no project with no spend.
 */
export function spendPartsOf(
  projects:
    | ReadonlyArray<{ readonly projectId: string; readonly kind: RoleProjectKind }>
    | undefined,
): SpendParts | undefined {
  if (projects === undefined) return undefined;
  const of = (wanted: (kind: RoleProjectKind) => boolean) =>
    projects.flatMap(({ projectId, kind }) => (wanted(kind) ? [projectId] : []));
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

/** What each place of a project cost over the last 30 days, in dollars. */
export interface PlaceTotals {
  /** Dev: its Mates' Zerops projects with every model token, since only Mates spend tokens. */
  readonly devUsd: number;
  /** Each Stage's and Production's Zerops project, by its id. */
  readonly byProject: Readonly<Record<string, number>>;
  /** Each Mate's own Zerops project, its compute alone, by its id; the tokens stay in `devUsd`. */
  readonly byMate: Readonly<Record<string, number>>;
}

/**
 * What each place of a project cost over the 30 days its Spend door says (`spendState`), from the
 * same compute read and tokens: each Stage and Production its project's compute, Dev its Mates'
 * compute with every model token, so the places add up to the door's figure, and each Mate its own
 * project's compute. Nothing until the door's figure is known: a viewer billing or HQ refuses sees
 * no place's cost, never a zero.
 */
export function placeTotals(
  parts: SpendParts,
  compute: ProjectsComputeRead,
  state: SpendState,
): PlaceTotals | undefined {
  if (compute.kind !== "read" || state.kind !== "loaded") return undefined;
  const usdOf = (id: string) => compute.byProjectUsd[id] ?? 0;
  return {
    devUsd: parts.mates.reduce((sum, id) => sum + usdOf(id), 0) + state.series.tokensUsd,
    byProject: Object.fromEntries(
      [...parts.stages, ...parts.production].map((id) => [id, usdOf(id)]),
    ),
    byMate: Object.fromEntries(parts.mates.map((id) => [id, usdOf(id)])),
  };
}

/** The organization's automated spend this month against its budget, in money words. */
export interface MonthSpend {
  /** What its automated Mates spent this month: "$9.12", "<$0.01". */
  readonly spent: string;
  /** Its monthly budget, whole dollars without cents ("$50"); `null` where none is set. */
  readonly budget: string | null;
  /** The share of the budget spent, past 1 once over it; `undefined` where none is set. */
  readonly share: number | undefined;
  /** The budget is spent: HQ starts no automated task until next month or a higher budget. */
  readonly reached: boolean;
}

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
  limits: Pick<HqTaskLimitsView, "spentThisMonthUsd" | "monthlyBudgetUsd">,
): MonthSpend {
  const spentUsd = limits.spentThisMonthUsd;
  const budgetUsd = limits.monthlyBudgetUsd;
  const spent = formatUsd(spentUsd);
  if (budgetUsd === null) return { spent, budget: null, share: undefined, reached: false };
  return {
    spent,
    budget: Number.isInteger(budgetUsd) ? WHOLE_DOLLARS.format(budgetUsd) : formatUsd(budgetUsd),
    share: spentUsd / budgetUsd,
    reached: spentUsd >= budgetUsd,
  };
}
