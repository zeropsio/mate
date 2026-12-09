/**
 * A stand-up call's row, from where its environment stands
 * (`@t3tools/client-runtime/zerops/activity/standupReading`): the mark of
 * where its services stand, the build that runs in the Zerops GUI's words —
 * or how many run, when several do — and how many are up, of how many. The
 * run's clock is the now line's (K3): the row counts services, not time.
 */
import type {
  StandupReading,
  StandupServiceRow,
} from "@t3tools/client-runtime/zerops/activity/standupReading";
import type { ServiceStatusToneId } from "@t3tools/shared/brand";

import type { RowMark } from "./operationBar.logic";

export interface StandupLineModel {
  readonly words: string;
  /** "4 of 6 up": up, of the environment's services; null before any is known. */
  readonly figure: string | null;
  /** Running while any builds or waits; failed once one failed and none builds; done once all are up. */
  readonly mark: RowMark;
  readonly failed: boolean;
}

function words(reading: StandupReading): string {
  const building = reading.rows.filter((row) => row.state === "building");
  const [only] = building;
  if (building.length === 1 && only !== undefined) {
    return `${only.hostname}: ${only.sentence ?? "Building"}`;
  }
  if (building.length > 1) return `${building.length} building`;
  const failed = reading.rows.filter((row) => row.state === "failed");
  const [first] = failed;
  if (failed.length === 1 && first !== undefined) return `${first.hostname} failed`;
  if (failed.length > 1) return `${failed.length} failed`;
  if (reading.rows.length > 0 && reading.up === reading.rows.length) return "All up";
  return "Getting ready";
}

/** `null`: nothing read yet — running, no count. */
export function standupLine(reading: StandupReading | null): StandupLineModel {
  if (reading === null) {
    return { words: "Getting ready", figure: null, mark: "running", failed: false };
  }
  // The count is of what is known: a service its call did not check is none of it.
  const total = reading.rows.length - reading.unchecked;
  const failed = reading.failed > 0;
  return {
    words: words(reading),
    figure: total === 0 ? null : `${reading.up} of ${total} up`,
    mark:
      failed && reading.building === 0
        ? "failed"
        : total > 0 && reading.up === total
          ? "done"
          : "running",
    failed,
  };
}

const ROW: Record<
  StandupServiceRow["state"],
  { readonly tone: ServiceStatusToneId; readonly word: string }
> = {
  waits: { tone: "off", word: "Queued" },
  building: { tone: "busy", word: "Building" },
  up: { tone: "ok", word: "Up" },
  failed: { tone: "failed", word: "Failed" },
  unchecked: { tone: "off", word: "Not checked" },
};

/**
 * A service under the opened bar: its state's dot and word — a build that
 * runs, its step; one held back, what it waits on; one that failed, why —
 * the platform's reason — else that its build failed.
 */
export function standupRow(row: StandupServiceRow): {
  readonly tone: ServiceStatusToneId;
  readonly word: string;
} {
  const { tone, word } = ROW[row.state];
  if (row.state === "building") return { tone, word: row.sentence ?? word };
  if (row.state === "waits" && row.note !== undefined) return { tone, word: `Waits: ${row.note}` };
  if (row.state === "failed") {
    return { tone, word: row.reason ?? (row.startedAt === undefined ? word : "Build failed") };
  }
  return { tone, word };
}
