import type { ZeropsServiceUsage } from "@t3tools/client-runtime/zerops/topology";

import { Meter } from "~/components/ui/meter";
import { Skeleton } from "~/components/ui/skeleton";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import { RESOURCE_METRICS, resourceMeter } from "./resources.logic";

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
