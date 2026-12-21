/**
 * How far a place's run is, the same on every row that runs one: its step of its steps, a meter
 * and how long it has run since HQ accepted it (Production being created, a Stage being created).
 */
import { formatElapsed } from "~/components/ui/progress.logic";
import { Meter } from "~/components/ui/meter";
import { Text } from "~/components/ui/text";
import { useSecondsNowMs } from "~/zerops/useNowMs";

/** How far the run is: its meter of steps, then how long it has run, ticking here alone. */
export function RunMeter({
  meter,
  since,
}: {
  readonly meter: { readonly done: number; readonly total: number };
  readonly since: number | undefined;
}) {
  return (
    <>
      <Text render={<span className="shrink-0" data-run-count="" />} variant="note">
        <span className="tabular-nums">{`${String(meter.done)} of ${String(meter.total)}`}</span>
      </Text>
      <span className="flex w-11.5 shrink-0">
        <Meter
          label={`Step ${String(meter.done)} of ${String(meter.total)}`}
          tone="primary"
          value={meter.done / meter.total}
        />
      </span>
      {since === undefined ? null : <RunClock since={since} />}
    </>
  );
}

function RunClock({ since }: { readonly since: number }) {
  const nowMs = useSecondsNowMs(true);
  return (
    <Text render={<span className="shrink-0" data-run-clock="" />} variant="note">
      <span className="tabular-nums">{formatElapsed(nowMs - since)}</span>
    </Text>
  );
}
