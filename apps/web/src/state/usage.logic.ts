import { formatUsageCurrency } from "@t3tools/shared/usageFormat";
import * as Option from "effect/Option";
import * as Schema from "effect/Schema";
import { usageCostsHidden, type AgentUsageRead } from "@t3tools/client-runtime/data";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";
import type { UsageReport, UsageReportQuery, UsageSummaryInput } from "@t3tools/contracts";
import type { UsageScope } from "../components/usage/usageDimensions";

export function usageReportQuery(input: UsageSummaryInput, scope: UsageScope): UsageReportQuery {
  const exact = input.resolution === "hour";
  return {
    since:
      exact && input.sinceTime !== undefined ? input.sinceTime : `${input.sinceDay}T00:00:00.000Z`,
    until:
      exact && input.untilTime !== undefined
        ? input.untilTime
        : new Date(Date.parse(`${input.untilDay}T00:00:00.000Z`) + 86400000).toISOString(),
    mode: exact ? "exact" : "utc-days",
    timezone: input.timeZone,
    appId: scope.project ?? null,
    mateId: scope.mate ?? null,
    ownerUserId: scope.person ?? null,
    projectId: null,
    provider: null,
    model: null,
    groupBy: "mate",
  };
}

/** The page's reports for one question, each read on its own. */
export interface UsageReads {
  readonly primary: AgentUsageRead;
  readonly models: AgentUsageRead;
  readonly providers: AgentUsageRead;
  readonly periods: AgentUsageRead;
}

const READING: AgentUsageRead = { kind: "reading" };

/**
 * Whether the page offers no costs: as the report says it, and before one is read (Limits, Voice and
 * Pictures read none) as the reader's role does, since HQ prices reports for Owners and Admins alone.
 */
export function usagePageHidesCosts(
  report: UsageReport | null,
  roleCode: string | undefined,
): boolean {
  if (report !== null) return usageCostsHidden(report);
  return roleCode !== undefined && !mayReadBilling(roleCode);
}

const sameGeneration = (left: UsageReport, right: UsageReport) =>
  left.generation.accounting === right.generation.accounting &&
  left.generation.access === right.generation.access &&
  left.generation.pricing === right.generation.pricing &&
  usageCostsHidden(left) === usageCostsHidden(right);

/** Whether every report is read and all count the same turns. */
export function usageReadsAgree({ primary, models, providers, periods }: UsageReads): boolean {
  return (
    primary.kind === "read" &&
    [models, providers, periods].every(
      (read) => read.kind === "read" && sameGeneration(primary.report, read.report),
    )
  );
}

/**
 * The reports to draw. A reported turn moves each report on its own, so until all agree again the
 * last set that agreed (`kept`, of the same question) is drawn whole. A failed read, or a report
 * under other access, is drawn as it is now. A section that disagrees with nothing kept is still
 * being read.
 */
export function usageReadsShown(kept: UsageReads | null, now: UsageReads): UsageReads {
  const { primary } = now;
  if (primary.kind !== "read" || usageReadsAgree(now)) return now;
  const reads = Object.values(now) as ReadonlyArray<AgentUsageRead>;
  const hidden = kept?.primary.kind === "read" && usageCostsHidden(kept.primary.report);
  const access = kept?.primary.kind === "read" ? kept.primary.report.generation.access : null;
  if (
    kept?.primary.kind === "read" &&
    reads.every(
      (read) =>
        read.kind === "reading" ||
        (read.kind === "read" &&
          read.report.generation.access === access &&
          usageCostsHidden(read.report) === hidden),
    )
  )
    return primary.stale ? { ...kept, primary: { ...kept.primary, stale: true } } : kept;
  const matched = (read: AgentUsageRead) =>
    read.kind === "read" && !sameGeneration(primary.report, read.report) ? READING : read;
  return {
    primary,
    models: matched(now.models),
    providers: matched(now.providers),
    periods: matched(now.periods),
  };
}

/**
 * Whether a report row's token count is known: a row whose every turn reported no meter (an agent
 * that tells none) has zero tokens and unknown components, which is unknown, never zero.
 */
export function usageTokensKnown(totals: UsageReport["totals"]): boolean {
  return totals.tokens !== "0" || totals.unknownComponents === "0";
}

export function usageReportTotals(report: UsageReport | null) {
  const records = Number(report?.totals.records ?? 0);
  const priced = Number(report?.pricing.pricedModelEntries ?? 0);
  const unpriced = Number(report?.pricing.unpricedModelEntries ?? 0);
  const modelEntries = priced + unpriced;
  return {
    costUsd: Number(report?.pricing.costUsdNanos ?? 0) / 1e9,
    uncachedInputTokens: Number(report?.totals.uncachedInput ?? 0),
    cachedInputTokens: Number(report?.totals.cachedInput ?? 0),
    cacheCreationTokens: Number(report?.totals.cacheCreation ?? 0),
    outputTokens: Number(report?.totals.output ?? 0),
    reasoningTokens: Number(report?.totals.reasoning ?? 0),
    totalTokens: Number(report?.totals.tokens ?? 0),
    records,
    sessions: records,
    costQuality: {
      providerReportedShare: 0,
      modelPricedShare: modelEntries > 0 ? priced / modelEntries : 0,
      unpricedShare:
        report?.pricing.costUsdNanos === null ? 1 : modelEntries > 0 ? unpriced / modelEntries : 0,
      cacheSavingsUsd: 0,
    },
  };
}

const nativeIdentity = Schema.decodeUnknownOption(
  Schema.fromJsonString(
    Schema.Tuple([
      Schema.String,
      Schema.String,
      Schema.Int.check(Schema.isBetween({ minimum: 0, maximum: 18 })),
    ]),
  ),
);
/** A native charge retains its currency, basis and precision; it never prices tokens. */
export function usageNativeCosts(
  report: UsageReport | null,
): readonly { readonly key: string; readonly value: string }[] {
  return Object.entries(report?.nativeCosts ?? {}).flatMap(([key, quantity]) => {
    const identity = Option.getOrNull(nativeIdentity(key));
    if (identity === null) return [];
    const [currency, basis, scale] = identity;
    const padded = quantity.padStart(scale + 1, "0");
    const decimal =
      scale === 0
        ? padded
        : `${padded.slice(0, -scale)}.${padded.slice(-scale)}`.replace(/\.?0+$/u, "");
    return [
      {
        key,
        value: `${formatUsageCurrency(Number(decimal), currency)} · ${basis === "provider-reported-estimate" ? "Agent-reported estimate" : "Agent-reported amount"}`,
      },
    ];
  });
}
