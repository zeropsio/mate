import type { MateTintId } from "@t3tools/shared/brand";
import { formatRunClock } from "@t3tools/client-runtime/zerops";
import { Dot } from "~/components/ui/dot";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { mateTintStyle } from "./mateTint";

/**
 * The working clock, ticking once a second — a step, never a continuous repaint (R6) — read as a
 * live clock, not a timestamp (the owner, 2026-09-30): 600 and tabular in its Mate's own hue,
 * after a small dot of the same hue breathing slowly. The dot stands outside the clock's box, in
 * room of its own before it (`ms-1.5` past the row's gap), so a long name ends short of it;
 * reduced motion holds it still.
 */
export function MateWorkingTime({
  since,
  tint,
  className,
}: {
  readonly since: string;
  readonly tint: MateTintId;
  readonly className?: string | undefined;
}) {
  const nowMs = useSecondsNowMs(true);
  return (
    <span
      className={cn(
        "relative ms-1.5 shrink-0 text-caption font-semibold text-mate-ink tabular-nums",
        className,
      )}
      style={mateTintStyle(tint)}
      data-zerops-surface="sidebar-mate-time"
    >
      <Dot
        size="sm"
        tone="current"
        pulse="clock"
        className="absolute top-1/2 right-[calc(100%+5px)] -mt-0.75"
      />
      {formatRunClock(nowMs - Date.parse(since))}
    </span>
  );
}
