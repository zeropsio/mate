/**
 * A project's spend over the last 30 days: its total, which the Overview's Cost door says, and what
 * each place cost of the same figure, which Places says (`useProjectSpend`); and the bars a day
 * whose tooltip splits the day into compute (Zerops) and model tokens (the organization's key).
 */
import { dayWords, hostTimeZone } from "@t3tools/shared/dateWords";
import {
  agentUsage,
  agentUsageOwner,
  automatedMonthQuery,
  automatedSpendByMate,
  computeSpend,
  dayIn,
  placeTotals,
  spendPartsOf,
  spendProjectIdsOf,
  spendState,
  tokenSpendQuery,
  type AgentUsageRead,
  type PlaceTotals,
  type ProjectsComputeRead,
  type SpendDay,
  type SpendSeries,
  type SpendState,
} from "@t3tools/client-runtime/data";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { Atom } from "effect/reactivity";
import { useEffect, useMemo, useState } from "react";

import {
  ChartReadout,
  ChartReadoutLine,
  ChartReadoutRow,
  useChartMarks,
} from "~/components/ui/chart";
import {
  Popover,
  PopoverCreateHandle,
  PopoverPopup,
  PopoverTrigger,
} from "~/components/ui/popover";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import {
  useAccountDataOptional,
  useAccountOrgId,
  useDetailDemand,
  useProjection,
} from "~/zerops/accountData";
import { useNowMs } from "~/zerops/useNowMs";
import { useZeropsRegistry } from "~/zerops/useZeropsRegistry";

import { SetupRow } from "../project/SetupCard";
import { spendDaily } from "../project/projectSetup.logic";

const READING_COMPUTE = Atom.make<ProjectsComputeRead>({ kind: "reading" });
const READING_TOKENS = Atom.make<AgentUsageRead>({ kind: "reading" });

interface ProjectSpendInput {
  /** The HQ application: whose automated Mates' tokens count, and whose projects' compute. */
  readonly appId: string;
}

/**
 * The project's spend as the data layer reads it: billing's days of each project HQ places in it,
 * read for that project alone, and of each one deleted there since (HQ's report names them), joined
 * with HQ's tokens, and what each place cost of it
 * (`placeTotals`). Until HQ names those projects nothing is read or summed: none named yet is no
 * project with no spend. The Cost door and Places read it alike, so both say one figure: the door
 * says `total`, the 30 days' total in money words ("Nothing spent yet" at zero), none until read.
 */
export function useProjectSpend({ appId }: ProjectSpendInput): {
  readonly state: SpendState;
  readonly total: string | undefined;
  readonly places: PlaceTotals | undefined;
  readonly retry: (() => void) | undefined;
} {
  const { registry, loading } = useZeropsRegistry();
  const placed = registry.groups.find((group) => group.groupId === appId)?.projects;
  const orgId = useAccountOrgId();
  const account = useAccountDataOptional();
  const timeZone = useMemo(hostTimeZone, []);
  // The day the screen opened on: a new day's window comes with the next screen.
  const now = useNowMs(false);
  const [today] = useState(() => dayIn(now, timeZone));
  const owner = useMemo(
    () => agentUsageOwner(tokenSpendQuery(appId, today, timeZone)),
    [appId, today, timeZone],
  );
  useDetailDemand("agentUsage", undefined, owner);
  const tokens = useProjection(
    agentUsage,
    orgId === null ? null : { orgId, owner },
    READING_TOKENS,
  );
  const ended = tokens.kind === "read" ? tokens.report.ended : undefined;
  const parts = useMemo(
    () => spendPartsOf(loading ? undefined : (placed ?? NO_PROJECTS), ended),
    [loading, placed, ended],
  );
  const projectKey = parts === undefined ? undefined : spendProjectIdsOf(parts).join(",");
  const projectIds = useMemo(
    () => (projectKey === undefined ? undefined : projectKey.split(",").filter((id) => id !== "")),
    [projectKey],
  );
  const demandDetail = account?.demandDetail;
  useEffect(() => {
    if (demandDetail === undefined || orgId === null || projectIds === undefined) return;
    const releases = [...new Set(projectIds)].map((ownerId) =>
      demandDetail({ family: "projectSpend", ownerId }),
    );
    return () => {
      for (const release of releases) release();
    };
  }, [demandDetail, orgId, projectIds]);
  const compute = useProjection(
    computeSpend,
    orgId === null || projectIds === undefined ? null : { orgId, projectIds },
    READING_COMPUTE,
  );
  // No organization shown: nothing is read, and the Cost door says Cost is unavailable.
  return useMemo(() => {
    const state = orgId === null ? NO_SPEND : spendState(compute, tokens, today);
    return {
      state,
      total:
        state.kind !== "loaded"
          ? undefined
          : state.series.totalUsd > 0
            ? `${state.series.total} last 30 days`
            : "Nothing spent yet",
      places: parts === undefined ? undefined : placeTotals(parts, compute, state),
      retry:
        account === null ||
        orgId === null ||
        (compute.kind !== "unknown" && tokens.kind !== "unavailable")
          ? undefined
          : () => {
              if (compute.kind === "unknown")
                for (const ownerId of projectIds ?? [])
                  account.retryDetail({ family: "projectSpend", ownerId });
              if (tokens.kind === "unavailable")
                account.retryDetail({ family: "agentUsage", ownerId: owner });
            },
    };
  }, [account, orgId, compute, tokens, today, parts, owner, projectIds]);
}

