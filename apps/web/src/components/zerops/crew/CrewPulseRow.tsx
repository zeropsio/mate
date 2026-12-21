/**
 * A crew's line (`crewPulseLine`), the one drawing of whether a crew runs: who works, in words, how far
 * its run is and how long it has been so. It stands on the composer's top edge, under its Mate on
 * the overview and at the head of its block in the crews card, the same in each. It draws the
 * line's answer and decides nothing; its place gives it the ground, the inset and the press.
 */
import type { CrewPulseLine } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { formatRunClock } from "@t3tools/client-runtime/zerops";
import type { ReactNode } from "react";

import { Meter } from "~/components/ui/meter";
import { Text } from "~/components/ui/text";
import { cn } from "~/lib/utils";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { MateFace } from "../primitives";

/** How long it has been so: seconds counting while it moves, else the minutes it has stood. */
function LineClock({ since, counts }: { readonly since: string; readonly counts: boolean }) {
  const nowMs = useSecondsNowMs(counts);
  const ms = nowMs - Date.parse(since);
  if (Number.isNaN(ms)) return null;
  return (
    <Text className="shrink-0" render={<span />} variant="meta">
      {formatRunClock(Math.max(0, ms))}
    </Text>
  );
}

/** Its pieces done of planned: one quiet bar and its figures. */
function LineProgress({ done, total }: { readonly done: number; readonly total: number }) {
  return (
    <span className="flex shrink-0 items-center gap-2">
      <Meter className="hidden w-18 @md:block" tone="primary" value={done / total} />
      <Text render={<span />} variant="meta">
        <span className="text-foreground">{`${String(done)} of ${String(total)}`}</span>
      </Text>
    </span>
  );
}

export function CrewPulseRow({
  line,
  named = false,
  end,
  className,
}: {
  readonly line: CrewPulseLine;
  /** Its Mate has several crews: the crew's name leads the words. */
  readonly named?: boolean;
  /** What stands at its end in place of the clock: the one press of what waits on the reader. */
  readonly end?: ReactNode;
  readonly className?: string;
}) {
  return (
    <span
      className={cn("@container flex min-w-0 flex-1 items-center gap-2.5", className)}
      data-crew-pulse={line.state}
    >
      <span aria-hidden="true" className="flex shrink-0 items-center gap-0.5">
        {line.faces.map((face) => (
          <MateFace
            key={face.key}
            className="size-5"
            greets
            shape={face.shape}
            size={20}
            state={face.state}
            tint={face.tint}
          />
        ))}
        {line.more === 0 ? null : (
          <Text className="ms-0.5" render={<span />} variant="meta">
            {`+${String(line.more)}`}
          </Text>
        )}
      </span>
      <Text className="min-w-0 flex-1" render={<span />} truncate variant="remark">
        {named ? `${line.name} · ` : null}
        <span className={line.state === "asks" ? "text-status-attention-text" : "text-foreground"}>
          {line.words}
        </span>
      </Text>
      {line.progress === null ? null : <LineProgress {...line.progress} />}
      {end ??
        (line.upNext ? null : <LineClock counts={line.state === "works"} since={line.since} />)}
    </span>
  );
}
