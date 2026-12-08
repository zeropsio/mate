/**
 * A project's spend over the last 30 days, its Overview door (`ProjectSpendRowView`): the total, a
 * monochrome bar a day whose tooltip splits the day into compute (Zerops) and model tokens (the
 * organization's key), and the 30 days split into production, stages and Mates. The door opens
 * Usage for the project; an unavailable read says so and offers a retry in its place.
 */
import {
  agentUsage,
  agentUsageOwner,
  automatedMonthQuery,
  automatedSpendByMate,
  computeSpend,
  dayIn,
  spendPartsOf,
  spendProjectIdsOf,
  spendSplit,
  spendState,
  tokenSpendQuery,
  type AgentUsageRead,
  type ComputeSpendRead,
  type SpendDay,
  type SpendPart,
  type SpendSeries,
  type SpendState,
} from "@t3tools/client-runtime/data";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { Atom } from "effect/reactivity";
import { Link } from "@tanstack/react-router";
import { ChevronRightIcon } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

import { Button } from "~/components/ui/button";
import { ChartReadout, ChartReadoutRow } from "~/components/ui/chart";
import { Row } from "~/components/ui/row";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import {
  Tooltip,
  TooltipCreateHandle,
  TooltipPopup,
  TooltipTrigger,
} from "~/components/ui/tooltip";
import { cn } from "~/lib/utils";
import {
  useAccountDataOptional,
  useAccountOrgId,
  useDetailDemand,
  useProjection,
} from "~/zerops/accountData";
import { useNowMs } from "~/zerops/useNowMs";
import { useZeropsRegistry } from "~/zerops/useZeropsRegistry";

const READING_COMPUTE = Atom.make<ComputeSpendRead>({ kind: "reading" });
const READING_TOKENS = Atom.make<AgentUsageRead>({ kind: "reading" });

interface ProjectSpendInput {
  /** The HQ application: whose automated Mates' tokens count, and whose projects' compute. */
  readonly appId: string;
}

/**
 * The project's spend as the data layer reads it: billing's days of each project HQ places in it,
 * read for that project alone, joined with HQ's tokens, and where it went (`spendSplit`). Until HQ
 * names those projects nothing is read or summed: none named yet is no project with no spend.
 */
function useProjectSpend({ appId }: ProjectSpendInput): {
  readonly state: SpendState;
  readonly split: ReadonlyArray<SpendPart> | undefined;
  readonly retry: (() => void) | undefined;
} {
  const { registry, loading } = useZeropsRegistry();
  const placed = registry.groups.find((group) => group.groupId === appId)?.projects;
  const parts = useMemo(
    () => spendPartsOf(loading ? undefined : (placed ?? NO_PROJECTS)),
    [loading, placed],
  );
  const projectKey = parts === undefined ? undefined : spendProjectIdsOf(parts).join(",");
  const projectIds = useMemo(
    () => (projectKey === undefined ? undefined : projectKey.split(",").filter((id) => id !== "")),
    [projectKey],
  );
  const orgId = useAccountOrgId();
  const account = useAccountDataOptional();
  const timeZone = useMemo(() => new Intl.DateTimeFormat().resolvedOptions().timeZone, []);
  // The day the screen opened on: a new day's window comes with the next screen.
  const now = useNowMs(false);
  const [today] = useState(() => dayIn(now, timeZone));
  const owner = useMemo(
    () => agentUsageOwner(tokenSpendQuery(appId, today, timeZone)),
    [appId, today, timeZone],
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
  // No organization shown: nothing is read, and the row says Spend is unavailable.
  return useMemo(() => {
    const state = orgId === null ? NO_SPEND : spendState(compute, tokens, today);
    return {
      state,
      split:
        state.kind === "loaded" && parts !== undefined
          ? spendSplit(parts, production, stages, state.series)
          : undefined,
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
  }, [account, orgId, compute, tokens, today, parts, production, stages, owner, projectIds]);
}

const NO_SPEND: SpendState = { kind: "unknown" };
const NO_PROJECTS: ReadonlyArray<never> = [];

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

const DAY_PARTS = new Intl.DateTimeFormat("en-US", {
  weekday: "short",
  day: "numeric",
  month: "short",
  timeZone: "UTC",
});

/** A bar's tooltip heading: "Sat 18 Oct", or "Today". */
function tooltipDay(day: SpendDay, today: SpendDay): string {
  if (day === today) return "Today";
  const parts = DAY_PARTS.formatToParts(Date.parse(`${day}T00:00:00.000Z`));
  const part = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((entry) => entry.type === type)?.value ?? "";
  return `${part("weekday")} ${part("day")} ${part("month")}`;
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
                        monochrome ? "bg-muted-foreground" : COMPUTE_FILL,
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

export function ProjectOverviewSpend(input: ProjectSpendInput) {
  const spend = useProjectSpend(input);
  return <ProjectSpendRowView appId={input.appId} {...spend} />;
}

export function ProjectSpendRowView({
  appId,
  state,
  split,
  retry,
}: {
  readonly appId: string;
  readonly state: SpendState;
  readonly split?: ReadonlyArray<SpendPart> | undefined;
  readonly retry?: (() => void) | undefined;
}) {
  const total = state.kind === "loaded" ? state.series.total : undefined;
  const series = state.kind === "loaded" && state.series.totalUsd > 0 ? state.series : undefined;
  const failed = state.kind === "unknown" && retry !== undefined;
  return (
    <Row
      badges={<Text variant="meta">last 30 days</Text>}
      control={
        failed ? (
          <Button onClick={retry} size="sm" variant="secondary">
            Try again
          </Button>
        ) : undefined
      }
      controlStays
      data-zerops-surface="overview-spend"
      line={
        state.kind === "unknown" ? (
          "Spend is unavailable"
        ) : state.kind === "loading" ? (
          <span aria-busy="true" aria-label="Spend" role="status">
            <Skeleton className="h-2.5 w-24" surface="card" />
          </span>
        ) : series === undefined ? (
          "Nothing spent yet"
        ) : undefined
      }
      meta={
        failed ? undefined : (
          <span className="inline-flex items-center gap-2">
            {total}
            <ChevronRightIcon aria-hidden="true" className="size-4" />
          </span>
        )
      }
      pressable={!failed}
      reading={
        series === undefined ? undefined : (
          <div className="mt-1 grid gap-2.5">
            <SpendBars geometry={{ ...BARS, height: 35 }} monochrome series={series} />
            {split === undefined ? null : (
              <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                {split.map((part) => (
                  <Text key={part.label} variant="meta">
                    {part.label}{" "}
                    <span className="text-foreground tabular-nums">{formatUsd(part.usd)}</span>
                  </Text>
                ))}
              </div>
            )}
          </div>
        )
      }
      render={failed ? undefined : <Link search={{ app: appId }} to="/usage" />}
      size="sm"
      title="Spend"
    />
  );
}
