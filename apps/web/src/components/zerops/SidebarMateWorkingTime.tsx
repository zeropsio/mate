import type { MateTintId } from "@t3tools/shared/brand";
import { formatRunClock } from "@t3tools/client-runtime/zerops";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { mateTintStyle } from "./mateTint";

/**
 * The working clock, ticking once a second — a step, never a continuous repaint (R6) — read as a
 * live clock, not a timestamp (the owner, 2026-09-30): 600 and tabular in its Mate's own hue. That
 * it works is the ring around its face (`WorkRing`), never a second mark here.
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
      className={cn("shrink-0 text-caption font-semibold text-mate-ink tabular-nums", className)}
      style={mateTintStyle(tint)}
      data-zerops-surface="sidebar-mate-time"
    >
      {formatRunClock(nowMs - Date.parse(since))}
    </span>
  );
}
