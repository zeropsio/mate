/**
 * The single view the usage page renders, merged from the usage summaries.
 *
 * @module usageMerge
 */
import type { EnvironmentId, UsageProviderKind, UsageTokenTotals } from "@t3tools/contracts";

export interface ProviderTotals {
  readonly costKnown?: boolean;
  readonly costPartial?: boolean;
  /** False when every turn in the row reported no tokens: its count is unknown, not zero. */
  readonly tokensKnown?: boolean;
  readonly provider: UsageProviderKind;
  readonly costUsd: number;
  readonly totalTokens: number;
  readonly records: number;
  readonly sessions: number;
  readonly costShare: number;
  readonly tokenShare: number;
}

export interface ModelTotals {
  readonly costKnown?: boolean;
  readonly costPartial?: boolean;
  /** False when every turn in the row reported no tokens: its count is unknown, not zero. */
  readonly tokensKnown?: boolean;
  readonly model: string;
  readonly provider: UsageProviderKind;
  readonly costUsd: number;
  readonly totalTokens: number;
  readonly tokens: UsageTokenTotals;
  readonly records: number;
  /**
   * Records whose tokens are counted here but which contributed nothing to
   * `costUsd`. When it equals `records` the cost is unknown, not zero.
   */
  readonly unpricedRecords: number;
  /**
   * Tokens with no known rates, which a custom price would cover. A cell that
   * mixes these with reported costs counts its tokens by record share.
   */
  readonly unpricedTokens: number;
  readonly costShare: number;
  readonly tokenShare: number;
}

/**
 * A model whose every record lacked rates has an unknown cost, not a zero one.
 * Clients must not present its `costUsd` as a real dollar figure.
 */
export function isModelCostUnknown(model: ModelTotals): boolean {
  return model.costKnown === false || (model.records > 0 && model.unpricedRecords >= model.records);
}

export interface DailyTotals {
  readonly costKnown?: boolean;
  readonly costPartial?: boolean;
  readonly day: string;
  readonly costUsd: number;
  readonly totalTokens: number;
  readonly byProvider: ReadonlyMap<
    UsageProviderKind,
    {
      costUsd: number;
      totalTokens: number;
      costKnown?: boolean;
      costPartial?: boolean;
      tokensKnown?: boolean;
    }
  >;
}

export interface HourlyTotals {
  readonly costKnown?: boolean;
  readonly costPartial?: boolean;
  readonly day: string;
  readonly hourStart: string;
  readonly costUsd: number;
  readonly totalTokens: number;
  readonly byProvider: ReadonlyMap<
    UsageProviderKind,
    {
      costUsd: number;
      totalTokens: number;
      costKnown?: boolean;
      costPartial?: boolean;
      tokensKnown?: boolean;
    }
  >;
}

export interface CostQuality {
  readonly providerReportedShare: number;
  readonly modelPricedShare: number;
  readonly unpricedShare: number;
  readonly cacheSavingsUsd: number;
}

/**
 * `costUsd` by token category. `unsplit` is cost no rates could split,
 * including all cost from servers that predate the split.
 */
export interface CategoryCost {
  readonly input: number;
  readonly cacheRead: number;
  readonly cacheWrite: number;
  readonly output: number;
  readonly unsplit: number;
}

/** `costUsd` by request speed. Servers that predate speeds count as standard. */
export interface SpeedCost {
  readonly standard: number;
  readonly fast: number;
  readonly ultrafast: number;
  /** What fast and ultrafast requests cost above the standard rate. */
  readonly premium: number;
}

/** One environment's own share of the merge, after de-duplication. */
export interface EnvironmentTotals {
  readonly costKnown?: boolean;
  readonly costPartial?: boolean;
  /** False when every turn in the row reported no tokens: its count is unknown, not zero. */
  readonly tokensKnown?: boolean;
  readonly environmentId: EnvironmentId;
  readonly costUsd: number;
  readonly totalTokens: number;
  readonly records: number;
  readonly unpricedRecords: number;
  readonly sessions: number;
  /** Of the merged `costUsd`; 0 when that total is 0. */
  readonly costShare: number;
  /** Of the merged `totalTokens`; 0 when that total is 0. */
  readonly tokenShare: number;
  /** Providers with buckets in this environment, costliest first. */
  readonly providers: readonly UsageProviderKind[];
}

export interface UsageContractMismatch {
  readonly environmentId: EnvironmentId;
  readonly direction: "serverBehind" | "clientBehind";
  readonly contractVersion: number;
}

export interface MergedUsage {
  readonly costUsd: number;
  readonly uncachedInputTokens: number;
  readonly cachedInputTokens: number;
  readonly cacheCreationTokens: number;
  readonly outputTokens: number;
  readonly reasoningTokens: number;
  readonly totalTokens: number;
  readonly records: number;
  readonly sessions: number;
  readonly providers: readonly ProviderTotals[];
  readonly models: readonly ModelTotals[];
  readonly daily: readonly DailyTotals[];
  readonly hourly: readonly HourlyTotals[];
  readonly costQuality: CostQuality;
  readonly categoryCost: CategoryCost;
  readonly speedCost: SpeedCost;
  /** Environments whose data was dropped as a duplicate of another's. */
  readonly duplicateSources: readonly string[];
  readonly contributingEnvironments: readonly EnvironmentId[];
  /**
   * Each contributing environment's own share, after de-duplication; incompatible and
   * fully-duplicate environments are absent. Sorted by cost desc, then tokens desc.
   */
  readonly byEnvironment: readonly EnvironmentTotals[];
  readonly contractMismatches: readonly UsageContractMismatch[];
}
