import { serviceDashboardUrl } from "@t3tools/client-runtime/zerops/gui";
import { formatCents } from "@t3tools/shared/usageFormat";
import {
  ArchiveIcon,
  DatabaseIcon,
  GlobeIcon,
  LayersIcon,
  NetworkIcon,
  ServerIcon,
} from "lucide-react";
import type { ReactNode } from "react";

import { MateMark } from "~/components/MateMark";
import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { ResourceMeterCells } from "../ResourceMeters";
import { RESOURCE_METRICS } from "../resources.logic";
import type { ServiceMark } from "@t3tools/client-runtime/data/projections/place";

import type { BandServiceRow, ServiceLine } from "./places.logic";

const MARK: Record<Exclude<ServiceMark, "computer">, typeof ServerIcon> = {
  pool: LayersIcon,
  runtime: ServerIcon,
  static: GlobeIcon,
  data: DatabaseIcon,
  storage: ArchiveIcon,
  core: NetworkIcon,
};

/**
 * Every Places list's columns, Dev's and every band's, so meters and costs line up down the page:
 * mark · name · scaling · CPU · RAM · Disk · cost; Dev leads with a column for each Mate's face,
 * whose name then spans the mark's and the name's columns.
 * Where Places is narrow the scaling stands under the name.
 */
const COLUMNS = {
  band: "grid-cols-[1.375rem_minmax(0,1fr)_1.5rem_1.5rem_1.5rem_3.5rem] @2xl/places:grid-cols-[1.375rem_minmax(0,1fr)_10rem_4rem_4rem_4rem_4rem]",
  led: "grid-cols-[2rem_1.375rem_minmax(0,1fr)_1.5rem_1.5rem_1.5rem_3.5rem] @2xl/places:grid-cols-[2rem_1.375rem_minmax(0,1fr)_10rem_4rem_4rem_4rem_4rem]",
} as const;

/**
 * A Places list's grid under its one CPU, RAM and Disk head. `led` gives each row a leading
 * column, where Dev stands each Mate's face on its computer's row and indents its other parts.
 */
export function ServiceListGrid({
  led = false,
  children,
  ...props
}: {
  readonly led?: boolean;
  readonly children: ReactNode;
} & Record<`data-${string}`, string>) {
  return (
    <div
      className={`grid min-w-0 gap-x-2.5 gap-y-0.5 [--row-pad-x:--spacing(2.5)] [--row-pad-y:--spacing(1.5)] ${COLUMNS[led ? "led" : "band"]}`}
      {...props}
    >
      <div
        className="col-span-full grid grid-cols-subgrid px-(--row-pad-x)"
        data-place-services-head=""
      >
        <span
          className={
            led ? "col-span-3 @2xl/places:col-span-4" : "col-span-2 @2xl/places:col-span-3"
          }
        />
        {RESOURCE_METRICS.map(({ label }) => (
          <Text key={label} variant="label">
            {label}
          </Text>
        ))}
        <span />
      </div>
      {children}
    </div>
  );
}

function ServiceMarkTile({ mark }: { readonly mark: ServiceMark }) {
  if (mark === "computer")
    return (
      <LogoTile size="sm">
        <MateMark className="size-3.5" />
      </LogoTile>
    );
  const Icon = MARK[mark];
  return (
    <LogoTile size="sm">
      <Icon className="text-muted-foreground" />
    </LogoTile>
  );
}

/**
 * One service of a Places list, Dev's or a band's: its mark, its name (its hostname and type in
 * the name's tooltip), how it scales, three bare meters and what it cost over the last 30 days; the
 * whole row opens the service on Zerops. A service whose use nobody read has no meters, and one
 * billing named no cost for has none: never zeros. The core opens nothing.
 */
export function ServiceLineRow({
  line,
  cents,
  led = false,
  ...props
}: {
  readonly line: ServiceLine;
  readonly cents: number | undefined;
  readonly led?: boolean;
} & Record<`data-${string}`, string>) {
  const name =
    line.kind === undefined ? (
      <span className="min-w-0 truncate">{line.name}</span>
    ) : (
      <Tooltip>
        <TooltipTrigger render={<span className="min-w-0 truncate" />}>{line.name}</TooltipTrigger>
        <TooltipPopup>{line.kind}</TooltipPopup>
      </Tooltip>
    );
  return (
    <Row
      className="items-center"
      columns
      externalHref={line.mark === "core" ? undefined : serviceDashboardUrl(line.serviceId)}
      {...props}
    >
      {led ? <span /> : null}
      <ServiceMarkTile mark={line.mark} />
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 text-body text-foreground">{name}</span>
        <NarrowScaling scaling={line.scaling} />
      </span>
      <ServiceFigures cents={cents} line={line} />
    </Row>
  );
}

/** A service's scaling under its name, where Places is too narrow for the scaling column. */
export function NarrowScaling({ scaling }: { readonly scaling: string | undefined }) {
  return scaling === undefined ? null : (
    <Text className="@2xl/places:hidden" truncate variant="meta">
      {scaling}
    </Text>
  );
}

/**
 * A service's figures in a Places list's columns after its name: how it scales, its three bare
 * meters and its cost; no meters where nobody read its use, no cost where billing named none.
 */
export function ServiceFigures({
  line,
  cents,
}: {
  readonly line: Pick<ServiceLine, "scaling" | "usage">;
  /** Its whole cents of its place's total (`placeSpend`). */
  readonly cents: number | undefined;
}) {
  return (
    <>
      <Text className="hidden whitespace-nowrap @2xl/places:block" variant="meta">
        {line.scaling ?? ""}
      </Text>
      {line.usage === undefined ? (
        <span className="col-span-3" />
      ) : (
        <ResourceMeterCells usage={line.usage} />
      )}
      <Text className="text-end" variant="meta">
        {cents === undefined ? null : (
          <span className="text-foreground tabular-nums" data-place-service-spend="">
            {formatCents(cents)}
          </span>
        )}
      </Text>
    </>
  );
}

/**
 * A band's services as plain rows under one CPU, RAM and Disk head; a billed service with nothing
 * to meter (the core, a bucket or a shared disk) and what the place cost outside its listed
 * services are rows only where they cost a cent. Its card is its frame. Where two rows or more
 * cost something, the place's total ends the list in their cost column; one row already says it.
 */
export function PlaceServiceList({
  rows,
  totalCents,
}: {
  readonly rows: ReadonlyArray<BandServiceRow>;
  /** The place's last 30 days, in whole cents; none where billing named none. */
  readonly totalCents: number | undefined;
}) {
  const billed = rows.filter(({ cents }) => cents !== undefined && cents > 0).length;
  return (
    <>
      <ServiceListGrid data-place-services="">
        {rows.map((row) => (
          <ServiceLineRow
            data-place-service={row.serviceId}
            key={row.serviceId}
            cents={row.cents}
            line={row}
          />
        ))}
      </ServiceListGrid>
      {totalCents === undefined || billed < 2 ? null : (
        <Text
          className="flex items-baseline justify-end gap-2 border-t border-border px-2.5 py-2 tabular-nums"
          data-place-spend=""
          render={<p />}
          variant="meta"
        >
          <span>Total, last 30 days</span>
          <span className="text-foreground">{formatCents(totalCents)}</span>
        </Text>
      )}
    </>
  );
}
