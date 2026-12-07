/**
 * A project's spend over the last 30 days, as its page shows it: what Zerops billed
 * for the projects it is made of (compute), and what its automated Mates' models cost on the
 * organization's key (model tokens), joined day by day. Subscriptions (a person's Claude or Codex
 * sign-in) bill no tokens and are not in the figure.
 */
import type { ComputeSpendRead, SpendDay } from "@t3tools/client-runtime/data";
import type { AgentUsageRead } from "@t3tools/client-runtime/data";
import type { GroupFlow } from "@t3tools/client-runtime/zerops";
import { USAGE_AUTOMATED_OWNER, type UsageReport, type UsageReportQuery } from "@t3tools/contracts";
import { isMateKind, type RoleProjectKind } from "@t3tools/shared/zeropsRoles";

import { usageCostsHidden } from "~/state/usage.logic";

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

const DAY_MS = 86_400_000;
const addDays = (day: SpendDay, count: number): SpendDay =>
  new Date(Date.parse(`${day}T00:00:00.000Z`) + count * DAY_MS).toISOString().slice(0, 10);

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
    since: `${addDays(today, -29)}T00:00:00.000Z`,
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
export function tokenSpendByDay(report: UsageReport): ReadonlyMap<SpendDay, number> {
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
  const today = new Date(nowMs).toISOString().slice(0, 10);
  return {
    since: `${today.slice(0, 8)}01T00:00:00.000Z`,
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
    averageUsd: days.length === 0 ? 0 : totalUsd / days.length,
    maxUsd: days.reduce((max, row) => Math.max(max, row.totalUsd), 0),
    todayIndex: compute.days.indexOf(today),
  };
}

export function spendState(
  compute: ComputeSpendRead,
  tokens: AgentUsageRead,
  today: SpendDay,
): SpendState {
  if (compute.kind === "unknown" || tokens.kind === "unavailable") return { kind: "unknown" };
  if (compute.kind === "reading" || tokens.kind === "reading") return { kind: "loading" };
  // Token costs HQ hides from this reader are no zero: the spend is not known to them.
  if (usageCostsHidden(tokens.report)) return { kind: "unknown" };
  return { kind: "loaded", series: joinSpend(compute, tokenSpendByDay(tokens.report), today) };
}

const USD = new Intl.NumberFormat("en-US", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "$64.30"; a cost under a cent that is not nothing reads "<$0.01", never "$0.00". */
export function formatUsd(usd: number): string {
  return usd > 0 && usd < 0.005 ? "<$0.01" : USD.format(usd);
}

/** The figure split for type: "$64" and ".30". */
export function moneyParts(usd: number): { readonly whole: string; readonly cents: string } {
  const text = USD.format(usd);
  const point = text.lastIndexOf(".");
  return point === -1
    ? { whole: text, cents: "" }
    : { whole: text.slice(0, point), cents: text.slice(point) };
}

const DAY_PARTS = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});
/** A day's weekday, date and month as people write them here: "Sat", "18", "Oct". */
const partsOf = (day: SpendDay) => {
  const parts = DAY_PARTS.formatToParts(Date.parse(`${day}T00:00:00.000Z`));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return { weekday: part("weekday"), date: part("day"), month: part("month") };
};

/** A visible bar's least height: a day that cost anything never reads as a day that cost nothing. */
const LEAST_BAR_PX = 2;

/** A day's bar segment, in pixels at `scale` px a dollar: none for nothing, else at least 2 px. */
export function spendBarPx(usd: number, scale: number): number {
  return usd > 0 ? Math.max(LEAST_BAR_PX, Math.round(usd * scale)) : 0;
}

/** A bar's tooltip heading: "Sat 18 Oct", or "Today". */
export function tooltipDay(day: SpendDay, today: SpendDay): string {
  if (day === today) return "Today";
  const { weekday, date, month } = partsOf(day);
  return `${weekday} ${date} ${month}`;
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

/** The Zerops projects a project's flow lists: its Mates', its stages' and its production's. */
export function spendProjectIds(
  flow: Pick<GroupFlow, "mates" | "stages" | "production">,
): ReadonlyArray<string> {
  return [
    ...flow.mates.map((mate) => mate.projectId),
    ...flow.stages.map((stage) => stage.id),
    ...("stop" in flow.production ? [flow.production.stop.id] : []),
  ];
}

/** Every project of the parts, as one list: what the whole figure sums. */
export function spendProjectIdsOf({
  production,
  stages,
  mates,
}: SpendParts): ReadonlyArray<string> {
  return [...mates, ...stages, ...production];
}

/** One part of where the spend went, as the Spend panel names it under its bars. */
export interface SpendPart {
  readonly label: string;
  readonly usd: number;
}

/**
 * Where the 30 days' spend went: production's compute, the stages', and the rest, which is the
 * Mates' compute with every model token (only Mates spend tokens), so the parts add up to the
 * figure. A part the project does not have is not named, and a project of Mates alone has no
 * split; nothing while production's or the stages' compute is not read.
 */
export function spendSplit(
  parts: SpendParts,
  production: ComputeSpendRead,
  stages: ComputeSpendRead,
  series: Pick<SpendSeries, "totalUsd">,
): ReadonlyArray<SpendPart> | undefined {
  const total = (ids: ReadonlyArray<string>, read: ComputeSpendRead): number | undefined =>
    ids.length === 0
      ? 0
      : read.kind === "read"
        ? read.usd.reduce((sum, usd) => sum + usd, 0)
        : undefined;
  const productionUsd = total(parts.production, production);
  const stagesUsd = total(parts.stages, stages);
  if (productionUsd === undefined || stagesUsd === undefined) return undefined;
  const named: Array<SpendPart> = [];
  if (parts.production.length > 0) named.push({ label: "Production", usd: productionUsd });
  if (parts.stages.length > 0)
    named.push({ label: parts.stages.length === 1 ? "Stage" : "Stages", usd: stagesUsd });
  if (named.length === 0) return undefined;
  return [
    ...named,
    { label: "Mates", usd: Math.max(0, series.totalUsd - productionUsd - stagesUsd) },
  ];
}
