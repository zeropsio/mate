/**
 * The organization's spend this month in the head of the Board and of a project's page
 * (`monthSpend`): a meter of the budget spent and its figures ("$9.12 / $50"), or the figure alone
 * where no budget is set; its tooltip names it.
 */
import { MONTHLY_BUDGET_STOP, type MonthSpend } from "@t3tools/client-runtime/data";

import { Meter } from "~/components/ui/meter";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

export function SpendMeterLine({ spend }: { readonly spend: MonthSpend }) {
  if (spend.spent === null) return spend.reached ? <span>{MONTHLY_BUDGET_STOP}</span> : null;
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
