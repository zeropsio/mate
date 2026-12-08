import type { ZeropsServiceUsage } from "@t3tools/client-runtime/zerops/topology";

import type { ReactNode } from "react";

import { Meter } from "~/components/ui/meter";
import { Row } from "~/components/ui/row";
import { Skeleton } from "~/components/ui/skeleton";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { RESOURCE_METRICS, resourceMeter } from "./resources.logic";

const METRIC_GRID =
  "grid min-w-0 max-w-[35rem] grid-cols-[repeat(3,auto)] gap-2 sm:grid-cols-3 sm:gap-4";

/**
 * CPU, RAM and Disk, each used over its limit above its meter: a Mate's computer reads through
 * this drawing, a place's services through `ResourceMeterCells`. A sample that is not current
 * (`live` false) keeps its numbers in the muted ink and its meters neutral.
 */
export function ResourceMeters({
  usage,
  live,
}: {
  readonly usage: ZeropsServiceUsage;
  readonly live: boolean;
}) {
  return (
    <div className={METRIC_GRID} data-resource-meters="">
      {RESOURCE_METRICS.map(({ label, key, units }) => {
        const meter = resourceMeter(usage[key]);
        return (
          <div className="flex min-w-0 flex-col gap-1" key={key}>
            <span className="whitespace-nowrap">
              {label} <span className={live ? "text-foreground" : undefined}>{meter.used}</span>
              {` / ${meter.limit}${units}`}
            </span>
            <Meter className="h-0.5" tone={live ? meter.tone : "neutral"} value={meter.fraction} />
          </div>
        );
      })}
    </div>
  );
}

/**
 * CPU, RAM and Disk as three bare meters, one per cell of a list's columns under the list's own
 * CPU · RAM · Disk head: the meter's colour says how full it is, and its figures, "RAM 0.68 of
 * 3.375 GB", stand in its tooltip, which stands above a row's stretched link (a Mate's row in Dev).
 * While the use is read, each cell holds its room.
 */
export function ResourceMeterCells({ usage }: { readonly usage: ZeropsServiceUsage | "waiting" }) {
  return RESOURCE_METRICS.map(({ label, key, units }) => {
    if (usage === "waiting") return <Skeleton className="h-1 w-full self-center" key={key} />;
    const meter = resourceMeter(usage[key]);
    const figures = `${label} ${meter.used} of ${meter.limit}${units}`;
    return (
      <Tooltip key={key}>
        <TooltipTrigger
          render={
            <span
              className="relative z-10 flex h-full min-w-0 items-center"
              data-resource-meter={key}
            />
          }
        >
          <Meter className="w-full" label={figures} tone={meter.tone} value={meter.fraction} />
        </TooltipTrigger>
        <TooltipPopup>{figures}</TooltipPopup>
      </Tooltip>
    );
  });
}

/** The meters' room while their resources are read. */
export function ResourceMetersWaiting({ label }: { readonly label: string }) {
  return (
    <span aria-label={label} className={METRIC_GRID}>
      {RESOURCE_METRICS.map(({ key }) => (
        <Skeleton className="h-3 w-4/5" key={key} />
      ))}
    </span>
  );
}

/**
 * A row whose reading is a computer's resources: one height in every state, the title on the
 * first line's height and the meters (or what stands for them) under it. With `externalHref` the
 * whole row opens it; otherwise its `control` stays on the title's line.
 */
export function ResourceRow({
  title,
  children,
  externalHref,
  control,
  meta,
  ...data
}: {
  readonly title: ReactNode;
  readonly children: ReactNode;
  /** At the title's end, before the row's arrow: what the computer cost. */
  readonly meta?: ReactNode;
  readonly externalHref?: string | undefined;
  readonly control?: ReactNode;
  readonly [data: `data-${string}`]: string | undefined;
}) {
  const reading = (
    <Text render={<div />} variant="meta">
      {children}
    </Text>
  );
  return externalHref === undefined ? (
    <Row
      {...data}
      className="h-18 [--row-head-height:--spacing(7)]"
      control={control}
      controlStays
      meta={meta}
      reading={reading}
      size="sm"
      title={title}
    />
  ) : (
    <Row
      {...data}
      className="h-18 [--row-head-height:--spacing(7)]"
      externalHref={externalHref}
      meta={meta}
      reading={reading}
      size="sm"
      title={title}
    />
  );
}
