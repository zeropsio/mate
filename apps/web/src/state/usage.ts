/** HQ reports through the account store; this view never opens or reads a Mate. */
import { useMemo } from "react";
import { Atom } from "effect/reactivity";
import { agentUsage, agentUsageOwner, type AgentUsageRead } from "@t3tools/client-runtime/data";
import {
  EnvironmentId,
  type UsageReport,
  type UsageReportQuery,
  type UsageSummaryInput,
} from "@t3tools/contracts";
import type { MergedUsage, ModelTotals, ProviderTotals } from "@t3tools/shared/usageMerge";
import {
  useAccountDataOptional,
  useDetailDemand,
  useProjection,
} from "../zerops/ZeropsAccountData";
import { usePlatformCapabilities } from "../zerops/usePlatformCapabilities";
import { useZeropsSessionOptional } from "../zerops/ZeropsSessionProvider";
import type { UsageScope } from "../components/usage/usageDimensions";
import { usageReportQuery, usageReportTotals, usageTokensKnown } from "./usage.logic";

const READING: AgentUsageRead = { kind: "reading" };
const UNREAD = Atom.make<AgentUsageRead>(READING);
function useReport(query: UsageReportQuery, enabled: boolean) {
  const account = useAccountDataOptional();
  const owner = agentUsageOwner(query);
  useDetailDemand("agentUsage", undefined, enabled ? owner : null);
  const result = useProjection(
    agentUsage,
    !enabled || account?.orgId == null ? null : { orgId: account.orgId, owner },
    UNREAD,
  );
  return { result, refresh: () => account?.retryDetail({ family: "agentUsage", ownerId: owner }) };
}
const reportOf = (read: AgentUsageRead) => (read.kind === "read" ? read.report : null);
const sameGeneration = (left: UsageReport | null, right: UsageReport | null) =>
  left !== null &&
  right !== null &&
  left.generation.accounting === right.generation.accounting &&
  left.generation.access === right.generation.access &&
  left.generation.pricing === right.generation.pricing;
const matchedRead = (report: UsageReport | null, read: AgentUsageRead): AgentUsageRead =>
  read.kind === "read" && !sameGeneration(report, read.report) ? READING : read;
export function useAgentUsage(
  input: UsageSummaryInput,
  requestedScope: UsageScope,
  enabled = true,
  model?: Pick<ModelTotals, "provider" | "model">,
) {
  const canSeeOtherPeople = usePlatformCapabilities(null).manageOrganization;
  const viewerUserId = useZeropsSessionOptional()?.user?.id ?? null;
  const scope = canSeeOtherPeople ? requestedScope : { ...requestedScope, person: undefined };
  const reportEnabled = enabled && viewerUserId !== null;
  const query = {
    ...usageReportQuery(input, scope),
    ...(canSeeOtherPeople ? {} : { ownerUserId: viewerUserId }),
    ...(model === undefined ? {} : { provider: model.provider, model: model.model }),
  };
  const primary = useReport(query, reportEnabled);
  const overall = useReport(
    { ...query, appId: null, mateId: null, ownerUserId: canSeeOtherPeople ? null : viewerUserId },
    reportEnabled,
  );
  const models = useReport({ ...query, groupBy: "model" }, reportEnabled);
  const providers = useReport({ ...query, groupBy: "provider" }, reportEnabled);
  const periods = useReport(
    { ...query, groupBy: input.resolution === "hour" ? "hour" : "day" },
    reportEnabled,
  );
  const report = reportOf(primary.result);
  const sections = {
    models: matchedRead(report, models.result),
    providers: matchedRead(report, providers.result),
    periods: matchedRead(report, periods.result),
  };
  const merged = useMemo(
    () =>
      usageReportView(
        report,
        reportOf(sections.models),
        reportOf(sections.providers),
        reportOf(sections.periods),
        input.resolution === "hour",
      ),
    [report, sections.models, sections.providers, sections.periods, input.resolution],
  );
  return {
    canSeeOtherPeople,
    scope,
    merged,
    overall: useMemo(() => usageReportView(reportOf(overall.result)), [overall.result]),
    report,
    overallReport: reportOf(overall.result),
    sections,
    detailPending: Object.values(sections).some((read) => read.kind === "reading"),
    detailUnavailable: Object.values(sections).some((read) => read.kind === "unavailable"),
    read: primary.result,
    stale: primary.result.kind === "read" && primary.result.stale,
    refresh: () => {
      primary.refresh();
      overall.refresh();
      models.refresh();
      providers.refresh();
      periods.refresh();
    },
  };
}

