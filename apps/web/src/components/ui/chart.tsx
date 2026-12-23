import { type FocusEvent, type KeyboardEvent, type ReactNode, useId, useState } from "react";

import { cn } from "~/lib/utils";

import { Text } from "./text";

/**
 * The categorical series palette, in the order a chart hands it out: the first series takes
 * `series-1`, the next `series-2`, never cycled past eight (a ninth folds into "Other"). Each slot
 * is its own token, stepped per appearance and checked as a set for colour-blind separation, so a
 * chart that names a series by its slot reads the same in light and dark.
 */
const SERIES_COLORS = [
  "var(--color-series-1)",
  "var(--color-series-2)",
  "var(--color-series-3)",
  "var(--color-series-4)",
  "var(--color-series-5)",
  "var(--color-series-6)",
  "var(--color-series-7)",
  "var(--color-series-8)",
] as const;

/** The series colour for the series at `index`, or `fallback` past the palette's eight. */
function seriesColor(index: number, fallback = "var(--color-muted-foreground)"): string {
  return SERIES_COLORS[index] ?? fallback;
}

/**
 * A series' colour as a small disc: what ties a legend's words, a readout's line or a list row to
 * the marks of its series. `color` is any CSS colour, best a token: `var(--color-series-2)`.
 */
function SeriesSwatch({ color }: { readonly color: string }) {
  return (
    <span
      aria-hidden="true"
      className="size-2 shrink-0 rounded-full"
      data-slot="series-swatch"
      style={{ backgroundColor: color }}
    />
  );
}

/**
 * A chart's or a share bar's key: one `LegendItem` per series, in the marks' order, wrapping as
 * the room runs out. Words stay in the ink of words; the swatch carries the series.
 */
function Legend({ className, children }: { readonly className?: string; children: ReactNode }) {
  return (
    <div
      className={cn("flex flex-wrap items-center gap-x-8 gap-y-2 text-caption", className)}
      data-slot="legend"
    >
      {children}
    </div>
  );
}

/** One series in a legend: its swatch, its name, and its amount when the legend says one. */
function LegendItem({
  color,
  label,
  value,
}: {
  readonly color: string;
  readonly label: ReactNode;
  readonly value?: ReactNode;
}) {
  return (
    <span className="flex min-w-0 items-center gap-1.5" data-slot="legend-item">
      <SeriesSwatch color={color} />
      <span className="min-w-0 truncate text-muted-foreground">{label}</span>
      {value === undefined ? null : (
        <span className="shrink-0 text-foreground tabular-nums">{value}</span>
      )}
    </span>
  );
}

/**
 * What a chart says about the mark that is hovered, focused or tapped: the period or the thing it is,
 * then one `ChartReadoutRow` per series. Put it in a `tooltip` `PopoverPopup` whose triggers
 * `openOnHover` (one popover for many marks through `PopoverCreateHandle`), so every chart reads
 * alike and a tap reads it too.
 */
function ChartReadout({ title, children }: { readonly title?: ReactNode; children: ReactNode }) {
  return (
    <span className="flex min-w-36 flex-col gap-0.5 py-0.5 tabular-nums" data-slot="chart-readout">
      {title === undefined ? null : <span className="font-medium text-foreground">{title}</span>}
      {children}
    </span>
  );
}

/** A readout of a chart with one series: its title and value on one line, nothing to tell apart. */
function ChartReadoutLine({
  title,
  value,
}: {
  readonly title: ReactNode;
  readonly value: ReactNode;
}) {
  return (
    <span className="whitespace-nowrap text-foreground tabular-nums" data-slot="chart-readout">
      <span className="font-medium">{title}</span>
      {" · "}
      {value}
    </span>
  );
}

/**
 * One line of a readout: the series' mark (a `color` swatch, or a logo in `mark`), its name in the
 * muted ink, its value at the end. `total` sets the sum apart under a hairline.
 */
