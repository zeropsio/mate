import { useHourClock } from "../../hooks/useHourClock";
import type { UsageProviderKind } from "@t3tools/contracts";
import { useMemo, useState } from "react";

import type { DailyTotals, HourlyTotals } from "@t3tools/shared/usageMerge";
import {
  formatDayShort,
  formatHourShort,
  formatDateTimeShort,
  formatTokens,
  formatUsageTokens,
  formatUsd,
  formatUsdTick,
  formatUsageCost,
} from "@t3tools/shared/usageFormat";
import {
  ChartAxis,
  ChartReadout,
  ChartReadoutRow,
  Legend,
  LegendItem,
  useChartMarks,
} from "~/components/ui/chart";
import { Text } from "~/components/ui/text";
import {
  Popover,
  PopoverCreateHandle,
  PopoverPopup,
  PopoverTrigger,
} from "~/components/ui/popover";
import { PROVIDER_ORDER, PROVIDER_PRESENTATION } from "./usageProviders";

const VIEW_WIDTH = 960;
const VIEW_HEIGHT = 260;
const TICK_COUNT = 4;
const PLOT_TOP = 8;
/** A period's bar: most of its column, never a slab where the periods are few. */
const BAR_SHARE = 0.76;
const BAR_MOST = 40;

export type UsageChartMetric = "tokens" | "cost";

interface UsageProviderChartProps {
  readonly providers: readonly UsageProviderKind[];
  readonly days: readonly string[];
  readonly daily: readonly DailyTotals[];
  readonly hours: readonly string[];
  readonly hourly: readonly HourlyTotals[];
  readonly metric: UsageChartMetric;
  readonly resolution: "day" | "hour";
  readonly timeZone: string;
}

/** Recorded period values shared by the marks and period readout. */
interface DayColumn {
  readonly bands: readonly {
    readonly provider: UsageProviderKind;
    readonly value: number | null;
  }[];
  readonly total: number | null;
}

function valueFor(
  totals: DailyTotals | HourlyTotals | undefined,
  provider: UsageProviderKind,
  metric: UsageChartMetric,
): number | null {
  const entry = totals?.byProvider.get(provider);
  if (entry === undefined) return null;
  return metric === "tokens" ? entry.totalTokens : entry.costKnown === false ? null : entry.costUsd;
}

function buildPeriodColumns(
  periods: readonly string[],
  byPeriod: ReadonlyMap<string, DailyTotals | HourlyTotals>,
  metric: UsageChartMetric,
): readonly DayColumn[] {
  return periods.map((period) => {
    const entry = byPeriod.get(period);
    const bands = PROVIDER_ORDER.map((provider) => ({
      provider,
      value: valueFor(entry, provider, metric),
    }));
    return {
      bands,
      total:
        entry === undefined
          ? null
          : bands.some((band) => band.value !== null)
            ? bands.reduce((sum, band) => sum + (band.value ?? 0), 0)
            : null,
    };
  });
}

/** A value axis up to the peak in even, round steps. */
export function niceScale(peak: number, count: number): { max: number; ticks: readonly number[] } {
  if (peak <= 0) return { max: 0, ticks: [0] };

  const rawStep = peak / count;
  const magnitude = 10 ** Math.floor(Math.log10(rawStep));
  const normalized = rawStep / magnitude;
  const step = (normalized > 5 ? 10 : normalized > 2 ? 5 : normalized > 1 ? 2 : 1) * magnitude;

  const max = Math.ceil(peak / step) * step;
  const ticks: number[] = [];
  for (let value = 0; value <= max + step * 1e-6; value += step) ticks.push(value);
  return { max, ticks };
}

