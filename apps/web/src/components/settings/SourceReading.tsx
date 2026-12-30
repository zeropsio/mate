import { Dot } from "../ui/dot";
import { Text } from "../ui/text";
import type { sourceReading } from "./automatedMatesSettings.logic";

export function SourceReading({ reading }: { readonly reading: ReturnType<typeof sourceReading> }) {
  return (
    <Text variant="note" className="grid min-w-0 whitespace-normal wrap-anywhere">
      <span>
        <span className="inline-flex items-center gap-1.5 font-medium">
          <Dot tone={reading.tone} size="sm" />
          {reading.label}
        </span>{" "}
        {reading.line}
      </span>
      {reading.policy === null ? null : <span>{reading.policy}</span>}
    </Text>
  );
}
