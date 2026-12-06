/**
 * The organization's spend this month in the head of the Board and of a project's page
 * (`spendMeter`): a meter of the budget spent and its figures, or the figure alone where no budget
 * is set; its tooltip names it.
 */
import { Meter } from "~/components/ui/meter";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

import type { SpendMeter } from "./taskBoard.logic";

export function SpendMeterLine({ spend }: { readonly spend: SpendMeter }) {
  return (
    <Tooltip>
      <TooltipTrigger render={<span className="flex min-w-0 items-center gap-2" tabIndex={0} />}>
        {spend.share === undefined ? null : (
          <Meter
            className="w-16"
            tone={spend.share >= 1 ? "danger" : "primary"}
            value={spend.share}
          />
        )}
        <span className="tabular-nums">{spend.figures}</span>
      </TooltipTrigger>
      <TooltipPopup>Spent this month</TooltipPopup>
    </Tooltip>
  );
}