export function UsageProviderChart({
  providers,
  days,
  daily,
  hours,
  hourly,
  metric,
  resolution,
  timeZone,
}: UsageProviderChartProps) {
  const clock = useHourClock();
  const periods = resolution === "hour" ? hours : days;
  const byPeriod = useMemo(
    () =>
      resolution === "hour"
        ? new Map(hourly.map((entry) => [entry.hourStart, entry]))
        : new Map(daily.map((entry) => [entry.day, entry])),
    [daily, hourly, resolution],
  );
  const [handle] = useState(() => PopoverCreateHandle<number>());
  const [shown, setShown] = useState<string | null>(null);
  const mark = useChartMarks({ handle, count: periods.length });

  const { ticks, stepX, toY, series } = useMemo(() => {
    const columns = buildPeriodColumns(periods, byPeriod, metric);
    const peak = columns.reduce((max, column) => Math.max(max, column.total ?? 0), 0);
    const hasValues = columns.some((column) => column.total !== null);
    const scale = niceScale(peak === 0 && hasValues ? 1 : peak, TICK_COUNT);
    return {
      series: columns,
      stepX: periods.length === 0 ? 0 : VIEW_WIDTH / periods.length,
      ticks: scale.ticks,
      toY: (value: number) =>
        scale.max === 0
          ? VIEW_HEIGHT
          : VIEW_HEIGHT - (value / scale.max) * (VIEW_HEIGHT - PLOT_TOP),
    };
  }, [byPeriod, metric, periods]);

  const format = metric === "tokens" ? formatTokens : formatUsd;
  /** Each agent shown, with its name, its mark and its colour. */
  const agents = providers.map((provider) => ({ provider, ...PROVIDER_PRESENTATION[provider] }));

  const formatPeriod = (period: string) =>
    resolution === "hour" ? formatHourShort(period, clock, timeZone) : formatDayShort(period);
  const formatTooltipPeriod = (period: string) =>
    resolution === "hour"
      ? formatDateTimeShort(period, clock, timeZone)
      : `${formatDayShort(period)} · UTC day`;
  const providerValue = (period: string, provider: UsageProviderKind) => {
    const row = byPeriod.get(period)?.byProvider.get(provider);
    return row === undefined
      ? "No data"
      : metric === "cost"
        ? formatUsageCost(row)
        : formatUsageTokens(row);
  };
  const periodTotal = (period: string, column: DayColumn | undefined) =>
    byPeriod.has(period) !== true
      ? "No data"
      : column?.total == null
        ? "Unpriced"
        : metric === "cost"
          ? formatUsageCost(byPeriod.get(period)!)
          : format(column.total);
  const middle = periods[Math.floor(periods.length / 2)];
  const axis = [periods[0], middle, periods[periods.length - 1]].map((period) =>
    period === undefined ? "" : formatPeriod(period),
  );

  return (
    <div className="flex flex-col gap-1">
      <Popover
        handle={handle}
        onOpenChange={(open, { trigger }) =>
          setShown((open && trigger?.getAttribute("data-period")) || null)
        }
      >
        {({ payload }) => {
          const period = payload === undefined ? undefined : periods[payload];
          return period === undefined || payload === undefined ? null : (
            <PopoverPopup
              className="pointer-events-none"
              initialFocus={false}
              collisionPadding={8}
              side="top"
              // With no room over the plot it opens under it, clear of the days' names.
              sideOffset={({ side }) => (side === "bottom" ? 24 : 4)}
              variant="tooltip"
            >
              <ChartReadout title={formatTooltipPeriod(period)}>
                {agents.map(({ provider, label, mark: Mark }) => (
                  <ChartReadoutRow
                    key={provider}
                    label={label}
                    mark={<Mark aria-hidden className="size-3 shrink-0" />}
                    value={providerValue(period, provider)}
                  />
                ))}
                {/* One provider is its own total. */}
                {providers.length < 2 ? null : (
                  <ChartReadoutRow
                    label={metric === "cost" ? "Priced cost" : "Total"}
                    total
                    value={periodTotal(period, series[payload])}
                  />
                )}
              </ChartReadout>
            </PopoverPopup>
          );
        }}
      </Popover>
      <div className="flex gap-2">
        {/* Axis labels sit outside the plot so they stay aligned to gridlines. */}
        <div className="relative h-56 w-14 shrink-0">
          {ticks.map((tick) => (
            <Text
              key={tick}
              className="absolute right-0 -translate-y-1/2"
              style={{ top: `${(toY(tick) / VIEW_HEIGHT) * 100}%` }}
              variant="meta"
            >
              {tick === 0 ? "0" : metric === "cost" ? formatUsdTick(tick) : formatTokens(tick)}
            </Text>
          ))}
        </div>

        <div className="relative h-56 flex-1">
          <svg
            className="h-full w-full"
            viewBox={`0 0 ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
            preserveAspectRatio="none"
            role="group"
            aria-label={`${resolution === "hour" ? "Hourly" : "Daily"} ${metric === "tokens" ? "processed tokens" : "cost"} by coding agent`}
          >
            {ticks.map((tick) => {
              const y = toY(tick);
              return (
                <line
                  key={tick}
                  x1={0}
                  x2={VIEW_WIDTH}
                  y1={y}
                  y2={y}
                  stroke="currentColor"
                  strokeWidth={1}
                  className="text-border"
                  vectorEffect="non-scaling-stroke"
                />
              );
            })}

            {periods.map((period, index) => {
              const width = Math.min(BAR_MOST, stepX * BAR_SHARE);
              let below = 0;
              return (
                <g key={period} opacity={shown === null || shown === period ? 1 : 0.5}>
                  {agents.map(({ provider, color }) => {
                    const value = series[index]?.bands.find(
                      (band) => band.provider === provider,
                    )?.value;
                    if (value == null || value === 0) return null;
                    const height = Math.max(2, VIEW_HEIGHT - toY(value));
                    below += height;
                    return (
                      <rect
                        key={provider}
                        data-usage-value={value}
                        x={(index + 0.5) * stepX - width / 2}
                        y={VIEW_HEIGHT - below}
                        width={width}
                        height={height}
                        fill={color}
                      />
                    );
                  })}
                </g>
              );
            })}
          </svg>
          {/* Each period's target, over its column: hovered, focused by keyboard or tapped, it opens the
              one readout and dims the others. */}
          <div className="absolute inset-0 flex">
            {periods.map((period, index) => (
              <PopoverTrigger
                aria-label={`${formatTooltipPeriod(period)}; ${metric === "tokens" ? "processed tokens" : "cost"}; ${agents.map(({ provider, label }) => `${label}: ${providerValue(period, provider)}`).join("; ")}`}
                className="h-full min-w-0 flex-1"
                data-period={period}
                delay={0}
                handle={handle}
                key={period}
                openOnHover
                payload={index}
                render={<div />}
                {...mark(index)}
              />
            ))}
          </div>
        </div>
      </div>

      <ChartAxis className="ms-16" labels={axis} />
      {providers.length < 2 ? null : (
        <Legend className="ms-16 mt-3">
          {agents.map(({ provider, color, label }) => (
            <LegendItem color={color} key={provider} label={label} />
          ))}
        </Legend>
      )}
    </div>
  );
}
