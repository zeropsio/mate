import type { MateTintId } from "@t3tools/shared/brand";
import { formatRunClock } from "@t3tools/client-runtime/zerops";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { mateTintStyle } from "./mateTint";

/** The working clock steps once a second (R6). Tabular digits hold its width as it runs. */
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
