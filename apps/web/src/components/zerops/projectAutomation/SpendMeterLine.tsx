/**
 * The organization's spend this month in the head of the Board and of a project's page
 * (`monthSpend`): a meter of the budget spent and its figures ("$9.12 / $50"), or the figure alone
 * where no budget is set; its tooltip names it.
 */
import type { MonthSpend } from "@t3tools/client-runtime/data";

import { Meter } from "~/components/ui/meter";
import { Skeleton } from "~/components/ui/skeleton";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

export function SpendMeterLine({ spend }: { readonly spend: MonthSpend | "reading" }) {
  // Its place while the spend is read, the size of a meter and its figures, so nothing moves.
  if (spend === "reading") return <Skeleton aria-hidden className="h-4 w-36" shape="pill" still />;
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex min-w-0 items-center gap-2" tabIndex={0} />}>
        {spend.share === undefined ? null : (
          <Meter className="w-16" tone={spend.reached ? "danger" : "primary"} value={spend.share} />
        )}
        <span className="tabular-nums">
          {spend.budget === null ? spend.spent : `${spend.spent} / ${spend.budget}`}
        </span>
      </TooltipTrigger>
      <TooltipPopup>Spent this month</TooltipPopup>
    </Tooltip>
  );
}