const NO_SPEND: SpendState = { kind: "unknown" };
const NO_PROJECTS: ReadonlyArray<never> = [];

/**
 * A day's fills: today and the day under the pointer in their own colours, every past day in muted
 * ink, so thirty bars read as one quiet shape and the colour marks only the day being read.
 */
const COMPUTE_FILL = {
  today: "bg-spend-compute",
  past: "bg-muted-foreground/35 group-hover/day:bg-spend-compute group-data-popup-open/day:bg-spend-compute",
} as const;
const TOKENS_FILL = {
  today: "bg-spend-tokens",
  past: "bg-muted-foreground/35 group-hover/day:bg-spend-tokens group-data-popup-open/day:bg-spend-tokens",
} as const;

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
export const PAGE_BARS = { ...BARS, height: 144 } satisfies BarsGeometry;
/** The bars on the project page's Spend panel: as tall as the panel leaves. */
const PANEL_BARS: BarsGeometry = { ...BARS, height: null };
/**
 * That room. A phone's one column leaves none, so the plot has a page's height of its own there:
 * the bars are shares of it, and a share of a height nobody sets is nothing.
 */
const PANEL_ROOM = "min-h-12 flex-1 max-sm:h-22 max-sm:flex-none";

/** A bar's tooltip heading: "Sat 18 Oct", or "Today". */
function tooltipDay(day: SpendDay, today: SpendDay): string {
  if (day === today) return "Today";
  return dayWords(Date.parse(`${day}T00:00:00.000Z`), "weekdayDayMonth", "UTC");
}

/** A visible bar's least height: a day that cost anything never reads as a day that cost nothing. */
const LEAST_BAR_PX = 2;

/** A day's bar segment, in pixels at `scale` px a dollar: none for nothing, else at least 2 px. */
const spendBarPx = (usd: number, scale: number): number =>
  usd > 0 ? Math.max(LEAST_BAR_PX, Math.round(usd * scale)) : 0;

/** Between a day's two segments. */
const SEGMENT_GAP = 2;

/** One bar a day, compute under tokens, and a tooltip per bar with the day's split. */
export function SpendBars({
  series,
  geometry,
}: {
  readonly series: SpendSeries;
  readonly geometry: BarsGeometry;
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
  const [handle] = useState(() => PopoverCreateHandle<number>());
  const mark = useChartMarks({
    handle,
    count: series.days.length,
    ...(series.todayIndex >= 0 ? { start: series.todayIndex } : {}),
  });
  return (
    <>
      {/* A day's amounts open under the pointer, and on a tap where nothing hovers. */}
      <Popover handle={handle}>
        {({ payload }) => {
          const row = payload === undefined ? undefined : series.days[payload];
          return row === undefined ? null : (
            <PopoverPopup
              className="pointer-events-none"
              initialFocus={false}
              collisionPadding={8}
              side="top"
              variant="tooltip"
            >
              {series.tokensRead ? (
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
              ) : (
                <ChartReadoutLine
                  title={tooltipDay(row.day, today ?? "")}
                  value={formatUsd(row.computeUsd)}
                />
              )}
            </PopoverPopup>
          );
        }}
      </Popover>
      <div
        role="group"
        aria-label={`Daily spend, last ${String(series.days.length)} days: compute ${formatUsd(series.computeUsd)}${series.tokensRead ? `, model tokens ${formatUsd(series.tokensUsd)}` : ""}`}
        className={cn(
          "relative flex items-end",
          geometry.slot === null ? "w-full" : "shrink-0",
          height === null && cn(PANEL_ROOM, "pt-0.5"),
        )}
        style={height === null ? undefined : { height }}
      >
        {series.days.map((row, at) => {
          const computeSize = sizeOf(row.computeUsd);
          const tokensSize = sizeOf(row.tokensUsd);
          const computeDrawn = row.computeUsd > 0;
          const tokensDrawn = row.tokensUsd > 0;
          const isToday = at === series.todayIndex;
          return (
            <PopoverTrigger
              key={row.day}
              handle={handle}
              payload={at}
              openOnHover
              delay={0}
              aria-label={`${tooltipDay(row.day, today ?? "")}: compute ${formatUsd(row.computeUsd)}${series.tokensRead ? `, model tokens ${formatUsd(row.tokensUsd)}` : ""}`}
              render={<div />}
              {...mark(at)}
              className={cn(
                "group/day flex h-full flex-col-reverse items-center",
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
                        isToday ? COMPUTE_FILL.today : COMPUTE_FILL.past,
                        !tokensDrawn && geometry.radius,
                      )}
                      style={{ height: computeSize }}
                    />
                  ) : null}
                  {tokensDrawn ? (
                    <span
                      className={cn(
                        "block flex-none",
                        isToday ? TOKENS_FILL.today : TOKENS_FILL.past,
                        geometry.radius,
                      )}
                      style={{ height: tokensSize }}
                    />
                  ) : null}
                </span>
              )}
            </PopoverTrigger>
          );
        })}
      </div>
    </>
  );
}