function ChartReadoutRow({
  label,
  value,
  color,
  mark,
  total = false,
}: {
  readonly label: ReactNode;
  readonly value: ReactNode;
  readonly color?: string;
  readonly mark?: ReactNode;
  readonly total?: boolean;
}) {
  return (
    <span
      className={cn(
        "flex items-center justify-between gap-4",
        total && "mt-1 border-border border-t pt-1",
      )}
      data-slot="chart-readout-row"
    >
      <span className="flex min-w-0 items-center gap-1.5 text-muted-foreground">
        {color === undefined ? null : <SeriesSwatch color={color} />}
        {mark}
        {label}
      </span>
      <span className="shrink-0 text-foreground">{value}</span>
    </span>
  );
}

/**
 * The labels along a chart's time axis, in the meta ink: the first and last period, and any
 * between, spread across the plot's width. Offset it with a margin where the value axis stands
 * beside the plot.
 */
function ChartAxis({
  className,
  labels,
}: {
  readonly className?: string;
  readonly labels: readonly string[];
}) {
  return (
    <div className={cn("flex justify-between gap-4", className)} data-slot="chart-axis">
      {labels.map((label, index) => (
        <Text key={`${String(index)}:${label}`} variant="meta">
          {label}
        </Text>
      ))}
    </div>
  );
}

/**
 * A bar chart's bottom-aligned column area. The default size uses a tinted frame with a height
 * set by the caller. The row size gives its columns the full 32 px. The caller draws the columns.
 */
function ChartPlot({
  className,
  children,
  size = "default",
}: {
  readonly className?: string;
  readonly children: ReactNode;
  readonly size?: "default" | "row";
}) {
  return (
    <div
      className={cn(
        "flex items-end gap-1 overflow-hidden",
        size === "row" ? "h-8" : "rounded-control bg-muted/10 px-2 pt-3 pb-2",
        className,
      )}
      data-slot="chart-plot"
    >
      {children}
    </div>
  );
}

const SPARK_WIDTH = 48;
const SPARK_HEIGHT = 14;
const SPARK_INSET = 1.5;

const roundTo = (value: number): number => Math.round(value * 100) / 100;

/**
 * A monotone cubic (Fritsch–Carlson) through the points, as an SVG path: the curve never
 * overshoots a sample, so a flat hour stays flat and a step reads as a step.
 */
function monotonePath(points: ReadonlyArray<{ readonly x: number; readonly y: number }>): string {
  const [first] = points;
  if (first === undefined) return "";
  if (points.length === 1) return `M${roundTo(first.x)},${roundTo(first.y)}`;
  const n = points.length;
  const dx: number[] = [];
  const slope: number[] = [];
  for (let i = 0; i < n - 1; i += 1) {
    const step = points[i + 1]!.x - points[i]!.x;
    dx.push(step);
    slope.push(step === 0 ? 0 : (points[i + 1]!.y - points[i]!.y) / step);
  }
  const tangent: number[] = [slope[0]!];
  for (let i = 1; i < n - 1; i += 1) {
    const left = slope[i - 1]!;
    const right = slope[i]!;
    tangent.push(left * right <= 0 ? 0 : (left + right) / 2);
  }
  tangent.push(slope[n - 2]!);
  for (let i = 0; i < n - 1; i += 1) {
    const m = slope[i]!;
    if (m === 0) {
      tangent[i] = 0;
      tangent[i + 1] = 0;
      continue;
    }
    const alpha = tangent[i]! / m;
    const beta = tangent[i + 1]! / m;
    const bound = alpha * alpha + beta * beta;
    if (bound > 9) {
      const scale = 3 / Math.sqrt(bound);
      tangent[i] = scale * alpha * m;
      tangent[i + 1] = scale * beta * m;
    }
  }
  let path = `M${roundTo(first.x)},${roundTo(first.y)}`;
  for (let i = 0; i < n - 1; i += 1) {
    const a = points[i]!;
    const b = points[i + 1]!;
    const third = dx[i]! / 3;
    path += ` C${roundTo(a.x + third)},${roundTo(a.y + tangent[i]! * third)} ${roundTo(b.x - third)},${roundTo(b.y - tangent[i + 1]! * third)} ${roundTo(b.x)},${roundTo(b.y)}`;
  }
  return path;
}

