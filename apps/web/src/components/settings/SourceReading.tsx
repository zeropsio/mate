import { clockWords } from "@t3tools/shared/dateWords";
import { useHourClock } from "../../hooks/useHourClock";
import { Dot } from "../ui/dot";
import { Text } from "../ui/text";
import { readingWords, type SourceStanding } from "./automatedMatesSettings.logic";

export function SourceReading({ reading }: { readonly reading: SourceStanding }) {
  const clock = useHourClock();
  const { label, line } = readingWords(reading, clock);
  return (
    <Text variant="note" className="grid min-w-0 whitespace-normal wrap-anywhere">
      <span>
        {label === null ? null : (
          <>
            <span className="inline-flex items-center gap-1.5 font-medium">
              <Dot tone={reading.tone} size="sm" />
              {label}
            </span>{" "}
          </>
        )}
        {line}
      </span>
      {reading.nextAt ? (
        <span>{`Next ${clockWords(reading.nextAt, "weekdayDayTime", clock)}`}</span>
      ) : null}
      {reading.policy === null ? null : <span>{reading.policy}</span>}
    </Text>
  );
}
