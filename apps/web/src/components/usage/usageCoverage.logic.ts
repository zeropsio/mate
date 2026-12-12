import { oneOrMany } from "@t3tools/shared/listWords";
import type { UsageReport } from "@t3tools/contracts";
import { agoWords } from "@t3tools/shared/timeWords";
import { formatDayShort } from "@t3tools/shared/usageFormat";

/** Coverage comes from the report, including authorized Mates with no recorded origin. */
export function usageCoverageView(
  report: UsageReport,
  labels: ReadonlyMap<string, string>,
  now: number,
) {
  const mates = new Map<string, UsageReport["coverage"][number][]>();
  for (const source of report.coverage) {
    const id = source.mateId ?? source.originId;
    if (id === undefined) continue;
    mates.set(id, [...(mates.get(id) ?? []), source]);
  }
  let waiting = 0;
  const details = [...mates].map(([id, sources]) => {
    const first = sources[0]!;
    const dates = sources
      .flatMap((source) => (source.value.since === null ? [] : [source.value.since]))
      .sort();
    const unreported = sources.every((source) => source.originId === undefined && !source.deleted);
    if (unreported) waiting++;
    const recorded = agoWords(dates[0], now, { style: "sentence", future: "relative" });
    const text = [
      first.deleted ? "Deleted Mate; its recorded usage is retained." : null,
      unreported
        ? "No usage from this Mate is recorded in this report."
        : recorded === undefined
          ? "Recording start is unknown."
          : `First recorded ${recorded}.`,
      sources.some((source) => source.value.gaps.includes("before-first-recorded-turn"))
        ? "Activity before recording began is excluded."
        : null,
      sources.some((source) => source.value.gaps.includes("codex-resumed-turns-unavailable"))
        ? "Usage from resumed Codex threads is unavailable."
        : null,
    ]
      .filter((value) => value !== null)
      .join(" ");
    return {
      id,
      mateId: first.mateId,
      name: labels.get(id) ?? first.label ?? "Unnamed Mate",
      text,
    };
  });
  const since = report.recordedSince;
  const summary = [
    since == null ? null : `Recorded since ${formatDayShort(since.slice(0, 10))}`,
    waiting === 0
      ? null
      : `${waiting}${report.coverageMore ? "+" : ""} ${oneOrMany(waiting, "Mate has", "Mates have")} no recorded usage`,
  ]
    .filter((value) => value !== null)
    .join(" · ");
  return { summary, details };
}