/**
 * What each of the project's automated Mates spent this month, by its project
 * (`automatedSpendByMate`), read while `shown`: the project page has automated Mates to say it of.
 */
export function useAutomatedSpend(
  appId: string,
  shown: boolean,
): ReadonlyMap<string, number | null> | undefined {
  const orgId = useAccountOrgId();
  const timeZone = useMemo(hostTimeZone, []);
  // The moment the screen opened on: a new month's window comes with the next screen.
  const opened = useNowMs(false);
  const [openedMs] = useState(opened);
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

/** "$64" at the figure's size, ".30" smaller and quiet. */
function Money({ usd }: { readonly usd: number }) {
  const text = formatUsd(usd);
  const point = text.lastIndexOf(".");
  const whole = point === -1 ? text : text.slice(0, point);
  const cents = point === -1 ? "" : text.slice(point);
  return (
    <span className="text-title font-semibold tabular-nums tracking-tight text-foreground">
      {whole}
      <span className="text-emphasis font-medium text-muted-foreground">{cents}</span>
    </span>
  );
}

/** The chart's two fills, named once at the panel label's end. */
function SpendLegend({ series }: { readonly series: SpendSeries }) {
  const kinds = [
    { label: "Compute", fill: COMPUTE_FILL.today, usd: series.computeUsd },
    { label: "Model tokens", fill: TOKENS_FILL.today, usd: series.tokensUsd },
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

/** One part of where the spend went, as the Spend panel names it under its bars. */
interface SpendPart {
  readonly label: string;
  readonly usd: number;
  /** It holds tokens HQ has no price for: a floor, said "at least". */
  readonly atLeast?: boolean;
}

/**
 * Where the 30 days' spend went: production's compute, the stages', and the Mates' compute with
 * every model token, so the parts add up to the figure; none where only the Mates spent.
 */
function spendSplit(
  places: PlaceTotals | undefined,
  /** The Mates' tokens hold some HQ has no price for. */
  atLeast: boolean,
): ReadonlyArray<SpendPart> | undefined {
  if (places === undefined) return undefined;
  const named: Array<SpendPart> = [];
  if (places.productionUsd > 0) named.push({ label: "Production", usd: places.productionUsd });
  if (places.stagesUsd > 0) named.push({ label: "Stages", usd: places.stagesUsd });
  if (named.length === 0) return undefined;
  return [...named, { label: "Mates", usd: places.devUsd, atLeast }];
}

/**
 * The project page's Spend panel: the 30-day figure and what it is a day, a bar a day as tall as
 * the panel leaves — each bar's tooltip the day's split, its two fills named at the label's end —
 * and under the bars where it went. Holds its room while read; not drawn where it is unknown.
 */
function ProjectSpendRowView({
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
      <SetupRow busy label="Spend" side surface="project-spend">
        <Skeleton className="h-7 w-40" />
        <Skeleton className={cn("w-full", PANEL_ROOM)} />
      </SetupRow>
    );
  const { series } = state;
  return (
    <SetupRow
      action={series.totalUsd === 0 ? undefined : <SpendLegend series={series} />}
      label="Spend"
      side
      surface="project-spend"
    >
      {series.totalUsd === 0 ? (
        <Text render={<p />} variant="remark">
          No spend in the last 30 days
        </Text>
      ) : (
        <>
          <p className="flex h-7 min-w-0 flex-wrap items-baseline gap-x-2">
            {series.tokensUnpriced ? <Text variant="meta">at least</Text> : null}
            <Money usd={series.totalUsd} />
            <Text variant="meta">{spendDaily(series.averageUsd, series.days.length)}</Text>
          </p>
          <SpendBars geometry={PANEL_BARS} series={series} />
          {split === undefined ? null : (
            // Where it went, each place's share under its name.
            <dl className="m-0 grid grid-cols-3 gap-x-4" data-zerops-surface="project-spend-split">
              {split.map((part) => (
                <div className="grid min-w-0 gap-0.5" key={part.label}>
                  <Text render={<dt />} variant="meta">
                    {part.label}
                  </Text>
                  <dd className="m-0 text-body leading-5 tabular-nums text-foreground">
                    {part.atLeast === true ? "at least " : ""}
                    {formatUsd(part.usd)}
                  </dd>
                </div>
              ))}
            </dl>
          )}
        </>
      )}
    </SetupRow>
  );
}

/** The project page's Spend panel, on the project's own read (`useProjectSpend`). */
export function ProjectSpendRow(input: ProjectSpendInput) {
  const { state, places } = useProjectSpend(input);
  const atLeast = state.kind === "loaded" && state.series.tokensUnpriced;
  return <ProjectSpendRowView split={spendSplit(places, atLeast)} state={state} />;
}