/** Display aggregates only; permanent identity and deduplication remain at HQ. */
export function usageReportView(
  report: UsageReport | null,
  models: UsageReport | null = null,
  providers: UsageReport | null = null,
  periods: UsageReport | null = null,
  hourly = false,
): MergedUsage {
  const totals = usageReportTotals(report);
  const partial = (row: UsageReport["groups"][number]) =>
    row.unpricedModelEntries === undefined
      ? totals.costQuality.unpricedShare > 0
      : Number(row.unpricedModelEntries) > 0;
  const providerRows: ProviderTotals[] = (providers?.groups ?? []).flatMap((row) =>
    row.provider == null
      ? []
      : [
          {
            provider: row.provider,
            costKnown: row.costUsdNanos !== null,
            costPartial: partial(row),
            tokensKnown: usageTokensKnown(row.totals),
            costUsd: Number(row.costUsdNanos ?? 0) / 1e9,
            totalTokens: Number(row.totals.tokens),
            records: Number(row.totals.records),
            sessions: Number(row.totals.records),
            costShare:
              totals.costUsd > 0 ? Number(row.costUsdNanos ?? 0) / 1e9 / totals.costUsd : 0,
            tokenShare: totals.totalTokens > 0 ? Number(row.totals.tokens) / totals.totalTokens : 0,
          },
        ],
  );
  const modelRows: ModelTotals[] = (models?.groups ?? [])
    .flatMap((row) =>
      row.provider == null
        ? []
        : [
            {
              provider: row.provider,
              model: row.model ?? "Unknown model",
              costKnown: row.costUsdNanos !== null,
              costPartial: partial(row),
              tokensKnown: usageTokensKnown(row.totals),
              costUsd: Number(row.costUsdNanos ?? 0) / 1e9,
              totalTokens: Number(row.totals.tokens),
              tokens: {
                totalTokens: Number(row.totals.tokens),
                uncachedInputTokens: Number(row.totals.uncachedInput),
                cachedInputTokens: Number(row.totals.cachedInput),
                cacheCreationTokens: Number(row.totals.cacheCreation),
                outputTokens: Number(row.totals.output),
                reasoningTokens: Number(row.totals.reasoning),
              },
              unpricedTokens: Number(
                row.unpricedTokens ?? (row.costUsdNanos === null ? row.totals.tokens : 0),
              ),
              records: Number(row.totals.records),
              unpricedRecords: Number(
                row.unpricedModelEntries ?? (row.costUsdNanos === null ? row.totals.records : 0),
              ),
              costShare:
                totals.costUsd > 0 ? Number(row.costUsdNanos ?? 0) / 1e9 / totals.costUsd : 0,
              tokenShare:
                totals.totalTokens > 0 ? Number(row.totals.tokens) / totals.totalTokens : 0,
            },
          ],
    )
    .sort((a, b) => b.costUsd - a.costUsd || b.totalTokens - a.totalTokens);
  const buckets = new Map<
    string,
    {
      day: string;
      hourStart: string;
      costUsd: number;
      costKnown: boolean;
      costPartial: boolean;
      totalTokens: number;
      byProvider: Map<
        ProviderTotals["provider"],
        {
          costUsd: number;
          totalTokens: number;
          costKnown: boolean;
          costPartial: boolean;
          tokensKnown: boolean;
        }
      >;
    }
  >();
  for (const row of periods?.groups ?? []) {
    if (row.period === undefined || row.provider === undefined) continue;
    const bucket = buckets.get(row.period) ?? {
      day: row.period.slice(0, 10),
      hourStart: row.period,
      costUsd: 0,
      costKnown: false,
      costPartial: false,
      totalTokens: 0,
      byProvider: new Map(),
    };
    const costUsd = Number(row.costUsdNanos ?? 0) / 1e9;
    const totalTokens = Number(row.totals.tokens);
    bucket.costUsd += costUsd;
    bucket.costKnown ||= row.costUsdNanos !== null;
    bucket.costPartial ||= partial(row);
    bucket.totalTokens += totalTokens;
    bucket.byProvider.set(row.provider, {
      costUsd,
      totalTokens,
      costKnown: row.costUsdNanos !== null,
      costPartial: partial(row),
      tokensKnown: usageTokensKnown(row.totals),
    });
    buckets.set(row.period, bucket);
  }
  const periodRows = [...buckets.values()].sort((a, b) => a.hourStart.localeCompare(b.hourStart));
  const byEnvironment = (report?.groups ?? []).map((row) => ({
    environmentId: EnvironmentId.make(row.key),
    costKnown: row.costUsdNanos !== null,
    costPartial: partial(row),
    tokensKnown: usageTokensKnown(row.totals),
    costUsd: Number(row.costUsdNanos ?? 0) / 1e9,
    totalTokens: Number(row.totals.tokens),
    records: Number(row.totals.records),
    unpricedRecords: Number(
      row.unpricedModelEntries ?? (row.costUsdNanos === null ? row.totals.records : 0),
    ),
    sessions: Number(row.totals.records),
    costShare: totals.costUsd > 0 ? Number(row.costUsdNanos ?? 0) / 1e9 / totals.costUsd : 0,
    tokenShare: totals.totalTokens > 0 ? Number(row.totals.tokens) / totals.totalTokens : 0,
    providers: [],
  }));
  return {
    ...totals,
    categoryCost: { input: 0, cacheRead: 0, cacheWrite: 0, output: 0, unsplit: totals.costUsd },
    speedCost: { standard: 0, fast: 0, ultrafast: 0, premium: 0 },
    models: modelRows,
    providers: providerRows,
    daily: hourly ? [] : periodRows.map(({ hourStart: _hourStart, ...day }) => day),
    hourly: hourly ? periodRows : [],
    byEnvironment,
    contributingEnvironments: byEnvironment.map((row) => row.environmentId),
    duplicateSources: [],
    contractMismatches: [],
  };
}
