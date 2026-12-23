/** A canvas press's name and key, as a tooltip: the bar's, a page's, the player's and the sorter's. */
import type { ReactElement } from "react";

import { Kbd } from "~/components/ui/kbd";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

export function Tip({
  label,
  keys,
  side = "top",
  children,
}: {
  label: string;
  keys?: string | null | undefined;
  side?: "top" | "bottom";
  children: ReactElement;
}) {
  return (
    <Tooltip>
      <TooltipTrigger render={children} />
      <TooltipPopup side={side}>
        <span className="flex items-center gap-2">
          {label}
          {keys ? <Kbd>{keys}</Kbd> : null}
        </span>
      </TooltipPopup>
    </Tooltip>
  );
}
