/**
 * A service on a place's page, from `placeServiceRows(code, platform)`. The card shows the name
 * and kind over what the service runs or its ports, with resource meters for compute services.
 */
import type {
  ZeropsServiceMetric,
  ZeropsServiceRow,
} from "@t3tools/client-runtime/zerops/serviceMap";
import { MoreHorizontalIcon } from "lucide-react";
import type { ReactNode } from "react";

import { Badge } from "~/components/ui/badge";
import { Button } from "~/components/ui/button";
import { Card } from "~/components/ui/card";
import { Menu, MenuItem, MenuPopup, MenuTrigger } from "~/components/ui/menu";
import { Meter } from "~/components/ui/meter";
import { Skeleton } from "~/components/ui/skeleton";
import type { PlaceServiceRow } from "../place/place.logic";
import { meterFill, meterReading, serviceRowState } from "./ServiceRow.logic";
import { RealName } from "~/components/ui/real-name";
import { Text } from "~/components/ui/text";

const METERS: ReadonlyArray<{ readonly id: "cores" | "memory" | "disk"; readonly label: string }> =
  [
    { id: "cores", label: "CPU" },
    { id: "memory", label: "RAM" },
    { id: "disk", label: "Disk" },
  ];

/**
 * Props: `row` (`PlaceServiceRow`); `usageRead` (the platform's use is read: until then the meters
 * hold their room); `facts` (the quiet line under the name, in place of
 * its ports: what it runs); `state` (drawn in place of the row's own state word, e.g. a job under
 * way); `menuItems`
 * (`MenuItem`s before *Open in Zerops* in its ···); `meters` (drawn in place of the platform's
 * meters: a place's band reads them from `placeResources`, and `null` draws none);
 * `children` (under the meters: what is not calm — a job's line, a deploy log). Renders an `<li>`:
 * put it in a `ServiceList`.
 */
export function ServiceRow({
  row,
  usageRead,
  facts,
  state,
  menuItems,
  meters,
  children,
}: {
  readonly row: PlaceServiceRow;
  readonly usageRead: boolean;
  readonly facts?: ReactNode;
  readonly state?: ReactNode;
  readonly menuItems?: ReactNode;
  readonly meters?: ReactNode;
  readonly children?: ReactNode;
}) {
  const said = state === undefined ? <ServiceState row={row} /> : state;
  const kind = row.type;
  const under = facts ?? row.under;
  return (
    <Card className="min-w-0" data-zerops-place-service={row.hostname} render={<li />}>
      <div className="flex min-w-0 flex-col gap-3.5 px-4 pt-3.5 pb-4">
        <div className="flex min-w-0 items-start justify-between gap-3">
          <div className="flex min-w-0 flex-col gap-1">
            <div className="flex min-w-0 flex-wrap items-baseline gap-x-2 gap-y-1">
              {/* Its hostname, a real thing's own name: the mono face (`RealName`). */}
              <Text className="min-w-0" truncate variant="heading">
                <RealName>{row.hostname}</RealName>
              </Text>
              {kind === undefined || kind === "" ? null : (
                <Text className="min-w-0" truncate variant="note">
                  {kind}
                </Text>
              )}
              {said}
            </div>
            {under === undefined || under === null ? null : (
              <div className="min-w-0 truncate text-caption text-muted-foreground/80">{under}</div>
            )}
          </div>
          <span className="-me-1.5 -mt-0.5 flex shrink-0 items-center gap-0.5">
            <ServiceMenu menuItems={menuItems} row={row} />
          </span>
        </div>
        {meters !== undefined ? (
          meters
        ) : row.compute && row.platform !== undefined ? (
          <ServiceMeters row={row.platform} usageRead={usageRead} />
        ) : null}
        {children}
      </div>
    </Card>
  );
}

/** A list of `ServiceRow`s, each its own card with room between them. */
export function ServiceList({
  children,
  label,
}: {
  readonly children: ReactNode;
  readonly label?: string;
}) {
  return (
    <ul aria-label={label} className="m-0 flex min-w-0 list-none flex-col gap-2.5 p-0">
      {children}
    </ul>
  );
}

/** A state that is not calm, in its words beside the name; a calm one says nothing. */
function ServiceState({ row }: { readonly row: PlaceServiceRow }) {
  const state = serviceRowState(row);
  if (state === undefined) return null;
  return (
    <Badge tone={state.tone ?? "neutral"}>
      {state.age === undefined ? state.word : `${state.word} · ${state.age}`}
    </Badge>
  );
}

function ServiceMenu({
  row,
  menuItems,
}: {
  readonly row: PlaceServiceRow;
  readonly menuItems: ReactNode;
}) {
  const dashboard = row.platform?.dashboardUrl;
  const opens = dashboard !== undefined && dashboard !== "";
  if (!opens && (menuItems === undefined || menuItems === null)) return null;
  return (
    <Menu>
      <MenuTrigger
        render={<Button aria-label={`More for ${row.hostname}`} size="icon-sm" variant="ghost" />}
      >
        <MoreHorizontalIcon aria-hidden="true" />
      </MenuTrigger>
      <MenuPopup align="end">
        {menuItems}
        {opens ? (
          <MenuItem render={<a href={dashboard} rel="noreferrer" target="_blank" />}>
            Open in Platform
          </MenuItem>
        ) : null}
      </MenuPopup>
    </Menu>
  );
}

/**
 * A compute service's CPU, RAM and disk as three labelled bars side by side, each `used / limit
 * unit` over its bar, filled by use and amber once nearly full. Props: `row` (the platform's
 * `ZeropsServiceRow`); `usageRead`.
 */
function ServiceMeters({
  row,
  usageRead,
}: {
  readonly row: ZeropsServiceRow;
  readonly usageRead: boolean;
}) {
  return (
    <div
      className="@container/meters grid min-w-0 grid-cols-3 items-end gap-x-4 gap-y-2"
      data-zerops-place-meters=""
      data-zerops-service-resources=""
    >
      {METERS.map((meter) => (
        <ServiceMeter
          key={meter.id}
          label={meter.label}
          metric={row.metrics.find((metric) => metric.id === meter.id)}
          usageRead={usageRead}
        />
      ))}
    </div>
  );
}

/** One resource against what the service holds, `0.19 / 2 GB`, over its bar. */
function ServiceMeter({
  label,
  metric,
  usageRead,
}: {
  readonly label: string;
  readonly metric: ZeropsServiceMetric | undefined;
  readonly usageRead: boolean;
}) {
  const reading = meterReading(metric);
  const fill = usageRead ? meterFill(metric) : undefined;
  return (
    <div className="flex min-w-0 flex-col gap-1.5" data-zerops-place-meter={label}>
      {/* Where the three do not fit their figures beside their labels (the box is under 448 px),
          all three stand them under: one meter wrapping alone left its label a line higher than
          its neighbours'. */}
      <div className="flex min-w-0 flex-col items-start text-caption @md/meters:flex-row @md/meters:items-baseline @md/meters:justify-between @md/meters:gap-x-2">
        <span className="shrink-0 text-muted-foreground">{label}</span>
        {!usageRead ? (
          <Skeleton className="h-3 w-12" />
        ) : (
          <span className="whitespace-nowrap text-foreground tabular-nums">
            {reading.used}
            {reading.of === undefined ? null : (
              <span className="text-muted-foreground">{` / ${reading.of}`}</span>
            )}
          </span>
        )}
      </div>
      <Meter
        data-zerops-meter-high={fill?.high || undefined}
        tone={fill?.high === true ? "warning" : "info"}
        value={fill?.fraction ?? 0}
      />
    </div>
  );
}
