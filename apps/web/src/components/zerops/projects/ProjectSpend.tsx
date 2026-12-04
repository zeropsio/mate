/** The daily spend chart shown in Billing. */
import { useState } from "react";

import { ChartReadout, ChartReadoutRow } from "~/components/ui/chart";
import {
  Tooltip,
  TooltipCreateHandle,
  TooltipPopup,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";

import { formatUsd, spendBarPx, tooltipDay, type SpendSeries } from "./projectSpend.logic";

const COMPUTE_FILL = "bg-spend-compute";
const TOKENS_FILL = "bg-spend-tokens";

/** Billing's 30 days are drawn at a fixed height, with one column per day. */
export const PAGE_BARS = { height: 88, bar: "w-[calc(100%-5px)]", radius: "rounded-t-mark" };

/** Between a day's two segments. */
const SEGMENT_GAP = 2;

/** One bar a day, compute under tokens, and a tooltip per bar with the day's split. */
export function SpendBars({
  series,
  geometry: { height, bar, radius },
}: {
  readonly series: SpendSeries;
  readonly geometry: typeof PAGE_BARS;
}) {
  const scale = series.maxUsd > 0 ? (height - SEGMENT_GAP) / series.maxUsd : 0;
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
        className="relative flex w-full items-end"
        style={{ height }}
      >
        {series.days.map((row, at) => {
          const computeSize = spendBarPx(row.computeUsd, scale);
          const tokensSize = spendBarPx(row.tokensUsd, scale);
          const computeDrawn = row.computeUsd > 0 && computeSize !== 0;
          const tokensDrawn = row.tokensUsd > 0 && tokensSize !== 0;
          const isToday = at === series.todayIndex;
          return (
            <TooltipTrigger
              key={row.day}
              handle={handle}
              payload={at}
              delay={0}
              render={<div />}
              className="flex h-full min-w-0 flex-1 flex-col-reverse items-center"
            >
              {row.totalUsd === 0 ? (
                // Every day keeps its slot visible, so the plot reads as 30 days to today.
                <span className={cn("h-0.5 bg-border", bar)} />
              ) : (
                <span
                  className={cn("flex flex-col-reverse", bar, isToday && "opacity-55")}
                  style={{ gap: computeDrawn && tokensDrawn ? SEGMENT_GAP : 0 }}
                >
                  {computeDrawn ? (
                    <span
                      className={cn("block flex-none", COMPUTE_FILL, !tokensDrawn && radius)}
                      style={{ height: computeSize }}
                    />
                  ) : null}
                  {tokensDrawn ? (
                    <span
                      className={cn("block flex-none", TOKENS_FILL, radius)}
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
