import type { HqWorkVerdict } from "@t3tools/shared/hqWork";

import type { WorkCellId } from "../phaseWords.ts";
import type { WorkStep } from "./workStep.ts";

/** Ready and Checked variants share their respective batch headings. */
const BATCH_GROUPS: Partial<Record<WorkCellId, WorkCellId>> = {
  D2: "D3",
  D4: "D3",
  D5: "D3",
  C5: "C3",
};

/** Activity and requests can change the waiting group while Work stays in its HQ lane. */
export function boardWorkPlacement<State extends HqWorkVerdict["state"] | undefined>(
  state: State,
  { cell, waits }: Pick<WorkStep, "cell" | "waits">,
) {
  return { lane: state, group: waits ? (BATCH_GROUPS[cell] ?? cell) : undefined };
}
