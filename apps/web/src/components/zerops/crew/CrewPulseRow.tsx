/**
 * A crew's line (`crewPulseLine`), the one drawing of whether a crew runs: who works, in words, how far
 * its run is and how long it has been so, under its Mate on the overview. It draws the line's answer
 * and decides nothing; its place gives it the ground and the inset.
 */
import type { CrewPulseLine } from "@t3tools/client-runtime/zerops/crew/crewPulse";
import { crewFarWords } from "@t3tools/client-runtime/zerops/crew/phrases";
import { formatRunClock } from "@t3tools/client-runtime/zerops";
import type { CrewProgress } from "@t3tools/contracts";

import { Text } from "~/components/ui/text";
import { useSecondsNowMs } from "~/zerops/useNowMs";

import { MateFace } from "../primitives";
import { PiecesBar, progressSegments } from "./PiecesBar";

/** How long it has stood so, in minutes. */
function LineClock({ since }: { readonly since: string }) {
  const nowMs = useSecondsNowMs(false);
  const ms = nowMs - Date.parse(since);
  if (Number.isNaN(ms)) return null;
  return (
    <Text className="shrink-0" render={<span />} variant="meta">
      {formatRunClock(Math.max(0, ms))}
    </Text>
  );
}

/** How far its run is: the bar of its pieces and the words. */
function LineProgress({ far }: { readonly far: CrewProgress }) {
  return (
    <span className="flex shrink-0 items-center gap-2">
      <PiecesBar className="hidden @md:flex" segments={progressSegments(far)} />
      <Text render={<span />} variant="meta">
        <span className="text-foreground">{crewFarWords(far)}</span>
      </Text>
    </span>
  );
}

export function CrewPulseRow({
  line,
  named = false,
}: {
  readonly line: CrewPulseLine;
  /** Its Mate has several crews: the crew's name leads the words. */
  readonly named?: boolean;
}) {
  return (
    <span
      className="@container flex min-w-0 flex-1 items-center gap-2.5"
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
      {line.progress === null ? null : <LineProgress far={line.progress} />}
      {/* While it moves, its Mate's row above it counts the time. */}
      {line.upNext || line.state === "works" ? null : <LineClock since={line.since} />}
    </span>
  );
}