/**
 * A series' shape in a word's room, 48 × 14 px: the values as a monotone line over a fill that
 * fades to the baseline, the last one marked. Its scale is the most of the series, not a limit:
 * it shows how use moved (a steady service a level line, a busy hour a hill); the figure beside
 * it says how much. All zeros draw along the baseline. `color` is its series' token.
 */
function Sparkline({
  values,
  color = SERIES_COLORS[0],
}: {
  readonly values: ReadonlyArray<number>;
  readonly color?: string;
}) {
  // A fragment id: React's ids hold characters a `url(#…)` reference does not take.
  const gradient = `spark-${useId().replace(/[^\w-]/g, "")}`;
  const top = Math.max(0, ...values);
  const usable = SPARK_HEIGHT - SPARK_INSET * 2;
  const step = values.length < 2 ? 0 : (SPARK_WIDTH - SPARK_INSET * 2) / (values.length - 1);
  const points = values.map((value, index) => ({
    x: SPARK_INSET + index * step,
    y: top <= 0 ? SPARK_HEIGHT - SPARK_INSET : SPARK_INSET + usable - (value / top) * usable,
  }));
  const line = monotonePath(points);
  const last = points.at(-1);
  const base = roundTo(SPARK_HEIGHT - SPARK_INSET);
  return (
    <svg
      aria-hidden="true"
      className="h-3.5 w-12 shrink-0"
      data-slot="sparkline"
      preserveAspectRatio="none"
      style={{ color }}
      viewBox={`0 0 ${SPARK_WIDTH} ${SPARK_HEIGHT}`}
    >
      <defs>
        <linearGradient id={gradient} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="currentColor" stopOpacity="0.22" />
          <stop offset="1" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      {last === undefined ? null : (
        <>
          <path
            d={`${line} L${roundTo(last.x)},${base} L${SPARK_INSET},${base} Z`}
            fill={`url(#${gradient})`}
          />
          <path
            d={line}
            fill="none"
            stroke="currentColor"
            strokeLinecap="round"
            strokeLinejoin="round"
            strokeWidth="1.5"
            vectorEffect="non-scaling-stroke"
          />
          <circle cx={last.x} cy={last.y} fill="currentColor" r="1.5" />
        </>
      )}
    </svg>
  );
}

const MARK_KEYS: Record<string, (index: number, last: number) => number> = {
  ArrowLeft: (index) => index - 1,
  ArrowRight: (index) => index + 1,
  Home: () => 0,
  End: (_, last) => last,
};

/**
 * A chart's marks as one Tab stop: the arrows, Home and End move between them, and the mark in
 * focus opens its readout. Spread each on a `PopoverTrigger` of `handle`.
 */
function useChartMarks({
  handle,
  count,
  start = count - 1,
}: {
  readonly handle: { readonly open: (id: string) => void; readonly close: () => void };
  readonly count: number;
  /** The mark Tab reaches first: the last one unless said. */
  readonly start?: number;
}) {
  const chartId = useId();
  const [at, setAt] = useState<number | null>(null);
  const last = count - 1;
  const stop = Math.min(Math.max(0, at ?? start), last);
  const idOf = (index: number) => `${chartId}-${String(index)}`;
  return (index: number) => ({
    id: idOf(index),
    nativeButton: false,
    tabIndex: index === stop ? 0 : -1,
    onBlur: () => handle.close(),
    onFocus: (event: FocusEvent<HTMLElement>) => {
      if (!event.currentTarget.matches(":focus-visible")) return;
      setAt(index);
      handle.open(idOf(index));
    },
    onKeyDown: (event: KeyboardEvent<HTMLElement>) => {
      const to = MARK_KEYS[event.key]?.(index, last);
      if (to === undefined) return;
      event.preventDefault();
      if (to >= 0 && to <= last) document.getElementById(idOf(to))?.focus();
    },
  });
}

export {
  ChartAxis,
  ChartPlot,
  ChartReadout,
  ChartReadoutLine,
  ChartReadoutRow,
  Legend,
  LegendItem,
  SERIES_COLORS,
  SeriesSwatch,
  seriesColor,
  Sparkline,
  useChartMarks,
};
