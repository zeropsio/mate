import { clockWords } from "@t3tools/shared/dateWords";
import { useHourClock } from "~/hooks/useHourClock";
import type { ReactNode } from "react";
import { Tooltip, TooltipPopup, TooltipTrigger } from "~/components/ui/tooltip";

/** A time in words, its moment in a tooltip. */
export function GitWhen({ at, children }: { readonly at: string; readonly children: ReactNode }) {
  const clock = useHourClock();
  return (
    <Tooltip>
      <TooltipTrigger render={<span />}>{children}</TooltipTrigger>
      <TooltipPopup>{clockWords(at, "dayYearTime", clock)}</TooltipPopup>
    </Tooltip>
  );
}
