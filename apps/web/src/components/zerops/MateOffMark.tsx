import { agoWords } from "@t3tools/shared/timeWords";
import { PowerIcon, WifiOffIcon, TriangleAlertIcon, ArrowUpCircleIcon } from "lucide-react";

import { cn } from "~/lib/utils";
import { useNowMs } from "~/zerops/useNowMs";

import { Tooltip, TooltipPopup, TooltipTrigger } from "../ui/tooltip";
import { mateOffWords, type MateRowOff } from "./SidebarMateRow.logic";

const OFF_ICON = {
  stopped: PowerIcon,
  "not-answering": WifiOffIcon,
  "computer-failed": TriangleAlertIcon,
  "needs-update": ArrowUpCircleIcon,
} as const;

/**
 * That a Mate is off, at its row's end where its time stands. Its last message stays on its line, so
 * the time of that message is said here, beside the state, and never next to a glyph that would read
 * as how long it has been off.
 */
export function MateOffMark({
  off,
  at,
  className,
}: {
  readonly off: MateRowOff;
  /** When its last message was. */
  readonly at: string | undefined;
  readonly className?: string | undefined;
}) {
  const nowMs = useNowMs();
  const when = agoWords(at, nowMs, { style: "sentence" });
  const since = agoWords(off.stoppedBy?.at, nowMs, { style: "sentence" });
  const said = since === undefined ? mateOffWords(off) : `${mateOffWords(off)} ${since}`;
  const words = when === undefined ? said : `${said} · last message ${when}`;
  const Icon = OFF_ICON[off.kind];
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <span
            className={cn("inline-flex", className)}
            data-mate-off={off.kind}
            data-zerops-surface="sidebar-mate-off"
          />
        }
      >
        <Icon aria-hidden="true" className="size-3.5" />
        <span className="sr-only">{words}</span>
      </TooltipTrigger>
      <TooltipPopup side="right">{words}</TooltipPopup>
    </Tooltip>
  );
}
