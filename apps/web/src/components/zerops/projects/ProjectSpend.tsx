/**
 * A project's spend over the last 30 days, a row of its page's side column: the figure, what it is
 * a day, and a bar a day. Each day stacks compute (Zerops) under model tokens (the organization's
 * key); a bar's tooltip says the day's split. Nothing shows, and no room is kept, when either half
 * cannot be read.
 */
import {
  agentUsage,
  agentUsageOwner,
  computeSpend,
  dayIn,
  type AgentUsageRead,
  type ComputeSpendRead,
} from "@t3tools/client-runtime/data";
import { Atom } from "effect/reactivity";
import { useMemo, useState } from "react";

import { Card } from "~/components/ui/card";
import { ChartReadout, ChartReadoutRow } from "~/components/ui/chart";
import { Loading } from "~/components/ui/loading";
import { Skeleton } from "~/components/ui/skeleton";
import {
  Tooltip,
  TooltipCreateHandle,
  TooltipPopup,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import { useAccountOrgId, useDetailDemand, useProjection } from "~/zerops/accountData";
import { useNowMs } from "~/zerops/useNowMs";
import { useZeropsRegistry } from "~/zerops/useZeropsRegistry";

import { SetupRow } from "../project/SetupCard";
import { spendDaily } from "../project/projectSetup.logic";
import {
  automatedMonthQuery,
  automatedSpendByMate,
  formatUsd,
  moneyParts,
  spendBarPx,
  spendProjectIdsOf,
  spendPartsOf,
  spendSplit,
  spendState,
  tokenSpendQuery,
  tooltipDay,
  type SpendPart,
  type SpendSeries,
  type SpendState,
} from "./projectSpend.logic";
import { Text } from "~/components/ui/text";

const READING_COMPUTE = Atom.make<ComputeSpendRead>({ kind: "reading" });
const READING_TOKENS = Atom.make<AgentUsageRead>({ kind: "reading" });

interface ProjectSpendInput {
  /** The HQ application: whose automated Mates' tokens count, and whose projects' compute. */
  readonly appId: string;
}

/**
 * The project's spend as the data layer reads it: billing's days over the projects HQ places in
 * it, joined with HQ's tokens, and where it went (`spendSplit`). Until HQ names those projects
 * nothing is summed: none named yet is no project with no spend.
 */
function useProjectSpend({ appId }: ProjectSpendInput): {
  readonly state: SpendState;
  readonly split: ReadonlyArray<SpendPart> | undefined;
} {
  const { registry, loading } = useZeropsRegistry();
  const placed = registry.groups.find((group) => group.groupId === appId)?.projects;
  const parts = useMemo(
    () => spendPartsOf(loading ? undefined : (placed ?? NO_PROJECTS)),
    [loading, placed],
  );
  const projectIds = useMemo(
    () => (parts === undefined ? undefined : spendProjectIdsOf(parts)),
    [parts],
  );
  const orgId = useAccountOrgId();
  const timeZone = useMemo(() => new Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  // The day the screen opened on: a new day's window comes with the next screen.
  const now = useNowMs(false);
  const [today] = useState(() => dayIn(now, timeZone));
  const owner = useMemo(
    () => agentUsageOwner(tokenSpendQuery(appId, today, timeZone)),
    [appId, today, timeZone],
  );
  useDetailDemand("projectSpend", undefined, orgId);
  useDetailDemand("agentUsage", undefined, owner);
  const compute = useProjection(
    computeSpend,
    orgId === null || projectIds === undefined ? null : { orgId, projectIds },
    READING_COMPUTE,
  );
  const tokens = useProjection(
    agentUsage,
    orgId === null ? null : { orgId, owner },
    READING_TOKENS,
  );
  const production = useProjection(
    computeSpend,
    orgId === null || parts === undefined || parts.production.length === 0
      ? null
      : { orgId, projectIds: parts.production },
    READING_COMPUTE,
  );
  const stages = useProjection(
    computeSpend,
    orgId === null || parts === undefined || parts.stages.length === 0
      ? null
      : { orgId, projectIds: parts.stages },
    READING_COMPUTE,
  );
  // No organization shown: nothing is read, so nothing is drawn and no room is kept.
  return useMemo(() => {
    const state = orgId === null ? NO_SPEND : spendState(compute, tokens, today);
    return {
      state,
      split:
        state.kind === "loaded" && parts !== undefined
          ? spendSplit(parts, production, stages, state.series)
          : undefined,
    };
  }, [orgId, compute, tokens, today, parts, production, stages]);
}

const NO_SPEND: SpendState = { kind: "unknown" };
const NO_PROJECTS: ReadonlyArray<never> = [];

/** "$64" at the figure's size, ".30" smaller and quiet. */
function Money({ usd }: { readonly usd: number }) {
  const { whole, cents } = moneyParts(usd);
  return (
    <span className="text-title font-semibold tabular-nums tracking-tight text-foreground">
      {whole}
      <span className="text-emphasis font-medium text-muted-foreground">{cents}</span>
    </span>
  );
}

const COMPUTE_FILL = "bg-spend-compute";
const TOKENS_FILL = "bg-spend-tokens";

interface BarsGeometry {
  /** The plot's height, in pixels; `null`: as tall as the room its box gives it. */
  readonly height: number | null;
  /** A bar's width inside its slot: the slot's leftover is the gap between bars. */
  readonly bar: string;
  /** A slot's width; `null` shares the plot's width out evenly. */
  readonly slot: number | null;
  readonly radius: string;
}

/** A bar a day, the plot's width shared out evenly. */
const BARS = {
  bar: "w-[calc(100%-5px)]",
  slot: null,
  radius: "rounded-t-mark",
} satisfies Omit<BarsGeometry, "height">;
/** The bars at a page's height: billing's 30 days, read at a glance. */
export const PAGE_BARS = { ...BARS, height: 88 } satisfies BarsGeometry;
/** The same bars filling a panel: the project page's Spend, beside the setup's facts. */
const PANEL_BARS: BarsGeometry = { ...BARS, height: null };

/** Between a day's two segments. */
const SEGMENT_GAP = 2;

/** One bar a day, compute under tokens, and a tooltip per bar with the day's split. */
export function SpendBars({
  series,
  geometry,
  monochrome = false,
}: {
  readonly series: SpendSeries;
  readonly geometry: BarsGeometry;
  readonly monochrome?: boolean;
}) {
  const { height } = geometry;
  const scale = height !== null && series.maxUsd > 0 ? (height - SEGMENT_GAP) / series.maxUsd : 0;
  // A plot with a height sizes its bars in pixels; one that fills its room, as shares of it.
  const sizeOf = (usd: number): number | string =>
    height !== null
      ? spendBarPx(usd, scale)
      : usd > 0 && series.maxUsd > 0
        ? `${String(Math.max(2, (usd / series.maxUsd) * 100))}%`
        : 0;
  const today = series.todayIndex >= 0 ? series.days[series.todayIndex]?.day : undefined;
  const [handle] = useState(() => TooltipCreateHandle<number>());
  return (
    <>
      <Tooltip handle={handle}>
        {({ payload }) => {
          const row = payload === undefined ? undefined : series.days[payload];
          return row === undefined ? null : (
            <TooltipPopup variant="rich" side="top">
              <ChartReadout title={tooltipDay(row.day, today ?? "")}>
                <ChartReadoutRow
                  color="var(--color-spend-compute)"
                  label="Compute"
                  value={formatUsd(row.computeUsd)}
                />
                <ChartReadoutRow
                  color="var(--color-spend-tokens)"
                  label="Model tokens"
                  value={formatUsd(row.tokensUsd)}
                />
              </ChartReadout>
            </TooltipPopup>
          );
        }}
      </Tooltip>
      <div
        role="img"
        aria-label={`Daily spend, last ${String(series.days.length)} days: compute ${formatUsd(series.computeUsd)}, model tokens ${formatUsd(series.tokensUsd)}`}
        className={cn(
          "relative flex items-end",
          geometry.slot === null ? "w-full" : "shrink-0",
          height === null && "min-h-12 flex-1 pt-0.5",
        )}
        style={height === null ? undefined : { height }}
      >
        {series.days.map((row, at) => {
          const computeSize = sizeOf(monochrome ? row.totalUsd : row.computeUsd);
          const tokensSize = monochrome ? 0 : sizeOf(row.tokensUsd);
          const computeDrawn = (monochrome ? row.totalUsd : row.computeUsd) > 0;
          const tokensDrawn = !monochrome && row.tokensUsd > 0;
          const isToday = at === series.todayIndex;
          return (
            <TooltipTrigger
              key={row.day}
              handle={handle}
              payload={at}
              delay={0}
              render={<div />}
              className={cn(
                "flex h-full flex-col-reverse items-center",
                geometry.slot === null && "min-w-0 flex-1",
              )}
              style={geometry.slot === null ? undefined : { width: geometry.slot }}
            >
              {row.totalUsd === 0 ? (
                // Every day keeps its slot visible, so the plot reads as 30 days to today.
                <span className={cn("h-0.5 bg-border", geometry.bar)} />
              ) : (
                <span
                  className={cn(
                    "flex flex-col-reverse",
                    geometry.bar,
                    height === null && "h-full",
                    isToday && "opacity-55",
                  )}
                  style={{ gap: computeDrawn && tokensDrawn ? SEGMENT_GAP : 0 }}
                >
                  {computeDrawn ? (
                    <span
                      className={cn(
                        "block flex-none",
                        COMPUTE_FILL,
                        !tokensDrawn && geometry.radius,
                      )}
                      style={{ height: computeSize }}
                    />
                  ) : null}
                  {tokensDrawn ? (
                    <span
                      className={cn("block flex-none", TOKENS_FILL, geometry.radius)}
                      style={{ height: tokensSize }}
                    />
                  ) : null}
                </span>
              )}
            </TooltipTrigger>
          );
        })}
      </div>
    </>
  );
}

/** The chart's two fills, named once at the panel label's end. */
function SpendLegend({ series }: { readonly series: SpendSeries }) {
  const kinds = [
    { label: "Compute", fill: COMPUTE_FILL, usd: series.computeUsd },
    { label: "Model tokens", fill: TOKENS_FILL, usd: series.tokensUsd },
  ].filter((kind) => kind.usd > 0);
  return (
    <span className="flex items-center gap-3" data-zerops-surface="project-spend-legend">
      {kinds.map((kind) => (
        <Text className="inline-flex items-center gap-1.5" key={kind.label} variant="meta">
          <span aria-hidden="true" className={cn("size-1.5 rounded-full", kind.fill)} />
          {kind.label}
        </Text>
      ))}
    </span>
  );
}

/**
 * The project page's Spend panel: the 30-day figure and what it is a day, a bar a day as tall as
 * the panel leaves — each bar's tooltip the day's split, its two fills named at the label's end —
 * and under the bars where it went. Holds its room while read; not drawn where it is unknown.
 */
export function ProjectSpendRowView({
  state,
  split,
}: {
  readonly state: SpendState;
  /** Where it went: production, the stages, the Mates — the same projects the figure sums. */
  readonly split?: ReadonlyArray<SpendPart> | undefined;
}) {
  if (state.kind === "unknown") return null;
  if (state.kind === "loading")
    return (
      <SetupRow busy label="Spend" surface="project-spend">
        <Skeleton className="h-7 w-40" />
        <Skeleton className="min-h-12 w-full flex-1" />
      </SetupRow>
    );
  const { series } = state;
  return (
    <SetupRow
      action={series.totalUsd === 0 ? undefined : <SpendLegend series={series} />}
      label="Spend"
      surface="project-spend"
    >
      {series.totalUsd === 0 ? (
        <Text render={<p />} variant="remark">
          No spend in the last 30 days
        </Text>
      ) : (
        <>
          <p className="flex h-7 min-w-0 flex-wrap items-baseline gap-x-2">
            <Money usd={series.totalUsd} />
            <Text variant="meta">{spendDaily(series.averageUsd, series.days.length)}</Text>
          </p>
          <SpendBars geometry={PANEL_BARS} series={series} />
          <SpendSplit parts={split} />
        </>
      )}
    </SetupRow>
  );
}

/**
 * What each of the project's automated Mates spent this month, by its project
 * (`automatedSpendByMate`), read while `shown`: the project page has automated Mates to say it of.
 */
export function useAutomatedSpend(
  appId: string,
  shown: boolean,
): ReadonlyMap<string, number> | undefined {
  const orgId = useAccountOrgId();
  const timeZone = useMemo(() => new Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  // The moment the screen opened on: a new month's window comes with the next screen.
  const [openedMs] = useState(() => Date.now());
  const owner = useMemo(
    () => agentUsageOwner(automatedMonthQuery(appId, openedMs, timeZone)),
    [appId, openedMs, timeZone],
  );
  useDetailDemand("agentUsage", undefined, shown ? owner : null);
  const read = useProjection(
    agentUsage,
    orgId === null || !shown ? null : { orgId, owner },
    READING_TOKENS,
  );
  return useMemo(() => automatedSpendByMate(read), [read]);
}

function SpendSplit({ parts }: { readonly parts: ReadonlyArray<SpendPart> | undefined }) {
  if (parts === undefined) return null;
  return (
    <dl className="m-0 grid grid-cols-3 gap-x-4" data-zerops-surface="project-spend-split">
      {parts.map((part) => (
        <div className="grid min-w-0 gap-0.5" key={part.label}>
          <Text render={<dt />} variant="meta">
            {part.label}
          </Text>
          <dd className="m-0 text-body leading-5 tabular-nums text-foreground">
            {formatUsd(part.usd)}
          </dd>
        </div>
      ))}
    </dl>
  );
}

/** The figure, its bars and where it went, as reading lines at the heights they land in. */
function SpendStandIn() {
  return (
    <Loading label="Spend" shape="lines">
      <div className="grid gap-3">
        <span className="flex h-7 items-center">
          <Skeleton className="h-5 w-24" surface="card" />
        </span>
        <Skeleton className="h-12 w-full" surface="card" />
        <div className="grid h-9.5 grid-cols-3 gap-x-4">
          {["production", "stages", "mates"].map((part) => (
            <div className="grid content-center gap-2" key={part}>
              <Skeleton className="h-2.5 w-14" surface="card" />
              <Skeleton className="h-3 w-12" surface="card" />
            </div>
          ))}
        </div>
      </div>
    </Loading>
  );
}

export function ProjectOverviewSpend(input: ProjectSpendInput) {
  const { state, split } = useProjectSpend(input);
  return (
    <Card className="min-w-0" size="md" data-zerops-surface="overview-spend">
      {state.kind === "loaded" ? (
        state.series.totalUsd === 0 ? (
          <Text render={<p />} variant="remark">
            No spend in the last 30 days
          </Text>
        ) : (
          <>
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2">
              <Money usd={state.series.totalUsd} />
              <Text variant="meta">
                {spendDaily(state.series.averageUsd, state.series.days.length)}
              </Text>
            </div>
            <SpendBars geometry={{ ...BARS, height: 48 }} monochrome series={state.series} />
            <SpendSplit parts={split} />
          </>
        )
      ) : state.kind === "loading" ? (
        <SpendStandIn />
      ) : (
        <Text render={<p />} variant="remark">
          Spend is unavailable.
        </Text>
      )}
    </Card>
  );
}
