import { clockWords } from "@t3tools/shared/dateWords";
import { useHourClock } from "../../hooks/useHourClock";
import { Dot } from "../ui/dot";
import { Text } from "../ui/text";
import type { sourceReading } from "./automatedMatesSettings.logic";

export function SourceReading({
  reading,
}: {
  readonly reading: ReturnType<typeof sourceReading> & { readonly nextAt?: string | null };
}) {
  return (
    <Text variant="note" className="grid min-w-0 whitespace-normal wrap-anywhere">
      <span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Dot tone={reading.tone} size="sm" />
          {reading.label}
        </span>{" "}
        {reading.line}
      </span>
      {reading.nextAt ? <NextRun at={reading.nextAt} /> : null}
      {reading.policy === null ? null : <span>{reading.policy}</span>}
    </Text>
  );
}

function NextRun({ at }: { readonly at: string }) {
  const clock = useHourClock();
  return <span>{`Next ${clockWords(at, "weekdayDayTime", clock)}`}</span>;
}
