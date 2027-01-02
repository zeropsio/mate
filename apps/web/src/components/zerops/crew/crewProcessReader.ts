import type { ProcessReader } from "@t3tools/client-runtime/zerops/work/processSteps";
import type { TimestampFormat } from "@t3tools/contracts";

import { formatDayAwareTimestamp } from "../../../timestampFormat";

import type { CrewReader } from "./useCrewReader";

/**
 * A crew's card's reader: the signed-in person, read at `now`, a time written as the conversation's
 * clock in their time format.
 */
export function crewProcessReader(
  reader: CrewReader | null,
  now: number,
  timestampFormat: TimestampFormat,
): ProcessReader {
  return {
    person:
      reader === null
        ? { id: "", name: "" }
        : { id: reader.id, name: reader.name, picture: reader.picture },
    now,
    clock: (iso) => formatDayAwareTimestamp(iso, timestampFormat, now),
  };
}
