import { serviceDashboardUrl } from "@t3tools/client-runtime/zerops/gui";
import { formatUsd } from "@t3tools/shared/usageFormat";
import { ArchiveIcon, DatabaseIcon, GlobeIcon, NetworkIcon, ServerIcon } from "lucide-react";

import { LogoTile } from "~/components/ui/logo-tile";
import { Row } from "~/components/ui/row";
import { Text } from "~/components/ui/text";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { ResourceMeterCells } from "../ResourceMeters";
import { RESOURCE_METRICS } from "../resources.logic";
import type { BandServiceRow, ServiceMark } from "./places.logic";

const MARK: Record<ServiceMark, typeof ServerIcon> = {
  runtime: ServerIcon,
  static: GlobeIcon,
  data: DatabaseIcon,
  storage: ArchiveIcon,
  core: NetworkIcon,
};

/**
 * Every band's services share these columns, so meters and costs line up down the page: mark ·
 * name · scaling · CPU · RAM · Disk · cost; where Places is narrow the scaling stands under the name.
 */
const LIST =
  "grid gap-x-2.5 gap-y-0.5 [--row-pad-x:--spacing(2.5)] [--row-pad-y:--spacing(1.5)] grid-cols-[1.375rem_minmax(0,1fr)_1.5rem_1.5rem_1.5rem_3.5rem] @xl/places:grid-cols-[1.375rem_minmax(0,1fr)_6rem_4rem_4rem_4rem_4rem]";

/**
 * A band's services as plain rows under one CPU, RAM and Disk head: each a mark, its name (its
 * hostname and type in a tooltip), its scaling, three bare meters and its cost; the whole row opens
 * the service on Zerops. The core is a row only where it cost something, and opens nothing.
 */
export function PlaceServiceList({ rows }: { readonly rows: ReadonlyArray<BandServiceRow> }) {
  return (
    <div className="mt-1 border-t pt-1">
      <div className={LIST} data-place-services="">
        <div
          className="col-span-full grid grid-cols-subgrid px-(--row-pad-x)"
          data-place-services-head=""
        >
          <span className="col-span-2 @xl/places:col-span-3" />
          {RESOURCE_METRICS.map(({ label }) => (
            <Text key={label} variant="label">
              {label}
            </Text>
          ))}
          <span />
        </div>
        {rows.map((row) => (
          <ServiceRow key={row.serviceId} row={row} />
        ))}
      </div>
    </div>
  );
}

function ServiceRow({ row }: { readonly row: BandServiceRow }) {
  const Mark = MARK[row.mark];
  const name =
    row.type === undefined ? (
      <span className="min-w-0 truncate">{row.name}</span>
    ) : (
      <Tooltip>
        <TooltipTrigger render={<span className="min-w-0 truncate" />}>{row.name}</TooltipTrigger>
        <TooltipPopup>{row.type}</TooltipPopup>
      </Tooltip>
    );
  const core = row.mark === "core";
  return (
    <Row
      className="items-center"
      columns
      data-place-service={row.serviceId}
      externalHref={core ? undefined : serviceDashboardUrl(row.serviceId)}
    >
      <LogoTile size="sm">
        <Mark className="text-muted-foreground" />
      </LogoTile>
      <span className="flex min-w-0 flex-col">
        <span className="flex min-w-0 text-body text-foreground">{name}</span>
        {row.scale === undefined ? null : (
          <Text className="@xl/places:hidden" truncate variant="meta">
            {row.scale}
          </Text>
        )}
      </span>
      <Text className="hidden whitespace-nowrap @xl/places:block" variant="meta">
        {row.scale ?? ""}
      </Text>
      {row.usage === undefined ? (
        <span className="col-span-3" />
      ) : (
        <ResourceMeterCells usage={row.usage} />
      )}
      <Text className="text-end" variant="meta">
        {row.usd === undefined ? null : (
          <span className="text-foreground" data-place-service-spend="">
            {formatUsd(row.usd)}
          </span>
        )}
      </Text>
    </Row>
  );
}
