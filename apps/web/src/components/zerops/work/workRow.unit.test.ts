import type { AppWorkRow } from "@t3tools/client-runtime/data";
import { expect, it } from "vite-plus/test";

import { workRowLine } from "./work.logic";

const row: AppWorkRow = {
  key: "c:web:1",
  task: null,
  change: { repo: "web", number: 1 },
  title: "Add help",
  state: "making",
  ask: null,
  mine: false,
  holder: { kind: "mate", id: "mate" },
  holderName: "Robin",
  holderOwner: "Alex",
  busy: [],
  failed: [],
  stands: null,
};

// witness: apps/web/src/components/zerops/work/work.logic.ts | let owner = holder === null ? undefined : holderName; → let owner = holderName;
it("WK72: A Work row without a holder does not attribute it to a Mate", () => {
  expect(workRowLine({ ...row, holder: null }).owner).toBeUndefined();
  expect(workRowLine(row).owner).toBe("Alex’s Robin");
});

// witness: apps/web/src/components/zerops/work/work.logic.ts | words: detail ? (words?.detail ?? words?.row) : words?.row, → words: detail ? words?.row : words?.row,
it("WK73: A grouped Work row can omit its state while the Making detail names it", () => {
  for (const state of ["making", "merged", "live"])
    expect(workRowLine({ ...row, state }).words).toBeUndefined();
  expect(workRowLine(row, { detail: true }).words).toBeDefined();
  const ready: AppWorkRow = { ...row, ask: { kind: "accept", since: "" } };
  expect(workRowLine(ready).words).toBe("ready");
  expect(workRowLine(ready, { detail: true }).words).toBe(workRowLine(ready).words);
});
