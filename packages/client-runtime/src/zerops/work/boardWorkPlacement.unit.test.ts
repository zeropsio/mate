import type { HqWorkVerdict } from "@t3tools/shared/hqWork";
import { expect, it } from "vite-plus/test";

import type { WorkCellId } from "../phaseWords.ts";
import { boardWorkPlacement } from "./boardWorkPlacement.ts";

// witness: packages/client-runtime/src/zerops/work/boardWorkPlacement.ts | lane: state, → lane: cell === "C1" ? ("making" as const) : state,
it("WSA88: Board Work retains its HQ lane and shares waiting groups across equivalent cells", () => {
  const cells = {
    unknown: ["unknown"],
    T1: ["notStarted"],
    T2: ["notStarted"],
    T2b: ["notStarted"],
    T4: ["making"],
    T5: ["making", "T5"],
    T6: ["making", "T6"],
    T7: ["making", "T7"],
    T8: ["making"],
    T9: ["making"],
    T10: ["ended"],
    T11: ["ended"],
    T12: ["ended"],
    T13: ["making"],
    T14: ["making"],
    D1: ["making"],
    D2: ["making", "D3"],
    D3: ["making", "D3"],
    D4: ["making", "D3"],
    D5: ["making", "D3"],
    D6: ["making", "D6"],
    D7: ["making", "D7"],
    D8: ["making"],
    D9: ["making"],
    D10: ["making"],
    C1: ["checked"],
    C2: ["checked"],
    C3: ["checked", "C3"],
    C4: ["checked"],
    C4b: ["checked"],
    C5: ["checked", "C3"],
    C6: ["checked"],
    C6b: ["checked"],
    C6c: ["checked"],
    C7: ["checked"],
    C8: ["checked", "C8"],
    C9: ["checked", "C9"],
    C10: ["checked", "C10"],
    "C10-not-yet": ["checked", "C10-not-yet"],
    "C10-unavailable": ["checked", "C10-unavailable"],
    C11: ["checked"],
    C12: ["ended"],
    C13: ["checked", "C13"],
    M1: ["merged"],
    M1g: ["merged"],
    M2: ["merged", "M2"],
    "M2+M14": ["merged", "M2+M14"],
    M3: ["merged"],
    M4: ["merged"],
    M5: ["merged"],
    M6: ["merged"],
    M7: ["merged"],
    M8: ["merged"],
    M9: ["merged"],
    M10: ["merged"],
    M11: ["merged"],
    M12: ["merged"],
    M13: ["merged"],
    M14: ["merged", "M14"],
    M14b: ["merged"],
    M15: ["merged"],
    M16: ["merged"],
    M17: ["merged"],
    M18: ["merged"],
    M19: ["merged"],
    L1: ["live"],
    L2: ["live"],
    L3: ["live"],
    L4: ["live", "L4"],
    L5: ["live"],
  } satisfies Record<WorkCellId, readonly [HqWorkVerdict["state"], WorkCellId?]>;
  for (const cell of Object.keys(cells) as WorkCellId[]) {
    const [lane, group] = cells[cell];
    expect(boardWorkPlacement(lane, { cell, waits: group !== undefined }), cell).toEqual({
      lane,
      group,
    });
    expect(boardWorkPlacement(lane, { cell, waits: false }), cell).toEqual({
      lane,
      group: undefined,
    });
  }
  expect(boardWorkPlacement("making", { cell: "C1", waits: false }).lane).toBe("making");
});
